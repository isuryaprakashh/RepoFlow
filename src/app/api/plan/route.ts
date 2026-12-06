import { NextResponse } from "next/server";
import { draftPlan } from "@/lib/ai";
import { focusWords, getDigest, RepoError } from "@/lib/github";
import { fail, rateLimited, readJson, str } from "@/lib/http";
import { getCachedPlan, planKey, putCachedPlan } from "@/lib/plancache";
import { PlanSchema } from "@/lib/types";

export const maxDuration = 300;

export async function POST(req: Request) {
  const limited = rateLimited(req);
  if (limited) return limited;
  try {
    const body = await readJson(req);
    const repoUrl = str(body.repoUrl, 300);
    if (!repoUrl) throw new RepoError("Paste a GitHub repo URL first.");

    // Optional: the user may steer what the diagram explains. Empty = "how the whole system works".
    const question = str(body.question, 300);
    const feedback = str(body.feedback, 1000) || undefined;
    const parsed = body.previousPlan ? PlanSchema.safeParse(body.previousPlan) : null;
    const previous = parsed?.success ? parsed.data : undefined;
    // "Redraw with changes" and "regenerate" must always go to the AI; only a plain first draw may use the cache.
    const useCache = !feedback && body.fresh !== true;

    // Dev-only hook so the fallback chain can be tested with a chosen model order.
    const models =
      process.env.NODE_ENV !== "production" && Array.isArray(body.models)
        ? body.models.filter((m): m is string => typeof m === "string").slice(0, 8)
        : undefined;

    const words = focusWords(question);
    const keyFor = (owner: string, repo: string, sha: string) => planKey(owner, repo, sha, words);

    // The probe runs as soon as GitHub tells us the repo's exact state, before any file is downloaded.
    const digest = await getDigest(repoUrl, str(body.token, 255) || undefined, question, async (ref, sha, isPrivate) =>
      useCache && !isPrivate ? getCachedPlan(keyFor(ref.owner, ref.repo, sha)) : null,
    );

    if (digest.hit) return NextResponse.json({ plan: digest.hit.plan, meta: digest.hit.meta, model: digest.hit.model, attempts: [], cached: true });

    // Digest came from the short in-memory digest cache (no probe ran): check the plan cache here too.
    const { owner, repo, treeSha, isPrivate } = digest.meta;
    if (useCache && !isPrivate && treeSha) {
      const hit = await getCachedPlan(keyFor(owner, repo, treeSha));
      if (hit) return NextResponse.json({ plan: hit.plan, meta: hit.meta, model: hit.model, attempts: [], cached: true });
    }

    if (process.env.NODE_ENV !== "production" && body.digestOnly === true) return NextResponse.json({ meta: digest.meta }); // dev: measure the prompt without spending quota
    const out = await draftPlan(digest.text, question, feedback, previous, models);

    // Store only a real success: the last model passed the quality bar (a "too thin" fallback must not be locked in).
    const good = out.attempts.at(-1)?.ok === true;
    if (!feedback && !isPrivate && treeSha && good) await putCachedPlan(keyFor(owner, repo, treeSha), { plan: out.plan, meta: digest.meta, model: out.model });

    return NextResponse.json({ plan: out.plan, meta: digest.meta, model: out.model, attempts: out.attempts, cached: false });
  } catch (err) {
    return fail(err);
  }
}
