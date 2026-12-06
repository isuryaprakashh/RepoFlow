/**
 * Tiny key/value text store used for shared diagrams and the plan cache.
 *  - On Cloudflare: an R2 bucket bound as `BUCKET` (see wrangler.jsonc). Durable and shared by every request.
 *  - Anywhere else: files on local disk under `dir`. Fine for `npm run dev`, a VPS or a Docker volume.
 */
interface R2Like {
  get(key: string): Promise<{ text(): Promise<string> } | null>;
  put(key: string, value: string, options?: { httpMetadata?: { contentType?: string } }): Promise<unknown>;
}

async function bucket(): Promise<R2Like | null> {
  try {
    const { getCloudflareContext } = await import("@opennextjs/cloudflare");
    const env = getCloudflareContext().env as { BUCKET?: R2Like };
    return env.BUCKET ?? null;
  } catch {
    return null; // not running on Cloudflare
  }
}

export async function readText(dir: string, name: string): Promise<string | null> {
  const r2 = await bucket();
  if (r2) return (await (await r2.get(`${dir}/${name}`))?.text()) ?? null;
  try {
    const { readFile } = await import("node:fs/promises");
    const path = await import("node:path");
    return await readFile(path.resolve(dir, name), "utf8");
  } catch {
    return null;
  }
}

export async function writeText(dir: string, name: string, value: string, contentType = "text/plain"): Promise<void> {
  const r2 = await bucket();
  if (r2) {
    await r2.put(`${dir}/${name}`, value, { httpMetadata: { contentType } });
    return;
  }
  const { mkdir, writeFile } = await import("node:fs/promises");
  const path = await import("node:path");
  await mkdir(path.resolve(dir), { recursive: true });
  await writeFile(path.resolve(dir, name), value, "utf8");
}
