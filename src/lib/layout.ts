/**
 * Deterministic plan -> Excalidraw layout.
 *
 * The LLM never touches coordinates. It produces a plan (components / steps / boundaries);
 * this module places boxes on the 20px grid in the fixed column layout, searches for arrow
 * routes that avoid boxes and each other, places labels, emits Excalidraw elements in the
 * requested hand-drawn style, and then runs the "Step 5" checks against the result.
 */
import { LIMITS, ROLES, type Plan, type PlanBoundary, type PlanComponent, type PlanStep, type Role } from "./types";

// ------------------------------------------------------------------ constants

export const BOX_W = 220;
export const BOX_H = 64;
const GRID = 20;
const PAD = 30; // boundary padding on every side
const COL_X = [40, 360, 660, 1040]; // user | app | subsystem | external
const CHAR_W = 0.55; // Excalifont, em per character (estimate)
const LINE_H = 1.25;
const INK = "#24334c";
const GREY = "#687079";
const BG = "#fcfaf5";

export const ROLE_COLORS: Record<Role, { stroke: string; bg: string }> = {
  user: { stroke: "#c92a2a", bg: "#ffc9c9" },
  app: { stroke: "#1971c2", bg: "#a5d8ff" },
  subsystem: { stroke: "#2b8a3e", bg: "#b2f2bb" },
  external: { stroke: "#5f3dc4", bg: "#e5dbff" },
  storage: { stroke: "#1971c2", bg: "#a5d8ff" },
  ops: { stroke: "#1971c2", bg: "#a5d8ff" },
};
const MAIN_COL: Partial<Record<Role, number>> = { user: 0, app: 1, subsystem: 2, external: 3 };

// ------------------------------------------------------------------ public types

export type ExEl = { id: string; type: string; x: number; y: number; width: number; height: number; [k: string]: unknown };

export interface Scene {
  type: "excalidraw";
  version: 2;
  source: string;
  elements: ExEl[];
  appState: { viewBackgroundColor: string; gridSize: number };
  files: Record<string, never>;
}

export interface Check {
  name: string;
  ok: boolean;
  detail?: string;
}

export interface LayoutResult {
  scene: Scene;
  plan: Plan;
  warnings: string[];
  checks: Check[];
  filename: string;
  width: number;
  height: number;
}

// ------------------------------------------------------------------ small helpers

type Pt = [number, number];
interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

const snapUp = (v: number) => Math.ceil(v / GRID) * GRID;
const textW = (s: string, size: number) => Math.ceil(Math.max(...s.split("\n").map((l) => l.length)) * size * CHAR_W);
const textH = (s: string, size: number) => +(s.split("\n").length * size * LINE_H).toFixed(2);

export function slugify(s: string, fallback = "item"): string {
  const out = s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
  return out || fallback;
}

function clip(s: string, max: number): string {
  const t = s.replace(/\s+/g, " ").trim();
  return t.length <= max ? t : t.slice(0, Math.max(1, max - 1)).trimEnd() + "…";
}

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function hashStr(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

const inflate = (r: Rect, m: number): Rect => ({ x: r.x - m, y: r.y - m, w: r.w + 2 * m, h: r.h + 2 * m });
const overlaps = (a: Rect, b: Rect) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
const contains = (outer: Rect, inner: Rect) =>
  inner.x >= outer.x && inner.y >= outer.y && inner.x + inner.w <= outer.x + outer.w && inner.y + inner.h <= outer.y + outer.h;
/** True when `r` overlaps `box` but is not entirely inside it, i.e. it crosses its outline. */
const crossesOutline = (r: Rect, box: Rect) => overlaps(r, box) && !contains(box, r);

function bbox(rs: Rect[]): Rect {
  const x1 = Math.min(...rs.map((r) => r.x));
  const y1 = Math.min(...rs.map((r) => r.y));
  const x2 = Math.max(...rs.map((r) => r.x + r.w));
  const y2 = Math.max(...rs.map((r) => r.y + r.h));
  return { x: x1, y: y1, w: x2 - x1, h: y2 - y1 };
}

/** Liang–Barsky: does segment p->q touch rectangle r? */
function segHitsRect(p: Pt, q: Pt, r: Rect): boolean {
  let t0 = 0;
  let t1 = 1;
  const dx = q[0] - p[0];
  const dy = q[1] - p[1];
  const test = (pn: number, qn: number) => {
    if (pn === 0) return qn >= 0;
    const t = qn / pn;
    if (pn < 0) {
      if (t > t1) return false;
      if (t > t0) t0 = t;
    } else {
      if (t < t0) return false;
      if (t < t1) t1 = t;
    }
    return true;
  };
  return test(-dx, p[0] - r.x) && test(dx, r.x + r.w - p[0]) && test(-dy, p[1] - r.y) && test(dy, r.y + r.h - p[1]) && t0 <= t1;
}

function segsCross(a: Pt, b: Pt, c: Pt, d: Pt): boolean {
  const o = (p: Pt, q: Pt, r: Pt) => Math.sign((q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]));
  return o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0;
}

// ------------------------------------------------------------------ normalisation

