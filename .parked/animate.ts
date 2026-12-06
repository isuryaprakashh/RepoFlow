/**
 * Flow playback: a timeline over the plan's numbered steps, a pure "what does the diagram look like at
 * time t" function, and three consumers: the live on-page player, an animated SVG (SMIL, works in a
 * README <img>) and an animated GIF. Browser-only (it touches the DOM).
 */
import { applyPalette, GIFEncoder, quantize } from "gifenc";
import type { ExEl, Scene } from "./layout";
import { drawScene, HAND_FONT } from "./render";
import type { Plan } from "./types";

const SVG_NS = "http://www.w3.org/2000/svg";
export const BAND = 64; // caption strip under the diagram
const INTRO = 1.2;
const STEP = 2.4;
const DRAW = 1.4;
const FADE = 0.35;
const OUTRO = 3;
export const DIM = 0.22;

type Pt = [number, number];
export interface TStep {
  n: number;
  label: string;
  from: string;
  to: string;
  fromName: string;
  toName: string;
  start: number;
  pts: Pt[];
  len: number;
  color: string;
}
export interface Timeline {
  steps: TStep[];
  total: number;
  /** element id -> component id, for box rectangles and their two text lines */
  boxOf: Map<string, string>;
  /** component id -> index of the first step that touches it */
  firstStep: Map<string, number>;
}

export function buildTimeline(scene: Scene, plan: Plan): Timeline {
  const name = new Map(plan.components.map((c) => [c.id, c.name]));
  const byId = new Map<string, ExEl>(scene.elements.map((e) => [e.id, e]));
  const steps: TStep[] = [...plan.steps]
    .sort((a, b) => a.n - b.n)
    .map((s, i) => {
      const el = byId.get(`arrow-${s.n}`);
      const rel = ((el?.points as Pt[] | undefined) ?? [[0, 0]]) as Pt[];
      const pts = rel.map(([x, y]): Pt => [(el?.x ?? 0) + x, (el?.y ?? 0) + y]);
      let len = 0;
      for (let k = 1; k < pts.length; k++) len += Math.hypot(pts[k][0] - pts[k - 1][0], pts[k][1] - pts[k - 1][1]);
      return {
        n: s.n,
        label: s.label,
        from: s.from,
        to: s.to,
        fromName: name.get(s.from) ?? s.from,
        toName: name.get(s.to) ?? s.to,
        start: INTRO + i * STEP,
        pts,
        len,
        color: String(el?.strokeColor ?? "#1971c2"),
      };
    });
  const boxOf = new Map<string, string>();
  const firstStep = new Map<string, number>();
  for (const c of plan.components) for (const suffix of ["", "-name", "-desc"]) boxOf.set(`box-${c.id}${suffix}`, c.id);
  steps.forEach((s, i) => {
    if (!firstStep.has(s.from)) firstStep.set(s.from, i);
    if (!firstStep.has(s.to)) firstStep.set(s.to, i);
  });
  return { steps, total: INTRO + steps.length * STEP + OUTRO, boxOf, firstStep };
}

const clamp01 = (v: number) => Math.max(0, Math.min(1, v));
const ease = (p: number) => (p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2);

export interface Frame {
  opacity: Map<string, number>;
  packet: { x: number; y: number; o: number; color: string } | null;
  /** index of the step being narrated; -1 intro, -2 outro */
  caption: number;
}

