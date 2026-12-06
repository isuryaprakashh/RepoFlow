/**
 * Finished-plan cache. A plan is a pure function of: the repo's exact state (git tree id), the optional
 * focus words, and our own prompt/file-picking logic (PLAN_CACHE_VERSION). So the same repo at the same
 * commit never needs the AI twice. Only PUBLIC repos are stored, and never a "redraw with changes" answer.
 *
 * Storage: memory in front, local disk behind (PLAN_CACHE_DIR, default ./.data/plans). Disk survives restarts
 * on a VPS / Docker volume but NOT on serverless hosts; swap `readDisk` / `writeDisk` for Redis or a blob
 * store there (the key and value are already plain strings / JSON).
 */
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import type { Plan, RepoMeta } from "./types";

/** Bump whenever the AI prompt, the schema, the chain's quality bar or the file-picking logic changes. */
const PLAN_CACHE_VERSION = "1";
const MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;

export interface CachedPlan {
  plan: Plan;
  meta: RepoMeta;
  model: string;
  savedAt: number;
}

const memory = new Map<string, CachedPlan>();
const dir = () => path.resolve(process.env.PLAN_CACHE_DIR || ".data/plans");

export function planKey(owner: string, repo: string, treeSha: string, focusWords: string[]): string {
  const raw = [PLAN_CACHE_VERSION, owner.toLowerCase(), repo.toLowerCase(), treeSha, focusWords.join(",")].join("|");
  return createHash("sha256").update(raw).digest("hex").slice(0, 32);
}

export async function getCachedPlan(key: string): Promise<CachedPlan | null> {
  const fresh = (c: CachedPlan | null) => (c && Date.now() - c.savedAt < MAX_AGE_MS ? c : null);
  const m = fresh(memory.get(key) ?? null);
  if (m) return m;
  try {
    const c = fresh(JSON.parse(await readFile(path.join(dir(), `${key}.json`), "utf8")) as CachedPlan);
    if (c) memory.set(key, c);
    return c;
  } catch {
    return null;
  }
}

export async function putCachedPlan(key: string, value: Omit<CachedPlan, "savedAt">): Promise<void> {
  const full: CachedPlan = { ...value, savedAt: Date.now() };
  memory.set(key, full);
  if (memory.size > 200) memory.delete(memory.keys().next().value as string);
  try {
    await mkdir(dir(), { recursive: true });
    await writeFile(path.join(dir(), `${key}.json`), JSON.stringify(full), "utf8");
  } catch {
    /* read-only filesystem (serverless): the in-memory copy still helps this instance */
  }
}