export function normalizePlan(input: Plan): { plan: Plan; warnings: string[] } {
  const warnings: string[] = [];

  // components
  const seen = new Set<string>();
  const idMap = new Map<string, string>(); // original id -> clean id
  const components: PlanComponent[] = [];
  for (const c of input.components ?? []) {
    let id = slugify(c.id || c.name, "component");
    const base = id;
    for (let i = 2; seen.has(id); i++) id = `${base}-${i}`;
    seen.add(id);
    idMap.set(c.id, id);
    const role: Role = (ROLES as readonly string[]).includes(c.role) ? c.role : "app";
    const name = clip(c.name || id, LIMITS.name);
    const description = c.guess
      ? `${clip(c.description || "", LIMITS.description - 4)} (?)`.trim()
      : clip(c.description || "", LIMITS.description);
    if ((c.name ?? "").length > LIMITS.name) warnings.push(`Shortened name "${c.name}" to fit the box.`);
    components.push({ ...c, id, role, name, description, guess: !!c.guess });
  }

  // steps
  const ids = new Set(components.map((c) => c.id));
  const raw = (input.steps ?? [])
    .map((s, i) => ({ s, i }))
    .sort((a, b) => a.s.n - b.s.n || a.i - b.i)
    .map(({ s }) => ({ ...s, from: idMap.get(s.from) ?? s.from, to: idMap.get(s.to) ?? s.to }));
  const steps: PlanStep[] = [];
  const seenStep = new Set<string>();
  for (const s of raw) {
    if (!ids.has(s.from) || !ids.has(s.to)) {
      warnings.push(`Dropped a step that references an unknown component ("${s.label}").`);
      continue;
    }
    if (s.from === s.to) {
      warnings.push(`Dropped self-loop step "${s.label}".`);
      continue;
    }
    const key = `${s.from}>${s.to}>${s.label.toLowerCase()}`;
    if (seenStep.has(key)) continue;
    seenStep.add(key);
    steps.push({
      n: steps.length + 1,
      from: s.from,
      to: s.to,
      label: clip(s.label || "send data", LIMITS.stepLabel),
      style: s.style === "dashed" ? "dashed" : "solid",
      twoWay: !!s.twoWay,
    });
  }

  // components that appear in no step are kept (they still belong in table A) but flagged
  const used = new Set(steps.flatMap((s) => [s.from, s.to]));
  for (const c of components) if (!used.has(c.id)) warnings.push(`"${c.name}" isn't connected by any step.`);

  // boundaries
  const labels = new Set<string>();
  const boundaries: PlanBoundary[] = [];
  const claimed = new Set<string>();
  for (const b of input.boundaries ?? []) {
    let label = clip(b.label || "Boundary", LIMITS.boundaryLabel);
    const base = label;
    for (let i = 2; labels.has(label); i++) label = `${base} ${i}`;
    labels.add(label);
    const contains = (b.contains ?? [])
      .map((id) => idMap.get(id) ?? id)
      .filter((id) => ids.has(id) && components.find((c) => c.id === id)?.role !== "ops")
      .filter((id) => {
        if (claimed.has(id)) {
          warnings.push(`A component was listed in two boundaries; kept it in the first.`);
          return false;
        }
        claimed.add(id);
        return true;
      });
    boundaries.push({ label, contains, inside: b.inside ?? "" });
  }
  // fix parents: unknown -> top-level, break cycles
  const byLabel = new Map(boundaries.map((b) => [b.label, b]));
  const resolve = (l: string) => (l && byLabel.has(l) ? l : "");
  for (const b of boundaries) {
    b.inside = resolve(b.inside);
    const chain = new Set<string>([b.label]);
    let p = b.inside;
    while (p) {
      if (chain.has(p)) {
        b.inside = "";
        warnings.push(`Broke a loop in nested boundaries at "${b.label}".`);
        break;
      }
      chain.add(p);
      p = byLabel.get(p)?.inside ?? "";
    }
  }

  const summary = (input.summary ?? []).map((l) => l.trim()).filter(Boolean).slice(0, 5);
  const plan: Plan = {
    topic: slugify(input.topic || input.title || "app", "app"),
    title: clip(input.title || "Data flow", LIMITS.title),
    components,
    steps,
    boundaries,
    summary,
  };
  if (components.length > 16) warnings.push(`${components.length} components is a lot; the diagram may get crowded.`);
  return { plan, warnings };
}

// ------------------------------------------------------------------ geometry

/** main = user/app/subsystem/external columns; storage = the bottom row(s) under them. */
interface Grid {
  [id: string]: { col: number; row: number; zone: "main" | "storage" };
}
interface BoundaryNode {
  b: PlanBoundary;
  children: string[];
  depth: number;
}
interface BoundaryRect {
  label: string;
  rect: Rect;
  members: Set<string>;
  parent: string;
}
interface Geo {
  boxes: Map<string, Rect>;
  bounds: BoundaryRect[];
  ops: { rect: Rect; members: string[] } | null;
}

function boundaryTree(plan: Plan): { nodes: Map<string, BoundaryNode>; maxDepth: number } {
  const nodes = new Map<string, BoundaryNode>();
  for (const b of plan.boundaries) nodes.set(b.label, { b, children: [], depth: 1 });
  for (const n of nodes.values()) if (n.b.inside) nodes.get(n.b.inside)?.children.push(n.b.label);
  let maxDepth = 0;
  const walk = (label: string, d: number) => {
    const n = nodes.get(label);
    if (!n) return;
    n.depth = d;
    maxDepth = Math.max(maxDepth, d);
    n.children.forEach((c) => walk(c, d + 1));
  };
  for (const n of nodes.values()) if (!n.b.inside) walk(n.b.label, 1);
  return { nodes, maxDepth };
}

function initialGrid(plan: Plan, bt: ReturnType<typeof boundaryTree>): Grid {
  const grid: Grid = {};
  const taken = new Set<string>();
  const mainIds = plan.components.filter((c) => MAIN_COL[c.role] !== undefined).map((c) => c.id);
  const byId = new Map(plan.components.map((c) => [c.id, c]));

  // order of first appearance in the story, then any leftovers
  const order: string[] = [];
  for (const s of plan.steps) for (const id of [s.from, s.to]) if (mainIds.includes(id) && !order.includes(id)) order.push(id);
  for (const id of mainIds) if (!order.includes(id)) order.push(id);

  let maxRow = -1;
  for (const id of order) {
    const col = MAIN_COL[byId.get(id)!.role]!;
    // earliest connected neighbour that's already placed
    let neighbourRow: number | null = null;
    for (const s of plan.steps) {
      const other = s.from === id ? s.to : s.to === id ? s.from : null;
      if (other && grid[other]) {
        neighbourRow = grid[other].row;
        break;
      }
    }
    let row = neighbourRow ?? maxRow + 1;
    while (taken.has(`${col}:${row}`)) row++;
    taken.add(`${col}:${row}`);
    grid[id] = { col, row, zone: "main" };
    maxRow = Math.max(maxRow, row);
  }
  // compress away empty rows
  const rowsUsed = [...new Set(Object.values(grid).map((g) => g.row))].sort((a, b) => a - b);
  for (const g of Object.values(grid)) g.row = rowsUsed.indexOf(g.row);

  // storage: under the column of the first main component it talks to, else the nearest free column
  const storage = plan.components.filter((c) => c.role === "storage").map((c) => c.id);
  const sOrder: string[] = [];
  for (const s of plan.steps) for (const id of [s.from, s.to]) if (storage.includes(id) && !sOrder.includes(id)) sOrder.push(id);
  for (const id of storage) if (!sOrder.includes(id)) sOrder.push(id);
  const slots = new Set<string>();
  const cols = COL_X.length;
  const allowedCols = (id: string): number[] | null => {
    const node = [...bt.nodes.values()].find((n) => n.b.contains.includes(id));
    if (!node) return null;
    const members = new Set<string>();
    const walk = (n: BoundaryNode) => {
      n.b.contains.forEach((m) => members.add(m));
      n.children.forEach((c) => {
        const cn = bt.nodes.get(c);
        if (cn) walk(cn);
      });
    };
    walk(node);
    const used = [...members].filter((m) => grid[m]?.zone === "main").map((m) => grid[m].col);
    if (!used.length) return null;
    const lo = Math.min(...used);
    const hi = Math.max(...used);
    return Array.from({ length: hi - lo + 1 }, (_, i) => lo + i);
  };
  sOrder.forEach((id, k) => {
    let pref = k % cols;
    for (const s of plan.steps) {
      const other = s.from === id ? s.to : s.to === id ? s.from : null;
      if (other && grid[other]?.zone === "main") {
        pref = grid[other].col;
        break;
      }
    }
    // stay inside the columns its boundary already spans, so the boundary doesn't swallow other columns
    const allowed = allowedCols(id);
    const pool = allowed ?? [...Array(cols).keys()];
    for (let row = 0; ; row++) {
      const order = [...pool].sort((a, b) => Math.abs(a - pref) - Math.abs(b - pref) || a - b);
      const col = order.find((c) => !slots.has(`${c}:${row}`));
      if (col !== undefined) {
        slots.add(`${col}:${row}`);
        grid[id] = { col, row, zone: "storage" };
        break;
      }
    }
  });
  return grid;
}