export function frameAt(tl: Timeline, scene: Scene, t: number): Frame {
  const outroAt = INTRO + tl.steps.length * STEP;
  const outro = t >= outroAt;
  const opacity = new Map<string, number>();
  for (const el of scene.elements) {
    const id = el.id;
    let o = 1;
    const comp = tl.boxOf.get(id);
    if (comp !== undefined) {
      const fs = tl.firstStep.get(comp);
      if (fs === undefined) o = outro ? DIM + (1 - DIM) * clamp01((t - outroAt) / FADE) : DIM;
      else o = outro ? 1 : DIM + (1 - DIM) * clamp01((t - tl.steps[fs].start) / FADE);
    } else if (/^(arrow|label)-\d+$/.test(id)) {
      const n = Number(id.split("-")[1]);
      const i = tl.steps.findIndex((s) => s.n === n);
      if (i >= 0) {
        const s = tl.steps[i];
        const appear = clamp01((t - s.start) / FADE);
        const settled = outro || t < s.start + STEP ? 1 : 0.5;
        o = appear * settled;
      }
    }
    opacity.set(id, o);
  }
  let packet: Frame["packet"] = null;
  let caption = t < INTRO ? -1 : outro ? -2 : Math.min(tl.steps.length - 1, Math.floor((t - INTRO) / STEP));
  if (!tl.steps.length) caption = -2;
  if (caption >= 0) {
    const s = tl.steps[caption];
    const k = (t - s.start) / DRAW;
    if (k >= 0 && k <= 1 && s.len > 0) {
      let d = ease(k) * s.len;
      let x = s.pts[0][0];
      let y = s.pts[0][1];
      for (let j = 1; j < s.pts.length; j++) {
        const seg = Math.hypot(s.pts[j][0] - s.pts[j - 1][0], s.pts[j][1] - s.pts[j - 1][1]);
        if (d <= seg || j === s.pts.length - 1) {
          const f = seg ? Math.min(1, d / seg) : 1;
          x = s.pts[j - 1][0] + (s.pts[j][0] - s.pts[j - 1][0]) * f;
          y = s.pts[j - 1][1] + (s.pts[j][1] - s.pts[j - 1][1]) * f;
          break;
        }
        d -= seg;
      }
      packet = { x, y, o: k > 0.9 ? (1 - k) / 0.1 : 1, color: s.color };
    }
  }
  return { opacity, packet, caption };
}

export function captionText(tl: Timeline, caption: number): string {
  if (caption === -1) return "Here is how data moves through the system…";
  if (caption === -2 || !tl.steps[caption]) return `That is the whole flow, in ${tl.steps.length} steps.`;
  const s = tl.steps[caption];
  return `Step ${caption + 1} of ${tl.steps.length}: ${s.label}  (${s.fromName} → ${s.toName})`;
}

// ------------------------------------------------------------------ DOM helpers

export interface Overlay {
  caption: SVGTextElement;
  packet: SVGCircleElement;
  band: SVGGElement;
}

/** Adds the caption strip and travelling dot to an already-drawn scene svg. */
export function addOverlay(svg: SVGSVGElement, width: number, height: number): Overlay {
  svg.setAttribute("viewBox", `0 0 ${width} ${height + BAND}`);
  const band = document.createElementNS(SVG_NS, "g");
  band.setAttribute("data-overlay", "band");
  const bg = document.createElementNS(SVG_NS, "rect");
  bg.setAttribute("x", "0");
  bg.setAttribute("y", String(height));
  bg.setAttribute("width", String(width));
  bg.setAttribute("height", String(BAND));
  bg.setAttribute("fill", "#ffffff");
  const line = document.createElementNS(SVG_NS, "line");
  line.setAttribute("x1", "0");
  line.setAttribute("x2", String(width));
  line.setAttribute("y1", String(height));
  line.setAttribute("y2", String(height));
  line.setAttribute("stroke", "#d9d4c7");
  const caption = document.createElementNS(SVG_NS, "text");
  caption.setAttribute("x", "24");
  caption.setAttribute("y", String(height + 40));
  caption.setAttribute("font-family", HAND_FONT);
  caption.setAttribute("font-size", "24");
  caption.setAttribute("fill", "#24334c");
  band.append(bg, line, caption);
  const packet = document.createElementNS(SVG_NS, "circle");
  packet.setAttribute("data-overlay", "packet");
  packet.setAttribute("r", "9");
  packet.setAttribute("stroke", "#ffffff");
  packet.setAttribute("stroke-width", "3");
  packet.setAttribute("opacity", "0");
  svg.append(band, packet);
  return { caption, packet, band };
}

function setOpacities(svg: SVGSVGElement, opacity: Map<string, number>) {
  svg.querySelectorAll<SVGGElement>("g[data-id]").forEach((g) => {
    const o = opacity.get(g.getAttribute("data-id") ?? "");
    if (o === undefined || o === 1) g.removeAttribute("opacity");
    else g.setAttribute("opacity", String(o));
  });
}

export function applyFrame(svg: SVGSVGElement, ov: Overlay, tl: Timeline, f: Frame) {
  setOpacities(svg, f.opacity);
  ov.caption.textContent = captionText(tl, f.caption);
  if (f.packet) {
    ov.packet.setAttribute("cx", String(f.packet.x));
    ov.packet.setAttribute("cy", String(f.packet.y));
    ov.packet.setAttribute("fill", f.packet.color);
    ov.packet.setAttribute("opacity", String(f.packet.o));
  } else ov.packet.setAttribute("opacity", "0");
}

