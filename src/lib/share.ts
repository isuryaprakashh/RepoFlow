/**
 * Hosted diagram links. The browser sends the finished animated SVG; we store it under a
 * content hash and serve it back at /d/<id>.svg so it can sit in a README as an image.
 *
 * Storage is the local disk (SHARE_DIR, default ./.data/diagrams). That is durable on a VPS / Docker
 * volume but NOT on serverless hosts (Vercel, Netlify): swap `put` / `get` for Blob/S3 there.
 */
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

export const MAX_SVG_BYTES = 800_000;
const dir = () => path.resolve(process.env.SHARE_DIR || ".data/diagrams");

/** SVG served from our own origin must not be able to run script. Reject anything suspicious. */
export function checkSvg(svg: string): string | null {
  if (!svg.trimStart().startsWith("<svg")) return "That is not an SVG.";
  if (Buffer.byteLength(svg) > MAX_SVG_BYTES) return "The diagram is too large to share.";
  if (/<\s*(script|foreignObject|iframe|object|embed|link|style|image|use)\b/i.test(svg)) return "The SVG contains elements that are not allowed.";
  if (/\son[a-z]+\s*=|javascript:|data:|<!ENTITY|<!DOCTYPE|href\s*=/i.test(svg)) return "The SVG contains attributes that are not allowed.";
  return null;
}

export async function put(svg: string): Promise<string> {
  const id = createHash("sha256").update(svg).digest("hex").slice(0, 20);
  await mkdir(dir(), { recursive: true });
  await writeFile(path.join(dir(), `${id}.svg`), svg, "utf8");
  return id;
}

export async function get(id: string): Promise<string | null> {
  if (!/^[a-f0-9]{20}$/.test(id)) return null;
  try {
    return await readFile(path.join(dir(), `${id}.svg`), "utf8");
  } catch {
    return null;
  }
}