/** Slot a bottom-row component under the column of the first main component it talks to. */
function assignSlots(ids: string[], plan: Plan, grid: Grid): Map<string, number> {
  const taken = new Set<number>();
  const result = new Map<string, number>();
  const slotCount = COL_X.length;
  ids.forEach((id, k) => {
    let pref: number | null = null;
    for (const s of plan.steps) {
      const other = s.from === id ? s.to : s.to === id ? s.from : null;
      if (other && grid[other]) {
        pref = grid[other].col;
        break;
      }
    }
    // slot index = row * slotCount + col; scan right (wrapping to the next row) until free
    let col = pref ?? k % slotCount;
    let row = 0;
    while (taken.has(row * slotCount + col)) {
      col++;
      if (col >= slotCount) {
        col = 0;
        row++;
      }
    }
    taken.add(row * slotCount + col);
    result.set(id, row * slotCount + col);
  });
  return result;
}

function buildGeo(plan: Plan, grid: Grid, bt: ReturnType<typeof boundaryTree>): Geo {
  const boxes = new Map<string, Rect>();
  const depth = bt.maxDepth;
  const pitch = 160 + GRID * Math.max(0, depth - 1);
  const mainTop = snapUp(100 + PAD * depth);

  const rows = Object.values(grid).reduce((m, g) => (g.zone === "main" ? Math.max(m, g.row + 1) : m), 0);
  const storageTop = mainTop + rows * pitch;
  for (const [id, g] of Object.entries(grid)) {
    const top = g.zone === "main" ? mainTop : storageTop;
    boxes.set(id, { x: COL_X[g.col], y: top + g.row * pitch, w: BOX_W, h: BOX_H });
  }

  const ops = plan.components.filter((c) => c.role === "ops").map((c) => c.id);
  const place = (ids: string[], top: number, slots: Map<string, number>) => {
    for (const id of ids) {
      const slot = slots.get(id) ?? 0;
      const col = slot % COL_X.length;
      const row = Math.floor(slot / COL_X.length);
      boxes.set(id, { x: COL_X[col], y: top + row * pitch, w: BOX_W, h: BOX_H });
    }
  };

  // boundaries around everything that isn't an ops component
  const bounds = computeBoundaries(boxes, bt);

  let opsInfo: Geo["ops"] = null;
  if (ops.length) {
    const lowest = Math.max(
      ...[...boxes.values()].map((r) => r.y + r.h),
      ...bounds.map((b) => b.rect.y + b.rect.h),
      mainTop,
    );
    const opsTop = snapUp(lowest + 80);
    // ops slots: prefer the column of what they deploy to, using the already-placed boxes' columns
    const colOf = (id: string) => {
      const r = boxes.get(id);
      return r ? COL_X.indexOf(r.x) : -1;
    };
    const fakeGrid: Grid = {};
    for (const id of boxes.keys()) if (colOf(id) >= 0) fakeGrid[id] = { col: colOf(id), row: 0, zone: "main" };
    place(ops, opsTop, assignSlots(ops, plan, fakeGrid));
    const rect = inflate(bbox(ops.map((id) => boxes.get(id)!)), PAD);
    opsInfo = { rect, members: ops };
  }
  return { boxes, bounds, ops: opsInfo };
}

function computeBoundaries(boxes: Map<string, Rect>, bt: ReturnType<typeof boundaryTree>): BoundaryRect[] {
  const out: BoundaryRect[] = [];
  const memo = new Map<string, BoundaryRect | null>();
  const visit = (label: string): BoundaryRect | null => {
    if (memo.has(label)) return memo.get(label)!;
    const node = bt.nodes.get(label)!;
    const rects: Rect[] = [];
    const members = new Set<string>();
    for (const id of node.b.contains) {
      const r = boxes.get(id);
      if (r) {
        rects.push(r);
        members.add(id);
      }
    }
    for (const child of node.children) {
      const cr = visit(child);
      if (cr) {
        rects.push(cr.rect);
        cr.members.forEach((m) => members.add(m));
      }
    }
    if (!rects.length) {
      memo.set(label, null);
      return null;
    }
    const res: BoundaryRect = { label, rect: inflate(bbox(rects), PAD), members, parent: node.b.inside };
    memo.set(label, res);
    out.push(res);
    return res;
  };
  for (const label of bt.nodes.keys()) visit(label);
  return out;
}

// ------------------------------------------------------------------ routing

interface Attach {
  p: Pt;
  side: number; // 0 top, 1 right, 2 bottom, 3 left
  frac: number;
}
interface Route {
  step: PlanStep;
  a: Attach;
  b: Attach;
  /** Bend points between a and b (empty = straight arrow). */
  via: Pt[];
  cost: number;
}

