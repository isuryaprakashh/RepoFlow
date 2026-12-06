import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { SAMPLE_PLAN } from "../src/lib/sample";

beforeAll(() => {
  process.env.PLAN_CACHE_DIR = mkdtempSync(path.join(tmpdir(), "rf-plans-"));
});

const meta = { owner: "a", repo: "b" } as never;

describe("plan cache", () => {
  it("key depends on repo state and focus, not on case", async () => {
    const { planKey } = await import("../src/lib/plancache");
    const k = planKey("Acme", "Docs", "sha1", ["chat"]);
    expect(planKey("acme", "docs", "sha1", ["chat"])).toBe(k);
    expect(planKey("acme", "docs", "sha2", ["chat"])).not.toBe(k);
    expect(planKey("acme", "docs", "sha1", [])).not.toBe(k);
  });

  it("hit after put, miss for another key", async () => {
    const { planKey, putCachedPlan, getCachedPlan } = await import("../src/lib/plancache");
    const key = planKey("x", "y", "s", []);
    expect(await getCachedPlan(key)).toBeNull();
    await putCachedPlan(key, { plan: SAMPLE_PLAN, meta, model: "m" });
    const hit = await getCachedPlan(key);
    expect(hit?.plan.title).toBe(SAMPLE_PLAN.title);
    expect(await getCachedPlan(planKey("x", "y", "other", []))).toBeNull();
  });

  it("expires entries older than 30 days", async () => {
    const { planKey, putCachedPlan, getCachedPlan } = await import("../src/lib/plancache");
    const key = planKey("old", "repo", "s", []);
    await putCachedPlan(key, { plan: SAMPLE_PLAN, meta, model: "m" });
    const real = Date.now;
    Date.now = () => real() + 31 * 24 * 3600 * 1000;
    try {
      expect(await getCachedPlan(key)).toBeNull();
    } finally {
      Date.now = real;
    }
  });
});
