/**
 * Hosted diagram links. The browser sends the finished animated SVG; we store it under a
 * content hash and serve it back at /d/<id>.svg so it can sit in a README as an image.
 *
 * Storage: the R2 bucket on Cloudflare, otherwise the local disk (SHARE_DIR, default ./.data/diagrams); see store.ts.
 */
import { createHash } from "node:crypto";
import { readText, writeText } from "./store";

export const MAX_SVG_BYTES = 800_000;
const dir = () => process.env.SHARE_DIR || ".data/diagrams";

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
  await writeText(dir(), `${id}.svg`, svg, "image/svg+xml");
  return id;
}

export async function get(id: string): Promise<string | null> {
  if (!/^[a-f0-9]{20}$/.test(id)) return null;
  return readText(dir(), `${id}.svg`);
}