const polyline = (r: Route): Pt[] => [r.a.p, ...r.via, r.b.p];

const NORMAL: Pt[] = [[0, -1], [1, 0], [0, 1], [-1, 0]]; // outward normal per side: top, right, bottom, left
/** Does the segment from -> to leave a box side outward (not graze along its edge)? */
function leavesOutward(side: number, from: Pt, to: Pt): boolean {
  const l = Math.hypot(to[0] - from[0], to[1] - from[1]);
  if (l < 1) return false;
  const n = NORMAL[side];
  return ((to[0] - from[0]) * n[0] + (to[1] - from[1]) * n[1]) / l >= 0.3;
}

function attachPoints(r: Rect, fracs: number[]): Attach[] {
  const out: Attach[] = [];
  for (const f of fracs) {
    out.push({ p: [r.x + f * r.w, r.y], side: 0, frac: f });
    out.push({ p: [r.x + r.w, r.y + f * r.h], side: 1, frac: f });
    out.push({ p: [r.x + f * r.w, r.y + r.h], side: 2, frac: f });
    out.push({ p: [r.x, r.y + f * r.h], side: 3, frac: f });
  }
  return out;
}

const shrink = (r: Rect, m: number): Rect => ({ x: r.x + m, y: r.y + m, w: r.w - 2 * m, h: r.h - 2 * m });

/** Boundary outline coordinates; detour lanes steer clear of them so arrows never run along a dashed line. */
interface Edges {
  xs: number[];
  ys: number[];
}

function edgesOf(geo: Geo): Edges {
  const rects = [...geo.bounds.map((b) => b.rect), ...(geo.ops ? [geo.ops.rect] : [])];
  return { xs: rects.flatMap((r) => [r.x, r.x + r.w]), ys: rects.flatMap((r) => [r.y, r.y + r.h]) };
}

/** Free lanes between rows and columns (and just outside the outermost boxes) that detours can run through. */
function lanesOf(boxes: Map<string, Rect>, edges: Edges): { xs: number[]; ys: number[] } {
  const rects = [...boxes.values()];
  const uniq = (v: number[]) => [...new Set(v)].sort((p, q) => p - q);
  const lefts = uniq(rects.map((r) => r.x));
  const tops = uniq(rects.map((r) => r.y));
  // nudge a lane sideways until it is >= 9px from every boundary outline
  const clear = (v: number, near: number[]): number | null => {
    for (const off of [0, -14, 14, -28, 28]) if (near.every((e) => Math.abs(v + off - e) >= 9)) return v + off;
    return null;
  };
  const xs: number[] = [];
  const ys: number[] = [];
  const addX = (v: number) => {
    const c = clear(v, edges.xs);
    if (c !== null) xs.push(c);
  };
  const addY = (v: number) => {
    const c = clear(v, edges.ys);
    if (c !== null) ys.push(c);
  };
  addX(lefts[0] - 15);
  addX(lefts[lefts.length - 1] + BOX_W + 15);
  for (let i = 0; i + 1 < lefts.length; i++) if (lefts[i + 1] - (lefts[i] + BOX_W) >= 40) addX((lefts[i] + BOX_W + lefts[i + 1]) / 2);
  addY(tops[0] - 15);
  addY(tops[tops.length - 1] + BOX_H + 15);
  for (let i = 0; i + 1 < tops.length; i++) if (tops[i + 1] - (tops[i] + BOX_H) >= 40) addY((tops[i] + BOX_H + tops[i + 1]) / 2);
  return { xs, ys };
}

interface RouteOpts {
  fracs: number[];
  /** Allow Z-shaped detours through the lanes (final routing). Otherwise only straight lines and L-bends. */
  lanes: boolean;
  edges: Edges;
}

function routeAll(plan: Plan, boxes: Map<string, Rect>, opts: RouteOpts): { routes: Route[]; total: number; crossings: number } {
  const routes: Route[] = [];
  const used = new Map<string, number>();
  const sideCount = new Map<string, number>();
  const placed: Pt[][] = [];
  const lanes = opts.lanes ? lanesOf(boxes, opts.edges) : { xs: [] as number[], ys: [] as number[] };
  let total = 0;
  let crossings = 0;

  for (const step of plan.steps) {
    const rf = boxes.get(step.from);
    const rt = boxes.get(step.to);
    if (!rf || !rt) continue;
    const obstacles: Rect[] = [];
    for (const [id, r] of boxes) if (id !== step.from && id !== step.to) obstacles.push(inflate(r, 8));
    const ownF = shrink(rf, 2);
    const ownT = shrink(rt, 2);

    let best: Route | null = null;
    let bestCross = 0;
    for (const a of attachPoints(rf, opts.fracs)) {
      for (const b of attachPoints(rt, opts.fracs)) {
        const [ax, ay] = a.p;
        const [bx, by] = b.p;
        // candidate bend sets: straight, two L-bends, and (optionally) Z-detours through the lanes
        const shapes: Pt[][] = [[], [[ax, by]], [[bx, ay]]];
        for (const m of lanes.xs) shapes.push([[m, ay], [m, by]]);
        for (const m of lanes.ys) shapes.push([[ax, m], [bx, m]]);

        for (const via of shapes) {
          const pts: Pt[] = [a.p, ...via, b.p];
          let len = 0;
          let degenerate = false;
          for (let i = 0; i + 1 < pts.length; i++) {
            const l = Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
            if (l < 1) degenerate = true;
            len += l;
          }
          if (degenerate && via.length) continue;
          if (Math.hypot(bx - ax, by - ay) < 24) continue;
          let cost = len * 0.15 + 55 * via.length;
          if (!via.length) cost += 0.1 * Math.min(Math.abs(bx - ax), Math.abs(by - ay));
          if (a.frac !== 0.5) cost += 4;
          if (b.frac !== 0.5) cost += 4;
          if (!leavesOutward(a.side, a.p, pts[1]) || !leavesOutward(b.side, b.p, pts[pts.length - 2])) cost += 1000;
          if (best && cost >= best.cost) continue; // already worse before the expensive tests
          for (let i = 0; i + 1 < pts.length; i++) {
            const p = pts[i];
            const q = pts[i + 1];
            if (segHitsRect(p, q, ownF) || segHitsRect(p, q, ownT)) cost += 1000;
            for (const o of obstacles) if (segHitsRect(p, q, o)) cost += 1000;
          }
          if (best && cost >= best.cost) continue;
          const ka = `${step.from}|${a.side}|${a.frac}`;
          const kb = `${step.to}|${b.side}|${b.frac}`;
          if (used.has(ka)) cost += 400;
          if (used.has(kb)) cost += 400;
          cost += 15 * (sideCount.get(`${step.from}|${a.side}`) ?? 0) + 15 * (sideCount.get(`${step.to}|${b.side}`) ?? 0);
          let cross = 0;
          for (const other of placed)
            for (let i = 0; i + 1 < pts.length; i++)
              for (let j = 0; j + 1 < other.length; j++) if (segsCross(pts[i], pts[i + 1], other[j], other[j + 1])) cross++;
          cost += 150 * cross;
          if (!best || cost < best.cost) {
            best = { step, a, b, via, cost };
            bestCross = cross;
          }
        }
      }
    }
    if (!best) continue;
    routes.push(best);
    total += best.cost;
    crossings += bestCross;
    placed.push(polyline(best));
    for (const [id, at] of [[step.from, best.a], [step.to, best.b]] as const) {
      used.set(`${id}|${at.side}|${at.frac}`, 1);
      sideCount.set(`${id}|${at.side}`, (sideCount.get(`${id}|${at.side}`) ?? 0) + 1);
    }
  }
  return { routes, total, crossings };
}

