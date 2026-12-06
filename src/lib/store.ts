/**
 * Tiny key/value text store used for shared diagrams and the plan cache.
 *  - On Cloudflare: a Workers KV namespace bound as `KV` (see wrangler.jsonc). Durable and shared by every request.
 *  - Anywhere else: files on local disk under `dir`. Fine for `npm run dev`, a VPS or a Docker volume.
 */
interface KvLike {
  get(key: string): Promise<string | null>;
  put(key: string, value: string): Promise<unknown>;
}

async function kv(): Promise<KvLike | null> {
  try {
    const { getCloudflareContext } = await import("@opennextjs/cloudflare");
    const env = getCloudflareContext().env as { KV?: KvLike };
    return env.KV ?? null;
  } catch {
    return null; // not running on Cloudflare
  }
}

export async function readText(dir: string, name: string): Promise<string | null> {
  const store = await kv();
  if (store) return store.get(`${dir}/${name}`);
  try {
    const { readFile } = await import("node:fs/promises");
    const path = await import("node:path");
    return await readFile(path.resolve(dir, name), "utf8");
  } catch {
    return null;
  }
}

export async function writeText(dir: string, name: string, value: string): Promise<void> {
  const store = await kv();
  if (store) {
    await store.put(`${dir}/${name}`, value);
    return;
  }
  const { mkdir, writeFile } = await import("node:fs/promises");
  const path = await import("node:path");
  await mkdir(path.resolve(dir), { recursive: true });
  await writeFile(path.resolve(dir, name), value, "utf8");
}