/** Dim everything except the given focus (hover / click highlight). Pass null to clear. */
export function applyFocus(svg: SVGSVGElement, focus: Map<string, number> | null) {
  setOpacities(svg, focus ?? new Map());
}

/** Back to the normal, fully visible diagram. */
export function clearOverlay(svg: SVGSVGElement) {
  svg.querySelectorAll("[data-overlay]").forEach((n) => n.remove());
  const vb = svg.getAttribute("viewBox")?.split(" ").map(Number);
  if (vb && vb.length === 4) svg.setAttribute("viewBox", `0 0 ${vb[2]} ${vb[3] - BAND}`);
  setOpacities(svg, new Map());
}

// ------------------------------------------------------------------ animated SVG (SMIL)

const FPS_SVG = 12;

export function animatedSvgString(scene: Scene, plan: Plan, width: number, height: number): string {
  const tl = buildTimeline(scene, plan);
  const svg = document.createElementNS(SVG_NS, "svg") as SVGSVGElement;
  svg.setAttribute("width", String(width));
  svg.setAttribute("height", String(height + BAND));
  drawScene(svg, scene, width, height);
  const ov = addOverlay(svg, width, height);
  ov.caption.remove(); // per-step captions are added below (SMIL cannot swap text)

  const times: number[] = [];
  for (let t = 0; t < tl.total; t += 1 / FPS_SVG) times.push(t);
  times.push(tl.total);
  const frames = times.map((t) => frameAt(tl, scene, Math.min(t, tl.total - 1e-6)));
  frames[frames.length - 1] = frameAt(tl, scene, 0); // seamless loop

  const animate = (target: Element, attr: string, vals: number[]) => {
    // keep a sample only where the value changes (plus its neighbours) to keep the file small
    const keep: number[] = [];
    vals.forEach((v, i) => {
      if (i === 0 || i === vals.length - 1 || v !== vals[i - 1] || v !== vals[i + 1]) keep.push(i);
    });
    const a = document.createElementNS(SVG_NS, "animate");
    a.setAttribute("attributeName", attr);
    a.setAttribute("dur", `${tl.total.toFixed(2)}s`);
    a.setAttribute("repeatCount", "indefinite");
    a.setAttribute("calcMode", "linear");
    a.setAttribute("keyTimes", keep.map((i) => (times[i] / tl.total).toFixed(4)).join(";"));
    a.setAttribute("values", keep.map((i) => +vals[i].toFixed(3)).join(";"));
    target.appendChild(a);
  };

  svg.querySelectorAll<SVGGElement>("g[data-id]").forEach((g) => {
    const id = g.getAttribute("data-id") ?? "";
    const vals = frames.map((f) => f.opacity.get(id) ?? 1);
    if (new Set(vals).size > 1) animate(g, "opacity", vals);
  });

  let px = 0;
  let py = 0;
  const xs: number[] = [];
  const ys: number[] = [];
  for (const f of frames) {
    if (f.packet) {
      px = f.packet.x;
      py = f.packet.y;
    }
    xs.push(px);
    ys.push(py);
  }
  ov.packet.setAttribute("fill", tl.steps[0]?.color ?? "#1971c2");
  animate(ov.packet, "cx", xs);
  animate(ov.packet, "cy", ys);
  animate(ov.packet, "opacity", frames.map((f) => f.packet?.o ?? 0));
  if (tl.steps.length) {
    const cols = tl.steps.map((s) => s.color);
    const a = document.createElementNS(SVG_NS, "animate");
    a.setAttribute("attributeName", "fill");
    a.setAttribute("dur", `${tl.total.toFixed(2)}s`);
    a.setAttribute("repeatCount", "indefinite");
    a.setAttribute("calcMode", "discrete");
    a.setAttribute("keyTimes", [0, ...tl.steps.map((s) => s.start / tl.total)].map((k) => k.toFixed(4)).join(";"));
    a.setAttribute("values", [cols[0], ...cols].join(";"));
    ov.packet.appendChild(a);
  }

  for (let c = -2; c < tl.steps.length; c++) {
    const t = document.createElementNS(SVG_NS, "text");
    t.setAttribute("x", "24");
    t.setAttribute("y", String(height + 40));
    t.setAttribute("font-family", HAND_FONT);
    t.setAttribute("font-size", "24");
    t.setAttribute("fill", "#24334c");
    t.setAttribute("opacity", c === -2 ? "1" : "0");
    t.textContent = captionText(tl, c);
    const vals = frames.map((f) => (f.caption === c ? 1 : 0));
    if (c === -2) {
      vals[0] = 0;
      vals[vals.length - 1] = 0;
    }
    if (new Set(vals).size > 1) animate(t, "opacity", vals);
    ov.band.appendChild(t);
  }
  return new XMLSerializer().serializeToString(svg);
}