/** Count components visually inside a boundary that don't belong to it, and boundaries that partially overlap. */
function boundaryProblems(plan: Plan, geo: Geo): { intruders: [string, string][]; overlaps: [string, string][] } {
  const intruders: [string, string][] = [];
  const bov: [string, string][] = [];
  const all = geo.bounds;
  for (const b of all) {
    for (const c of plan.components) {
      if (b.members.has(c.id)) continue;
      const r = geo.boxes.get(c.id);
      if (r && overlaps(inflate(r, 0), b.rect)) intruders.push([b.label, c.name]);
    }
  }
  for (let i = 0; i < all.length; i++)
    for (let j = i + 1; j < all.length; j++) {
      const a = all[i].rect;
      const b = all[j].rect;
      if (overlaps(a, b) && !contains(a, b) && !contains(b, a)) bov.push([all[i].label, all[j].label]);
    }
  if (geo.ops) {
    for (const b of all)
      if (overlaps(b.rect, geo.ops.rect)) bov.push([b.label, "Deploy and operate"]);
  }
  return { intruders, overlaps: bov };
}

function cost(plan: Plan, grid: Grid, bt: ReturnType<typeof boundaryTree>): number {
  const geo = buildGeo(plan, grid, bt);
  const { total } = routeAll(plan, geo.boxes, { fracs: [0.5], lanes: true, edges: edgesOf(geo) });
  const bp = boundaryProblems(plan, geo);
  // a little pressure towards compact layouts: every extra storage row costs something
  const storageRowsUsed = Object.values(grid).reduce((m, g) => (g.zone === "storage" ? Math.max(m, g.row + 1) : m), 0);
  // reading-order prior: the story should flow left -> right and top -> bottom
  let order = 0;
  for (const s of plan.steps) {
    const a = geo.boxes.get(s.from);
    const b = geo.boxes.get(s.to);
    if (!a || !b || s.twoWay) continue;
    if (b.y < a.y) order += 40 * Math.round((a.y - b.y) / 100);
    if (b.x < a.x) order += 15;
  }
  return total + 1500 * bp.intruders.length + 1500 * bp.overlaps.length + 90 * Math.max(0, storageRowsUsed - 1) + order;
}

/**
 * Layout search: hill-climb (swap / move within a zone), then a few seeded random restarts
 * from perturbed copies of the best layout. Boundary integrity is weighted far above
 * arrow crossings, so a boundary never silently swallows an unrelated box.
 */
function optimise(plan: Plan, start: Grid, bt: ReturnType<typeof boundaryTree>): Grid {
  const ids = Object.keys(start);
  if (ids.length < 2 || plan.steps.length === 0) return start;
  const mainRows = Object.values(start).reduce((m, g) => (g.zone === "main" ? Math.max(m, g.row + 1) : m), 0);
  const storageCount = ids.filter((id) => start[id].zone === "storage").length;
  const storageRows = Math.max(1, Math.ceil(storageCount / 2));
  const rand = mulberry32(hashStr(plan.title + ids.join()));
  // fixed evaluation budget (not wall-clock) so the same plan always gives the same diagram
  let evals = 0;
  const MAX_EVALS = 1500;
  const left = () => evals < MAX_EVALS;
  const score = (g: Grid) => {
    evals++;
    return cost(plan, g, bt);
  };

  const freeSlot = (grid: Grid, id: string, c: number, r: number) =>
    !ids.some((x) => x !== id && grid[x].zone === grid[id].zone && grid[x].col === c && grid[x].row === r);

  const climb = (from: Grid): { grid: Grid; cost: number } => {
    let grid = from;
    let best = score(grid);
    const accept = (next: Grid): boolean => {
      const c = score(next);
      if (c < best - 1e-6) {
        best = c;
        grid = next;
        return true;
      }
      return false;
    };
    for (let pass = 0; pass < 6; pass++) {
      let improved = false;
      for (let i = 0; i < ids.length && left(); i++) {
        const id = ids[i];
        for (let j = i + 1; j < ids.length; j++) {
          const o = ids[j];
          const a = grid[id];
          const b = grid[o];
          if (a.zone !== b.zone) continue;
          if (a.zone === "main" && a.col !== b.col) continue;
          if (a.col === b.col && a.row === b.row) continue;
          improved = accept({ ...grid, [id]: { ...a, col: b.col, row: b.row }, [o]: { ...b, col: a.col, row: a.row } }) || improved;
        }
        const g = grid[id];
        const cols = g.zone === "main" ? [g.col] : [...Array(COL_X.length).keys()];
        const rows = g.zone === "main" ? mainRows : storageRows;
        for (const c of cols)
          for (let r = 0; r < rows; r++) {
            const cur = grid[id];
            if ((c === cur.col && r === cur.row) || !freeSlot(grid, id, c, r)) continue;
            improved = accept({ ...grid, [id]: { ...cur, col: c, row: r } }) || improved;
          }
      }
      if (!improved || !left()) break;
    }
    return { grid, cost: best };
  };

  const perturb = (g: Grid): Grid => {
    let out = g;
    const n = 2 + Math.floor(rand() * 3);
    for (let k = 0; k < n; k++) {
      const id = ids[Math.floor(rand() * ids.length)];
      const o = ids[Math.floor(rand() * ids.length)];
      const a = out[id];
      const b = out[o];
      if (id === o || a.zone !== b.zone) continue;
      if (a.zone === "main" && a.col !== b.col) continue;
      out = { ...out, [id]: { ...a, col: b.col, row: b.row }, [o]: { ...b, col: a.col, row: a.row } };
    }
    return out;
  };

  let best = climb(start);
  for (let r = 0; r < 12 && left() && best.cost > 0.5; r++) {
    const cand = climb(perturb(best.grid));
    if (cand.cost < best.cost - 1e-6) best = cand;
  }
  return best.grid;
}

