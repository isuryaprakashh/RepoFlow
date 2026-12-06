/**
 * Browser-only: draws an Excalidraw scene as a hand-drawn SVG (roughjs) for the on-page preview,
 * and exports it as .svg / 2x .png. The .excalidraw file itself stays the source of truth.
 */
import rough from "roughjs";
import type { ExEl, Scene } from "./layout";

const SVG_NS = "http://www.w3.org/2000/svg";
export const HAND_FONT = `"Excalifont","Virgil","Segoe Print","Bradley Hand","Chalkboard SE","Comic Sans MS",cursive`;

type Pt = [number, number];

function roundedRectPath(x: number, y: number, w: number, h: number, r: number): string {
  return [
    `M ${x + r} ${y}`,
    `H ${x + w - r}`,
    `Q ${x + w} ${y} ${x + w} ${y + r}`,
    `V ${y + h - r}`,
    `Q ${x + w} ${y + h} ${x + w - r} ${y + h}`,
    `H ${x + r}`,
    `Q ${x} ${y + h} ${x} ${y + h - r}`,
    `V ${y + r}`,
    `Q ${x} ${y} ${x + r} ${y}`,
    "Z",
  ].join(" ");
}

/** Polyline with rounded corners (Excalidraw's "round" arrows). */
function roundedPolyline(pts: Pt[], radius: number): string {
  if (pts.length === 2) return `M ${pts[0][0]} ${pts[0][1]} L ${pts[1][0]} ${pts[1][1]}`;
  let d = `M ${pts[0][0]} ${pts[0][1]}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const [px, py] = pts[i - 1];
    const [cx, cy] = pts[i];
    const [nx, ny] = pts[i + 1];
    const l1 = Math.hypot(cx - px, cy - py);
    const l2 = Math.hypot(nx - cx, ny - cy);
    const r = Math.min(radius, l1 / 2, l2 / 2);
    const ax = cx + ((px - cx) / l1) * r;
    const ay = cy + ((py - cy) / l1) * r;
    const bx = cx + ((nx - cx) / l2) * r;
    const by = cy + ((ny - cy) / l2) * r;
    d += ` L ${ax} ${ay} Q ${cx} ${cy} ${bx} ${by}`;
  }
  const last = pts[pts.length - 1];
  return `${d} L ${last[0]} ${last[1]}`;
}

export function drawScene(svg: SVGSVGElement, scene: Scene, width: number, height: number): void {
  while (svg.firstChild) svg.removeChild(svg.firstChild);
  svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
  svg.setAttribute("xmlns", SVG_NS);
  const bg = document.createElementNS(SVG_NS, "rect");
  bg.setAttribute("width", String(width));
  bg.setAttribute("height", String(height));
  bg.setAttribute("fill", scene.appState.viewBackgroundColor);
  svg.appendChild(bg);

  const rc = rough.svg(svg);
  for (const el of scene.elements) {
    // one group per scene element, tagged with its id, so the flow player can fade/highlight parts
    const g = document.createElementNS(SVG_NS, "g");
    g.setAttribute("data-id", el.id);
    if (el.type === "rectangle") g.appendChild(drawRect(rc, el));
    else if (el.type === "arrow") drawArrow(rc, g, el);
    else if (el.type === "text") g.appendChild(drawText(el));
    svg.appendChild(g);
  }
}

function drawRect(rc: ReturnType<typeof rough.svg>, el: ExEl): SVGElement {
  const r = Math.min(32, 0.25 * Math.min(el.width, el.height));
  const filled = el.backgroundColor !== "transparent";
  return rc.path(roundedRectPath(el.x, el.y, el.width, el.height, r), {
    stroke: String(el.strokeColor),
    strokeWidth: Number(el.strokeWidth),
    roughness: Number(el.roughness),
    seed: Number(el.seed),
    fill: filled ? String(el.backgroundColor) : undefined,
    fillStyle: filled ? String(el.fillStyle) : undefined,
    hachureGap: 8,
    fillWeight: 1.2,
    strokeLineDash: el.strokeStyle === "dashed" ? [9, 10] : undefined,
  });
}

function drawArrow(rc: ReturnType<typeof rough.svg>, svg: SVGElement, el: ExEl): void {
  const rel = el.points as Pt[];
  const pts = rel.map(([x, y]): Pt => [el.x + x, el.y + y]);
  const opts = {
    stroke: String(el.strokeColor),
    strokeWidth: Number(el.strokeWidth),
    roughness: Number(el.roughness),
    seed: Number(el.seed),
  };
  svg.appendChild(rc.path(roundedPolyline(pts, 22), { ...opts, strokeLineDash: el.strokeStyle === "dashed" ? [9, 10] : undefined }));

  const head = (tip: Pt, from: Pt) => {
    const ang = Math.atan2(tip[1] - from[1], tip[0] - from[0]);
    const len = 15;
    for (const s of [-1, 1]) {
      const a = ang + Math.PI + s * 0.45;
      svg.appendChild(rc.line(tip[0], tip[1], tip[0] + Math.cos(a) * len, tip[1] + Math.sin(a) * len, { ...opts, roughness: 0.6 }));
    }
  };
  if (el.endArrowhead) head(pts[pts.length - 1], pts[pts.length - 2]);
  if (el.startArrowhead) head(pts[0], pts[1]);
}

function drawText(el: ExEl): SVGElement {
  const size = Number(el.fontSize);
  const t = document.createElementNS(SVG_NS, "text");
  t.setAttribute("font-family", HAND_FONT);
  t.setAttribute("font-size", String(size));
  t.setAttribute("fill", String(el.strokeColor));
  String(el.text)
    .split("\n")
    .forEach((line, i) => {
      const span = document.createElementNS(SVG_NS, "tspan");
      span.setAttribute("x", String(el.x));
      span.setAttribute("y", String(el.y + size * 0.95 + i * size * Number(el.lineHeight)));
      span.textContent = line;
      t.appendChild(span);
    });
  return t;
}

export function sceneToSvgString(scene: Scene, width: number, height: number): string {
  const svg = document.createElementNS(SVG_NS, "svg") as SVGSVGElement;
  svg.setAttribute("width", String(width));
  svg.setAttribute("height", String(height));
  drawScene(svg, scene, width, height);
  return new XMLSerializer().serializeToString(svg);
}

/** Render the SVG to a PNG at the given scale (2 = 2x, like Excalidraw's export). */
export function svgToPngBlob(svgString: string, width: number, height: number, scale = 2): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const url = URL.createObjectURL(new Blob([svgString], { type: "image/svg+xml;charset=utf-8" }));
    img.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = width * scale;
      canvas.height = height * scale;
      const ctx = canvas.getContext("2d");
      if (!ctx) return reject(new Error("Canvas unavailable"));
      ctx.scale(scale, scale);
      ctx.drawImage(img, 0, 0, width, height);
      URL.revokeObjectURL(url);
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("PNG export failed"))), "image/png");
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("Couldn't rasterise the diagram"));
    };
    img.src = url;
  });
}

export function download(name: string, data: Blob | string, type = "application/json") {
  const blob = typeof data === "string" ? new Blob([data], { type }) : data;
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
