/**
 * Tiny in-memory sliding-window limiter, keyed by client IP.
 * Per server instance only: good enough to stop casual abuse of a paid API,
 * not a substitute for a shared limiter (Redis, your host's edge limits) in production.
 */
const hits = new Map<string, number[]>();
const WINDOW_MS = 60 * 60 * 1000;

export function limitPerHour(): number {
  const n = Number(process.env.RATE_LIMIT_PER_HOUR);
  return Number.isFinite(n) && n > 0 ? n : 20;
}

export function clientKey(req: Request): string {
  const fwd = req.headers.get("x-forwarded-for");
  return (fwd?.split(",")[0] ?? req.headers.get("x-real-ip") ?? "local").trim();
}

export function checkRate(key: string, now: number): { ok: boolean; retryAfterSec: number } {
  const limit = limitPerHour();
  const recent = (hits.get(key) ?? []).filter((t) => now - t < WINDOW_MS);
  if (recent.length >= limit) {
    hits.set(key, recent);
    return { ok: false, retryAfterSec: Math.ceil((WINDOW_MS - (now - recent[0])) / 1000) };
  }
  recent.push(now);
  hits.set(key, recent);
  if (hits.size > 5000) for (const [k, v] of hits) if (v.every((t) => now - t >= WINDOW_MS)) hits.delete(k);
  return { ok: true, retryAfterSec: 0 };
}