// ------------------------------------------------------------------ labels

interface Placed {
  lines: string;
  rect: Rect;
  ok: boolean;
}

function placeLabels(
  routes: Route[],
  geo: Geo,
  fixed: Rect[], // title + boundary labels
): Placed[] {
  const boxRects = [...geo.boxes.values()].map((r) => inflate(r, 6));
  const outlines = [...geo.bounds.map((b) => b.rect), ...(geo.ops ? [geo.ops.rect] : [])];
  const lines = routes.map(polyline);
  const hitsLine = (pts: Pt[], r: Rect) => pts.some((p, i) => i + 1 < pts.length && segHitsRect(p, pts[i + 1], r));
  const placed: Rect[] = [];
  const out: Placed[] = [];

  routes.forEach((route, idx) => {
    const text = `${route.step.n}. ${route.step.label}`;
    const words = text.split(" ");
    const variants = [text];
    if (words.length >= 3) {
      const mid = Math.ceil(words.length / 2);
      variants.push(`${words.slice(0, mid).join(" ")}\n${words.slice(mid).join(" ")}`);
    }
    // anchor the label on the middle of the longest segment
    const pl = lines[idx];
    let longest = 0;
    let mx = pl[0][0];
    let my = pl[0][1];
    for (let i = 0; i + 1 < pl.length; i++) {
      const l = Math.hypot(pl[i + 1][0] - pl[i][0], pl[i + 1][1] - pl[i][1]);
      if (l > longest) {
        longest = l;
        mx = (pl[i][0] + pl[i + 1][0]) / 2;
        my = (pl[i][1] + pl[i + 1][1]) / 2;
      }
    }

    let best = null as { rect: Rect; text: string; score: number } | null;
    for (const radius of [150, 320]) {
      const stepPx = radius > 150 ? 20 : 10;
      for (let vi = 0; vi < variants.length; vi++) {
        const t = variants[vi];
        const w = textW(t, 14);
        const h = textH(t, 14);
        for (let dx = -radius; dx <= radius; dx += stepPx) {
          for (let dy = -radius; dy <= radius; dy += stepPx) {
            const rect: Rect = { x: Math.round(mx + dx - w / 2), y: Math.round(my + dy - h / 2), w, h };
            if (rect.x < 10 || rect.y < 10) continue;
            const padded = inflate(rect, 4);
            let bad = false;
            for (const b of boxRects) if (overlaps(padded, b)) { bad = true; break; }
            if (bad) continue;
            for (const o of outlines) if (crossesOutline(padded, o)) { bad = true; break; }
            if (bad) continue;
            for (const f of fixed) if (overlaps(padded, f)) { bad = true; break; }
            if (bad) continue;
            for (const p of placed) if (overlaps(padded, p)) { bad = true; break; }
            if (bad) continue;
            if (hitsLine(lines[idx], inflate(rect, 3))) continue;
            let score = Math.hypot(dx, dy) + (vi > 0 ? 12 : 0);
            lines.forEach((pts, k) => {
              if (k !== idx && hitsLine(pts, inflate(rect, 2))) score += 250;
            });
            if (!best || score < best.score) best = { rect, text: t, score };
          }
        }
      }
      if (best && best.score < 250) break;
    }
    if (best) {
      placed.push(best.rect);
      out.push({ lines: best.text, rect: best.rect, ok: true });
    } else {
      const t = variants[0];
      const rect = { x: Math.round(mx + 8), y: Math.round(my - 8), w: textW(t, 14), h: textH(t, 14) };
      placed.push(rect);
      out.push({ lines: t, rect, ok: false });
    }
  });
  return out;
}

// ------------------------------------------------------------------ scene building