// ------------------------------------------------------------------ GIF

export async function renderGif(scene: Scene, plan: Plan, width: number, height: number, onProgress?: (p: number) => void): Promise<Blob> {
  const tl = buildTimeline(scene, plan);
  const scale = Math.min(1, 880 / width, 900 / (height + BAND));
  const W = Math.round(width * scale);
  const H = Math.round((height + BAND) * scale);
  const svg = document.createElementNS(SVG_NS, "svg") as SVGSVGElement;
  svg.setAttribute("width", String(W));
  svg.setAttribute("height", String(H));
  drawScene(svg, scene, width, height);
  const ov = addOverlay(svg, width, height);

  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("Canvas unavailable");

  const gif = GIFEncoder();
  const FPS = 8;
  const frames = Math.ceil(tl.total * FPS);
  let pending: { index: Uint8Array; palette: number[][]; delay: number } | null = null;
  let prevSig = "";
  const flush = () => {
    if (pending) gif.writeFrame(pending.index, W, H, { palette: pending.palette, delay: pending.delay });
    pending = null;
  };

  for (let i = 0; i < frames; i++) {
    const f = frameAt(tl, scene, i / FPS);
    const sig = JSON.stringify([[...f.opacity.values()].map((v) => +v.toFixed(2)), f.packet && [Math.round(f.packet.x), Math.round(f.packet.y)], f.caption]);
    if (pending && sig === prevSig) {
      pending.delay += 1000 / FPS; // identical frame: hold the previous one longer
      continue;
    }
    prevSig = sig;
    flush();
    applyFrame(svg, ov, tl, f);
    const url = URL.createObjectURL(new Blob([new XMLSerializer().serializeToString(svg)], { type: "image/svg+xml;charset=utf-8" }));
    await new Promise<void>((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        ctx.fillStyle = "#fcfaf5";
        ctx.fillRect(0, 0, W, H);
        ctx.drawImage(img, 0, 0, W, H);
        URL.revokeObjectURL(url);
        resolve();
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        reject(new Error("Could not draw a frame"));
      };
      img.src = url;
    });
    const data = ctx.getImageData(0, 0, W, H).data;
    const palette = quantize(data, 48, { format: "rgb444" });
    pending = { index: applyPalette(data, palette, "rgb444"), palette, delay: 1000 / FPS };
    if (i % 4 === 0) {
      onProgress?.(i / frames);
      await new Promise((r) => setTimeout(r, 0));
    }
  }
  flush();
  gif.finish();
  onProgress?.(1);
  return new Blob([new Uint8Array(gif.bytes())], { type: "image/gif" });
}

// ------------------------------------------------------------------ hover / click focus

/** Everything connected to one component lit up, the rest dimmed. Returns element id -> opacity. */
export function focusFor(scene: Scene, plan: Plan, tl: Timeline, compId: string): Map<string, number> {
  const nearby = new Set<string>([compId]);
  const lit = new Set<string>();
  for (const s of plan.steps)
    if (s.from === compId || s.to === compId) {
      nearby.add(s.from);
      nearby.add(s.to);
      lit.add(`arrow-${s.n}`);
      lit.add(`label-${s.n}`);
    }
  const opacity = new Map<string, number>();
  for (const el of scene.elements) {
    const comp = tl.boxOf.get(el.id);
    if (comp !== undefined) opacity.set(el.id, nearby.has(comp) ? 1 : 0.2);
    else if (/^(arrow|label)-\d+$/.test(el.id)) opacity.set(el.id, lit.has(el.id) ? 1 : 0.1);
    else if (el.id.startsWith("boundary")) opacity.set(el.id, 0.6);
  }
  return opacity;
}
