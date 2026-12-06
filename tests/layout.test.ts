import { describe, expect, it } from "vitest";
import { layoutPlan, normalizePlan } from "../src/lib/layout";
import { PlanSchema } from "../src/lib/types";
import { SAMPLE_PLAN } from "../src/lib/sample";

describe("sample plan", () => {
  it("matches the schema", () => expect(PlanSchema.safeParse(SAMPLE_PLAN).success).toBe(true));
});

describe("layoutPlan", () => {
  const r = layoutPlan(SAMPLE_PLAN);
  type El = { type: string; x: number; y: number; width: number; height: number; points?: [number, number][] };
  const els = r.scene.elements as El[];
  // Arrows are positioned by their points (which can run up or left of the origin), not by x + width.
  const right = (e: El) => (e.points ? e.x + Math.max(...e.points.map((p) => p[0])) : e.x + e.width);
  const bottom = (e: El) => (e.points ? e.y + Math.max(...e.points.map((p) => p[1])) : e.y + e.height);

  it("passes its own automatic checks", () => {
    const failed = r.checks.filter((c) => !c.ok).map((c) => `${c.name}: ${c.detail ?? ""}`);
    expect(failed).toEqual([]);
  });

  it("is deterministic", () => {
    expect(JSON.stringify(layoutPlan(SAMPLE_PLAN).scene)).toBe(JSON.stringify(r.scene));
  });

  it("draws every component and keeps everything inside the canvas (no blank band)", () => {
    expect(els.filter((e) => e.type === "rectangle").length).toBeGreaterThanOrEqual(SAMPLE_PLAN.components.length);
    const maxX = Math.max(...els.map(right));
    const maxY = Math.max(...els.map(bottom));
    expect(maxX).toBeLessThanOrEqual(r.width);
    expect(maxY).toBeLessThanOrEqual(r.height);
    expect(r.width - maxX).toBeLessThan(120);
    expect(r.height - maxY).toBeLessThan(120);
  });

  it("drops steps that point at unknown components instead of crashing", () => {
    const bad = { ...SAMPLE_PLAN, steps: [...SAMPLE_PLAN.steps, { ...SAMPLE_PLAN.steps[0], from: "ghost", to: "nowhere" }] };
    const { plan, warnings } = normalizePlan(bad);
    expect(plan.steps.length).toBe(SAMPLE_PLAN.steps.length);
    expect(warnings.length).toBeGreaterThan(0);
  });
});
