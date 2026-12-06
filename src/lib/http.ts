import { NextResponse } from "next/server";
import { AnalysisError } from "./ai";
import { RepoError } from "./github";
import { checkRate, clientKey } from "./ratelimit";

export function fail(err: unknown): NextResponse {
  if (err instanceof RepoError || err instanceof AnalysisError)
    return NextResponse.json({ error: err.message }, { status: err.status });
  // Don't leak internals (or anything that might contain a token) for unexpected errors.
  console.error("Unexpected error:", err instanceof Error ? err.name : "unknown");
  return NextResponse.json({ error: "Something went wrong on the server." }, { status: 500 });
}

/** Returns a 429 response when the caller is over the hourly limit, else null. */
export function rateLimited(req: Request): NextResponse | null {
  const r = checkRate(clientKey(req), performance.timeOrigin + performance.now());
  if (r.ok) return null;
  return NextResponse.json(
    { error: `Too many requests. Try again in ${Math.ceil(r.retryAfterSec / 60)} min.` },
    { status: 429, headers: { "Retry-After": String(r.retryAfterSec) } },
  );
}

export async function readJson(req: Request): Promise<Record<string, unknown>> {
  try {
    const body = await req.json();
    return body && typeof body === "object" ? (body as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

export const str = (v: unknown, max: number): string => (typeof v === "string" ? v.trim().slice(0, max) : "");
