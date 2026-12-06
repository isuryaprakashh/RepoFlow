import { beforeEach, describe, expect, it, vi } from "vitest";
import { SAMPLE_PLAN } from "../src/lib/sample";

// Fake Gemini: each test queues one reply (or error) per model call, in order.
const calls: string[] = [];
let lastReq: { contents: string; config: Record<string, unknown> } | null = null;
let script: Array<(() => unknown) | { error: Error & { status?: number } }> = [];
vi.mock("@google/genai", () => ({
  GoogleGenAI: class {
    models = {
      generateContent: async (req: { model: string; contents: string; config: Record<string, unknown> }) => {
        const model = req.model;
        lastReq = req;
        calls.push(model);
        const next = script.shift();
        if (!next) throw new Error("test script ran out");
        if ("error" in next) throw next.error;
        return next();
      },
    };
  },
}));

const reply = (plan: unknown) => () => ({ text: JSON.stringify(plan), usageMetadata: { promptTokenCount: 100, candidatesTokenCount: 10 } });
const fail = (message: string, status?: number) => ({ error: Object.assign(new Error(message), { status }) });
const thin = { ...SAMPLE_PLAN, components: SAMPLE_PLAN.components.slice(0, 3), steps: SAMPLE_PLAN.steps.slice(0, 2) };
const MODELS = ["m1", "m2", "m3"];

async function run(models = MODELS) {
  const { draftPlan } = await import("../src/lib/ai");
  return draftPlan("digest", "", undefined, undefined, models);
}

beforeEach(() => {
  process.env.GEMINI_API_KEY = "test";
  calls.length = 0;
  script = [];
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("fallback chain", () => {
  it("uses the first model when it works", async () => {
    script = [reply(SAMPLE_PLAN)];
    const out = await run();
    expect(calls).toEqual(["m1"]);
    expect(out.model).toBe("m1");
    expect(out.attempts).toHaveLength(1);
    expect(out.attempts[0]).toMatchObject({ ok: true, tokens: { input: 100, output: 10 } });
  });

  it("falls through on a 429 and succeeds on the next", async () => {
    script = [fail("RESOURCE_EXHAUSTED quota", 429), reply(SAMPLE_PLAN)];
    const out = await run();
    expect(calls).toEqual(["m1", "m2"]);
    expect(out.model).toBe("m2");
    expect(out.attempts.map((a) => a.ok)).toEqual([false, true]);
  });

  it("falls through on 503 and on an unparseable answer", async () => {
    script = [fail("overloaded", 503), () => ({ text: "not json at all" }), reply(SAMPLE_PLAN)];
    const out = await run();
    expect(calls).toEqual(["m1", "m2", "m3"]);
    expect(out.model).toBe("m3");
  });

  it("skips a too-thin plan and uses the next model", async () => {
    script = [reply(thin), reply(SAMPLE_PLAN)];
    const out = await run();
    expect(out.model).toBe("m2");
    expect(out.attempts[0].reason).toMatch(/too thin/);
  });

  it("returns the thin plan only when every model is thin (last attempt not ok)", async () => {
    script = [reply(thin), reply(thin), reply(thin)];
    const out = await run();
    expect(out.model).toBe("m1");
    expect(out.attempts.every((a) => !a.ok)).toBe(true);
  });

  it("says 'quota' (429) when every model is over quota", async () => {
    script = [fail("429 quota", 429), fail("429 quota", 429), fail("429 quota", 429)];
    await expect(run()).rejects.toMatchObject({ status: 429, message: expect.stringMatching(/quota/i) });
  });

  it("says 'busy' (503) when models fail for other reasons", async () => {
    script = [fail("overloaded", 503), fail("overloaded", 503), fail("overloaded", 503)];
    await expect(run()).rejects.toMatchObject({ status: 503, message: expect.stringMatching(/busy/i) });
  });

  it("stops at once on a bad API key instead of trying other models", async () => {
    script = [fail("API key not valid", 403)];
    await expect(run()).rejects.toMatchObject({ status: 500, message: expect.stringMatching(/GEMINI_API_KEY/) });
    expect(calls).toEqual(["m1"]);
  });

  it("stops on an unexpected error (not a fallback case)", async () => {
    script = [fail("something strange happened", 400)];
    await expect(run()).rejects.toMatchObject({ status: 502 });
    expect(calls).toEqual(["m1"]);
  });

  it("never leaks the API key in an error reason", async () => {
    script = [fail("503 https://x?key=SECRET123 failed", 503), reply(SAMPLE_PLAN)];
    const out = await run();
    expect(JSON.stringify(out.attempts)).not.toContain("SECRET123");
  });

  it("gives the Gemma path a trimmed digest and no response schema", async () => {
    script = [reply(SAMPLE_PLAN)];
    const { draftPlan } = await import("../src/lib/ai");
    const out = await draftPlan("x".repeat(100_000), "", undefined, undefined, ["gemma-test"]);
    expect(out.model).toBe("gemma-test");
    expect(lastReq!.contents.length).toBeLessThan(30_000);
    expect(lastReq!.config.responseJsonSchema).toBeUndefined();
    expect(String(lastReq!.config.systemInstruction)).toMatch(/JSON Schema/);
  });
});
