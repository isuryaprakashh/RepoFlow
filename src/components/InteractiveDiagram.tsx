"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { LayoutResult } from "@/lib/layout";
import { drawScene } from "@/lib/render";

/** Dim everything except one component, the arrows touching it and the boxes on their other ends. */
function focusOpacities(result: LayoutResult, compId: string): Map<string, number> {
  const { scene, plan } = result;
  const own = new Map<string, string>(); // element id -> component id
  for (const c of plan.components) for (const suffix of ["", "-name", "-desc"]) own.set(`box-${c.id}${suffix}`, c.id);
  const near = new Set<string>([compId]);
  const lit = new Set<string>();
  for (const s of plan.steps)
    if (s.from === compId || s.to === compId) {
      near.add(s.from);
      near.add(s.to);
      lit.add(`arrow-${s.n}`);
      lit.add(`label-${s.n}`);
    }
  const out = new Map<string, number>();
  for (const el of scene.elements) {
    const comp = own.get(el.id);
    if (comp !== undefined) out.set(el.id, near.has(comp) ? 1 : 0.2);
    else if (/^(arrow|label)-\d+$/.test(el.id)) out.set(el.id, lit.has(el.id) ? 1 : 0.1);
    else if (el.id.startsWith("boundary")) out.set(el.id, 0.6);
  }
  return out;
}

/**
 * The diagram. Hover a box to light it up together with everything it connects to;
 * click to keep it lit; click it again (or the empty canvas) to clear.
 */
export function InteractiveDiagram({ result }: { result: LayoutResult }) {
  const { scene, plan, width, height } = result;
  const svgRef = useRef<SVGSVGElement>(null);
  const [hover, setHover] = useState<string | null>(null);
  const [pinned, setPinned] = useState<string | null>(null);
  const [interactive, setInteractive] = useState(false); // off by default: a plain diagram until the user opts in

  useEffect(() => {
    if (svgRef.current) drawScene(svgRef.current, scene, width, height);
  }, [scene, width, height]);

  const focusId = interactive ? (pinned ?? hover) : null;
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const map = focusId ? focusOpacities(result, focusId) : null;
    svg.querySelectorAll<SVGGElement>("g[data-id]").forEach((g) => {
      const o = map?.get(g.getAttribute("data-id") ?? "");
      if (o === undefined) g.removeAttribute("opacity");
      else g.setAttribute("opacity", String(o));
    });
  }, [focusId, result]);

  // Which box is under the pointer? Hit-test by geometry so the whole box counts, not just its ink.
  const boxAt = (e: React.PointerEvent | React.MouseEvent): string | null => {
    const svg = svgRef.current;
    const m = svg?.getScreenCTM();
    if (!svg || !m) return null;
    const p = new DOMPoint(e.clientX, e.clientY).matrixTransform(m.inverse());
    for (const c of plan.components) {
      const el = scene.elements.find((x) => x.id === `box-${c.id}`);
      if (el && p.x >= el.x && p.x <= el.x + el.width && p.y >= el.y && p.y <= el.y + el.height) return c.id;
    }
    return null;
  };

  const connections = useMemo(() => {
    if (!focusId) return [];
    const name = new Map(plan.components.map((c) => [c.id, c.name]));
    return [...plan.steps]
      .sort((a, b) => a.n - b.n)
      .filter((s) => s.from === focusId || s.to === focusId)
      .map((s) => ({ n: s.n, label: s.label, out: s.from === focusId, other: name.get(s.from === focusId ? s.to : s.from) ?? "" }));
  }, [focusId, plan]);

  return (
    <div>
      <div className="mb-2 flex justify-end">
      <button
        type="button"
        role="switch"
        aria-checked={interactive}
        onClick={() => {
          setInteractive((v) => !v);
          setHover(null);
          setPinned(null);
        }}
        title={interactive ? "Hover a box to light up what it connects to, click to keep it lit" : "Turn on to explore how the boxes connect"}
        className="flex items-center gap-2 rounded-full border border-accent/35 bg-white py-1.5 pl-3 pr-2 text-sm text-ink shadow-sm hover:bg-accent/10"
      >
        <b className="font-medium">Interactive</b>
        <span className={`relative h-5 w-9 rounded-full border transition-colors ${interactive ? "border-ink bg-ink" : "border-line bg-paper"}`}>
          <span className={`absolute top-0.5 h-3.5 w-3.5 rounded-full transition-all ${interactive ? "left-4.5 bg-white" : "left-0.5 bg-muted"}`} />
        </span>
      </button>
      </div>
      <div className="overflow-x-auto rounded-3xl border border-line bg-paper shadow-sm">
        <svg
          ref={svgRef}
          role="img"
          aria-label={`Data-flow diagram: ${plan.title}`}
          className={`block h-auto w-full min-w-[720px] sm:min-w-0 ${interactive && hover ? "cursor-pointer" : ""}`}
          style={{ aspectRatio: `${width} / ${height}` }}
          onPointerMove={(e) => interactive && setHover(boxAt(e))}
          onPointerLeave={() => setHover(null)}
          onClick={(e) => {
            if (!interactive) return;
            const id = boxAt(e);
            setPinned((cur) => (id && id !== cur ? id : null));
          }}
        />
      </div>
      {interactive && (
        <div className="mt-3 rounded-2xl border border-line bg-white/50 p-3 text-sm" aria-live="polite">
          {focusId ? (
            <>
              <p className="font-medium">
                {plan.components.find((c) => c.id === focusId)?.name}
                <span className="font-normal text-muted"> connects to:</span>
                {pinned && (
                  <button type="button" onClick={() => setPinned(null)} className="ml-3 text-xs font-normal text-muted underline">
                    clear
                  </button>
                )}
              </p>
              {connections.length ? (
                <ul className="mt-1 space-y-0.5">
                  {connections.map((c) => (
                    <li key={c.n}>
                      <span aria-hidden>{c.out ? "→" : "←"}</span> <b>{c.other}</b> <span className="text-muted">· step {c.n}: {c.label}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-1 text-muted">Nothing in the flow touches this box.</p>
              )}
            </>
          ) : (
            <p className="text-muted">Point at a box.</p>
          )}
        </div>
      )}
    </div>
  );
}