export function layoutPlan(input: Plan): LayoutResult {
  const { plan, warnings } = normalizePlan(input);
  const bt = boundaryTree(plan);
  const grid = optimise(plan, initialGrid(plan, bt), bt);
  const geo = buildGeo(plan, grid, bt);
  const { routes, crossings } = routeAll(plan, geo.boxes, { fracs: [0.5, 0.25, 0.75], lanes: true, edges: edgesOf(geo) });

  const rand = mulberry32(hashStr(plan.title + plan.components.map((c) => c.id).join()));
  const seed = () => 1 + Math.floor(rand() * 2147483646);
  const elements: ExEl[] = [];
  const byId = new Map(plan.components.map((c) => [c.id, c]));

  const base = (id: string, type: string, x: number, y: number, w: number, h: number) => ({
    id,
    type,
    x,
    y,
    width: w,
    height: h,
    angle: 0,
    opacity: 100,
    groupIds: [] as string[],
    frameId: null,
    seed: seed(),
    version: 1,
    versionNonce: seed(),
    isDeleted: false,
    updated: 1,
    link: null,
    locked: false,
  });

  const text = (id: string, t: string, x: number, y: number, size: number): ExEl => ({
    ...base(id, "text", x, y, textW(t, size), textH(t, size)),
    strokeColor: INK,
    backgroundColor: "transparent",
    fillStyle: "solid",
    strokeWidth: 2,
    strokeStyle: "solid",
    roughness: 1,
    roundness: null,
    boundElements: null,
    text: t,
    originalText: t,
    fontSize: size,
    fontFamily: 5,
    textAlign: "left",
    verticalAlign: "top",
    containerId: null,
    lineHeight: LINE_H,
    autoResize: true,
  });

  const dashedRect = (id: string, r: Rect): ExEl => ({
    ...base(id, "rectangle", r.x, r.y, r.w, r.h),
    strokeColor: GREY,
    backgroundColor: "transparent",
    fillStyle: "solid",
    strokeWidth: 2,
    strokeStyle: "dashed",
    roughness: 1,
    roundness: { type: 3 },
    boundElements: null,
  });

  // outermost boundaries first so they paint behind
  const sortedBounds = [...geo.bounds].sort((a, b) => b.rect.w * b.rect.h - a.rect.w * a.rect.h);
  const labelRects: Rect[] = [];
  const titleText = text("title", plan.title, 40, 30, 36);
  const titleRect: Rect = { x: 40, y: 30, w: titleText.width, h: titleText.height };

  sortedBounds.forEach((b, i) => {
    elements.push(dashedRect(`boundary-${i + 1}`, b.rect));
  });
  if (geo.ops) elements.push(dashedRect("boundary-ops", geo.ops.rect));
  sortedBounds.forEach((b, i) => {
    const t = text(`boundary-${i + 1}-label`, b.label, b.rect.x + 10, b.rect.y + 6, 16);
    labelRects.push({ x: t.x, y: t.y, w: t.width, h: t.height });
    elements.push(t);
  });
  if (geo.ops) {
    const t = text("boundary-ops-label", "Deploy and operate", geo.ops.rect.x + 10, geo.ops.rect.y + 6, 16);
    labelRects.push({ x: t.x, y: t.y, w: t.width, h: t.height });
    elements.push(t);
  }
  elements.push(titleText);

  // boxes
  const boxEls = new Map<string, ExEl>();
  for (const c of plan.components) {
    const r = geo.boxes.get(c.id);
    if (!r) continue;
    const col = ROLE_COLORS[c.role];
    const el: ExEl = {
      ...base(`box-${c.id}`, "rectangle", r.x, r.y, BOX_W, BOX_H),
      strokeColor: col.stroke,
      backgroundColor: col.bg,
      fillStyle: "hachure",
      strokeWidth: 2,
      strokeStyle: "solid",
      roughness: 1,
      roundness: { type: 3 },
      boundElements: [],
    };
    boxEls.set(c.id, el);
    elements.push(el);
    elements.push(text(`box-${c.id}-name`, c.name, r.x + 16, r.y + 10, 20));
    elements.push(text(`box-${c.id}-desc`, c.description, r.x + 16, r.y + 38, 14));
  }

  // arrows
  for (const rt of routes) {
    const s = rt.step;
    const from = byId.get(s.from)!;
    const abs = polyline(rt);
    const pts = abs.map(([x, y]): Pt => [x - rt.a.p[0], y - rt.a.p[1]]);
    const xsP = pts.map((q) => q[0]);
    const ysP = pts.map((q) => q[1]);
    const id = `arrow-${s.n}`;
    const el: ExEl = {
      ...base(id, "arrow", rt.a.p[0], rt.a.p[1], Math.max(...xsP) - Math.min(...xsP), Math.max(...ysP) - Math.min(...ysP)),
      strokeColor: ROLE_COLORS[from.role].stroke,
      backgroundColor: "transparent",
      fillStyle: "solid",
      strokeWidth: 2,
      strokeStyle: s.style,
      roughness: 1,
      roundness: { type: 2 },
      boundElements: null,
      points: pts,
      lastCommittedPoint: null,
      startBinding: { elementId: `box-${s.from}`, focus: 0, gap: 4 },
      endBinding: { elementId: `box-${s.to}`, focus: 0, gap: 4 },
      startArrowhead: s.twoWay ? "arrow" : null,
      endArrowhead: "arrow",
      elbowed: false,
    };
    elements.push(el);
    for (const bid of [s.from, s.to]) {
      const be = boxEls.get(bid);
      if (be) (be.boundElements as { id: string; type: string }[]).push({ id, type: "arrow" });
    }
  }

  // arrow labels
  const labels = placeLabels(routes, geo, [titleRect, ...labelRects]);
  routes.forEach((rt, i) => {
    const l = labels[i];
    if (!l.ok) warnings.push(`Couldn't find a clear spot for label ${rt.step.n}; check it in Excalidraw.`);
    elements.push(text(`label-${rt.step.n}`, l.lines, l.rect.x, l.rect.y, 14));
  });

  // keep everything on-canvas (only matters when deep nesting pushes a boundary left of x=0)
  const minX = Math.min(...elements.filter((e) => e.id !== "title").map((e) => e.x));
  if (minX < 20) {
    const shift = snapUp(20 - minX);
    for (const e of elements) if (e.id !== "title") e.x += shift;
  }

  const scene: Scene = {
    type: "excalidraw",
    version: 2,
    source: "https://excalidraw.com",
    elements,
    appState: { viewBackgroundColor: BG, gridSize: GRID },
    files: {},
  };
  // Real extents. An arrow's stored width/height is its points' range, but its x/y is its FIRST point, so for an
  // upward or leftward arrow x+width / y+height overshoots the drawn line; measure arrows by their points instead.
  const right = (e: ExEl) => (e.type === "arrow" ? Math.max(...(e.points as Pt[]).map((q) => e.x + q[0])) : e.x + e.width);
  const bottom = (e: ExEl) => (e.type === "arrow" ? Math.max(...(e.points as Pt[]).map((q) => e.y + q[1])) : e.y + e.height);
  const maxX = Math.max(...elements.map(right));
  const maxY = Math.max(...elements.map(bottom));
  const checks = validateScene(scene, plan, crossings, geo);

  return { scene, plan, warnings, checks, filename: `${plan.topic}-data-flow.excalidraw`, width: maxX + 40, height: maxY + 40 };
}

// ------------------------------------------------------------------ Step 5 checks

export function validateScene(scene: Scene, plan: Plan, crossings: number, geo?: Geo): Check[] {
  const checks: Check[] = [];
  const els = scene.elements;

  // valid JSON
  let jsonOk = true;
  try {
    JSON.parse(JSON.stringify(scene));
  } catch {
    jsonOk = false;
  }
  checks.push({ name: "Valid JSON", ok: jsonOk });

  // unique ids
  const ids = els.map((e) => e.id);
  const dup = ids.filter((id, i) => ids.indexOf(id) !== i);
  checks.push({ name: "Every id is unique", ok: dup.length === 0, detail: dup.length ? `Duplicates: ${[...new Set(dup)].join(", ")}` : undefined });

  // bindings
  const idSet = new Set(ids);
  const badBindings: string[] = [];
  for (const e of els) {
    for (const key of ["startBinding", "endBinding"] as const) {
      const b = e[key] as { elementId: string } | null | undefined;
      if (b && !idSet.has(b.elementId)) badBindings.push(`${e.id}.${key}`);
    }
    const bound = e.boundElements as { id: string }[] | null;
    if (bound) for (const b of bound) if (!idSet.has(b.id)) badBindings.push(`${e.id}.boundElements`);
  }
  checks.push({ name: "Every binding points at a real element", ok: badBindings.length === 0, detail: badBindings.join(", ") || undefined });

  // components once, steps once
  const missingComp = plan.components.filter((c) => els.filter((e) => e.id === `box-${c.id}`).length !== 1);
  checks.push({ name: "Every component appears exactly once", ok: missingComp.length === 0, detail: missingComp.map((c) => c.name).join(", ") || undefined });
  const badSteps = plan.steps.filter((s) => {
    const a = els.filter((e) => e.type === "arrow" && e.id === `arrow-${s.n}`);
    const l = els.filter((e) => e.type === "text" && e.id === `label-${s.n}` && String(e.text).startsWith(`${s.n}. `));
    return a.length !== 1 || l.length !== 1;
  });
  checks.push({ name: "Every step has one numbered arrow", ok: badSteps.length === 0, detail: badSteps.map((s) => `#${s.n}`).join(", ") || undefined });

  // arrow endpoints sit on box edges
  const boxById = new Map(els.filter((e) => e.id.startsWith("box-") && e.type === "rectangle" && !e.id.endsWith("-label")).map((e) => [e.id, e]));
  const off: string[] = [];
  for (const e of els.filter((x) => x.type === "arrow")) {
    const pts = e.points as Pt[];
    const ends: [Pt, string][] = [
      [[e.x + pts[0][0], e.y + pts[0][1]], (e.startBinding as { elementId: string }).elementId],
      [[e.x + pts[pts.length - 1][0], e.y + pts[pts.length - 1][1]], (e.endBinding as { elementId: string }).elementId],
    ];
    for (const [p, bid] of ends) {
      const b = boxById.get(bid);
      if (!b) continue;
      const onX = Math.abs(p[0] - b.x) < 0.5 || Math.abs(p[0] - (b.x + b.width)) < 0.5;
      const onY = Math.abs(p[1] - b.y) < 0.5 || Math.abs(p[1] - (b.y + b.height)) < 0.5;
      const inX = p[0] >= b.x - 0.5 && p[0] <= b.x + b.width + 0.5;
      const inY = p[1] >= b.y - 0.5 && p[1] <= b.y + b.height + 0.5;
      if (!((onX && inY) || (onY && inX))) off.push(e.id);
    }
  }
  checks.push({ name: "Arrows start and end on box edges", ok: off.length === 0, detail: off.join(", ") || undefined });

  // text overlaps
  const rectOf = (e: ExEl): Rect => ({ x: e.x, y: e.y, w: e.width, h: e.height });
  const texts = els.filter((e) => e.type === "text");
  const outlineRects = els.filter((e) => e.type === "rectangle").map((e) => ({ id: e.id, r: rectOf(e) }));
  const bad: string[] = [];
  for (const t of texts) {
    const tr = rectOf(t);
    for (const o of outlineRects) if (crossesOutline(tr, o.r)) bad.push(`${t.id} crosses ${o.id}`);
  }
  for (let i = 0; i < texts.length; i++)
    for (let j = i + 1; j < texts.length; j++)
      if (overlaps(rectOf(texts[i]), rectOf(texts[j]))) bad.push(`${texts[i].id} overlaps ${texts[j].id}`);
  checks.push({ name: "No text overlaps a box edge or another label", ok: bad.length === 0, detail: bad.slice(0, 4).join("; ") || undefined });

  // names fit in boxes
  const tight = texts.filter((t) => t.id.startsWith("box-") && (t.id.endsWith("-name") || t.id.endsWith("-desc"))).filter((t) => {
    const box = boxById.get(t.id.replace(/-(name|desc)$/, ""));
    return box ? t.x + t.width > box.x + box.width - 8 : false;
  });
  checks.push({ name: "Box text fits inside its box", ok: tight.length === 0, detail: tight.map((t) => t.id).join(", ") || undefined });

  // grid + gaps
  const boxes = [...boxById.values()];
  const offGrid = boxes.filter((b) => b.x % GRID !== 0 || b.y % GRID !== 0);
  checks.push({ name: "Boxes snap to the 20px grid", ok: offGrid.length === 0, detail: offGrid.map((b) => b.id).join(", ") || undefined });
  const tooClose: string[] = [];
  for (let i = 0; i < boxes.length; i++)
    for (let j = i + 1; j < boxes.length; j++) {
      const a = boxes[i];
      const b = boxes[j];
      const xOverlap = a.x < b.x + b.width && b.x < a.x + a.width;
      if (!xOverlap) continue;
      const gap = a.y < b.y ? b.y - (a.y + a.height) : a.y - (b.y + b.height);
      if (gap < 60) tooClose.push(`${a.id}/${b.id}`);
    }
  checks.push({ name: "At least 60px between stacked boxes", ok: tooClose.length === 0, detail: tooClose.join(", ") || undefined });

  // role colours
  const colours = new Set(plan.components.map((c) => ROLE_COLORS[c.role].stroke));
  checks.push({ name: "At most 4 role colours plus grey", ok: colours.size <= 4, detail: `${colours.size} used` });

  // boundaries
  if (geo) {
    const bp = boundaryProblems(plan, geo);
    checks.push({
      name: "Boundaries only contain their own components",
      ok: bp.intruders.length === 0 && bp.overlaps.length === 0,
      detail:
        [...bp.intruders.map(([b, c]) => `"${c}" sits inside "${b}"`), ...bp.overlaps.map(([a, b]) => `"${a}" overlaps "${b}"`)]
          .slice(0, 3)
          .join("; ") || undefined,
    });
  }

  checks.push({
    name: "No arrows cross",
    ok: crossings === 0,
    detail: crossings ? `${crossings} crossing${crossings > 1 ? "s" : ""} the layout couldn't avoid` : undefined,
  });
  return checks;
}

export function readmeSnippet(topic: string, title: string): string {
  return `![${title}](docs/${topic}-data-flow.png)\n[Editable Excalidraw diagram](docs/${topic}-data-flow.excalidraw)`;
}
