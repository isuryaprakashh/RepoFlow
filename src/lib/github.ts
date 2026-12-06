import type { CachedPlan } from "./plancache";
import type { RepoMeta } from "./types";

export class RepoError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}

export interface RepoRef {
  owner: string;
  repo: string;
  /** Possible refs parsed from a /tree/<ref> URL, most specific first. */
  refs: string[];
}

const NAME = /^[A-Za-z0-9_.-]+$/;

export function parseRepoUrl(input: string): RepoRef {
  const s = input.trim().replace(/\s+/g, "");
  let owner: string | undefined;
  let repo: string | undefined;
  let rest: string | undefined;

  const url = s.match(/^(?:https?:\/\/)?(?:www\.)?github\.com\/([^/?#]+)\/([^/?#]+)(?:\/(?:tree|blob)\/([^?#]+))?/i);
  if (url) {
    [, owner, repo, rest] = url;
  } else {
    const short = s.match(/^([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)$/);
    if (short) [, owner, repo] = short;
  }
  if (!owner || !repo) throw new RepoError("That doesn't look like a GitHub repo. Try https://github.com/owner/repo");
  repo = repo.replace(/\.git$/i, "");
  if (!NAME.test(owner) || !NAME.test(repo)) throw new RepoError("That doesn't look like a valid GitHub owner/repo name.");

  const refs: string[] = [];
  if (rest) {
    const parts = rest.replace(/\/$/, "").split("/").map(decodeURIComponent);
    for (let i = Math.min(parts.length, 4); i >= 1; i--) refs.push(parts.slice(0, i).join("/"));
  }
  return { owner, repo, refs };
}

const UA = "repoflow-data-flow-diagrams";

async function gh(path: string, token?: string): Promise<Response> {
  return fetch(`https://api.github.com${path}`, {
    headers: {
      Accept: "application/vnd.github+json",
      "User-Agent": UA,
      "X-GitHub-Api-Version": "2022-11-28",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    signal: AbortSignal.timeout(20000),
  });
}

function explain(res: Response, hadToken: boolean): RepoError {
  if (res.status === 404)
    return new RepoError(
      hadToken
        ? "Repository not found, or the token can't read it."
        : "Repository not found. If it's private, paste a GitHub token with read access.",
      404,
    );
  if (res.status === 401) return new RepoError("GitHub rejected the token.", 401);
  if (res.status === 403 || res.status === 429)
    return new RepoError(
      hadToken
        ? "GitHub refused the request (rate limit or missing permission)."
        : "GitHub's anonymous rate limit was hit. Paste a GitHub token or try again later.",
      429,
    );
  return new RepoError(`GitHub returned ${res.status}.`, 502);
}

interface TreeEntry {
  path: string;
  type: string;
  size?: number;
}

// ---------------------------------------------------------------- file picking

const IGNORE_DIR =
  /(^|\/)(node_modules|vendor|dist|build|\.next|\.nuxt|out|target|\.git|__pycache__|\.venv|venv|env|coverage|\.idea|\.vscode|Pods|\.gradle|bin|obj|\.terraform|\.turbo|\.cache|storybook-static|public\/assets)(\/|$)/;
const IGNORE_FILE =
  /(package-lock\.json|yarn\.lock|pnpm-lock\.yaml|poetry\.lock|Cargo\.lock|go\.sum|composer\.lock|Gemfile\.lock|bun\.lockb?|\.min\.(js|css)|\.map|\.snap|\.d\.ts)$/i;
const BINARY = /\.(png|jpe?g|gif|svg|ico|webp|avif|pdf|zip|gz|tgz|woff2?|ttf|otf|eot|mp4|mp3|mov|wav|jar|class|exe|dll|so|dylib|bin|lock|parquet|onnx|pt|ckpt|csv|tsv|ipynb)$/i;
const CODE = /\.(ts|tsx|js|jsx|mjs|cjs|py|go|rs|java|kt|rb|php|cs|scala|swift|ex|exs|sql|prisma|graphql|gql|proto|tf|yaml|yml|toml|json|md|mdx|sh|conf|ini|env|example|sample|template)$/i;

interface Candidate {
  path: string;
  size: number;
  score: number;
  cap: number;
}

function scoreFile(path: string, size: number): Candidate | null {
  if (IGNORE_DIR.test(path) || IGNORE_FILE.test(path) || BINARY.test(path)) return null;
  const base = path.split("/").pop() ?? path;
  const depth = path.split("/").length - 1;
  const lower = path.toLowerCase();
  const isTest = /(^|\/)(tests?|__tests__|spec|specs|e2e|cypress|fixtures|mocks?|__mocks__)(\/|$)|\.(test|spec)\./.test(lower);
  const isExample = /(^|\/)(examples?|samples?|demo|demos)(\/|$)/.test(lower);
  const envFile = /^\.?env(\.|$)/i.test(base) && /(example|sample|template|dist)/i.test(base);

  let score = 0;
  let cap = 6000;

  if (/^readme(\.\w+)?$/i.test(base)) {
    score = depth === 0 ? 100 : depth <= 2 ? 45 : 0;
    cap = depth === 0 ? 12000 : 3000;
  } else if (envFile || /^env\.(example|sample)$/i.test(base)) {
    score = 92;
    cap = 3000;
  } else if (/^docker-compose.*\.ya?ml$/i.test(base) || /^compose\.ya?ml$/i.test(base)) {
    score = 96;
    cap = 8000;
  } else if (/^dockerfile/i.test(base)) {
    score = 80 - depth * 3;
    cap = 2500;
  } else if (/\.tf$/.test(base)) {
    score = 72 - depth * 2;
    cap = 7000;
  } else if (/^(serverless\.ya?ml|template\.ya?ml|cdk\.json|fly\.toml|vercel\.json|netlify\.toml|render\.ya?ml|procfile|app\.yaml|railway\.json|wrangler\.toml|amplify\.yml|firebase\.json|skaffold\.ya?ml)$/i.test(base)) {
    score = 76;
    cap = 5000;
  } else if (/(^|\/)(k8s|kubernetes|helm|charts|manifests|deploy|deployment|infra|infrastructure)(\/|$)/i.test(path) && /\.ya?ml$/.test(base)) {
    score = 62 - depth * 2;
    cap = 4000;
  } else if (/(^|\/)\.github\/workflows\/.*\.ya?ml$/.test(path)) {
    score = 50;
    cap = 3500;
  } else if (/^(package\.json|pyproject\.toml|go\.mod|Cargo\.toml|pom\.xml|build\.gradle(\.kts)?|Gemfile|composer\.json|requirements(\.txt|-.*\.txt)?|Pipfile|mix\.exs|deno\.json)$/i.test(base)) {
    score = depth <= 2 ? 90 - depth * 4 : 30;
    cap = 3500;
  } else if (/\.prisma$/.test(base) || /(^|\/)(schema|models?|entities|entity)\.(ts|py|rb|go|sql|java|kt|rs)$/i.test(path) || /(^|\/)(db|database|drizzle)\/.*schema/i.test(path)) {
    score = 84 - depth * 2;
    cap = 8000;
  } else if (/\.sql$/.test(base)) {
    score = /(schema|init|setup)/i.test(base) ? 66 : /migrat/i.test(path) ? 12 : 40;
    cap = 5000;
  } else if (/(^|\/)app\/.*route\.(ts|js)$/.test(path) || /(^|\/)pages\/api\//.test(path)) {
    score = 72 - depth;
  } else if (/(^|\/)(routes?|api|controllers?|handlers?|endpoints?|resolvers?|graphql|trpc|views|urls)(\/|\.)/i.test(path)) {
    score = 66 - depth * 2;
  } else if (/(worker|jobs?|cron|queues?|tasks?|celery|scheduler|consumers?|processors?|subscribers?|listeners?|webhooks?)/i.test(path)) {
    score = 62 - depth * 2;
  } else if (/(^|\/)(main|app|server|index|__main__|wsgi|asgi|handler|lambda_function|entrypoint)\.(ts|tsx|js|mjs|py|go|rs|java|kt|rb|php|cs)$/i.test(path)) {
    score = 64 - depth * 4;
  } else if (/(^|\/)(services?|clients?|integrations?|providers?|adapters?|repositories|repos|stores?|lib|utils?)\//i.test(path) && CODE.test(base)) {
    score = 46 - depth * 2;
  } else if (/^docs?\//i.test(path) && /\.(md|mdx)$/i.test(base)) {
    score = 58 - depth * 4;
    if (/(architect|design|overview|flow|infra|deploy|system)/i.test(base)) score += 22;
    cap = 7000;
  } else if (/\.(md|mdx)$/i.test(base)) {
    score = 18;
    cap = 3000;
  } else if (CODE.test(base)) {
    score = 14 - depth;
  } else {
    return null;
  }

  if (isTest) score = Math.min(score, 6);
  if (isExample) score = Math.min(score, 10);
  if (size > 150_000) return null;
  if (score <= 0) return null;
  return { path, size, score, cap };
}

function compactTree(files: TreeEntry[], limit: number): { lines: string[]; shown: number } {
  const usable = files
    .filter((f) => f.type === "blob" && !IGNORE_DIR.test(f.path) && !IGNORE_FILE.test(f.path) && !BINARY.test(f.path))
    .map((f) => f.path)
    .sort((a, b) => a.split("/").length - b.split("/").length || a.localeCompare(b));
  const shownPaths = usable.slice(0, limit).sort();
  const lines = shownPaths.slice();
  if (usable.length > limit) lines.push(`... (+${usable.length - limit} more files in deeper folders)`);
  return { lines, shown: shownPaths.length };
}

async function pool<T, R>(items: T[], size: number, fn: (t: T) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(size, items.length) }, async () => {
      while (next < items.length) {
        const i = next++;
        out[i] = await fn(items[i]);
      }
    }),
  );
  return out;
}

/**
 * Shrink a file before it goes to the model: drop comment-only lines, license headers, badges and
 * blank runs. The model needs structure (imports, routes, schema, config), not prose, and every
 * saved character is input tokens we don't pay for or spend rate limit on.
 */
export function condense(path: string, raw: string): string {
  let t = raw.replace(/\r\n?/g, "\n").replace(/[ \t]+$/gm, "");
  const ext = (path.split(".").pop() ?? "").toLowerCase();
  const base = path.split("/").pop() ?? "";
  if (/^(ts|tsx|js|jsx|mjs|cjs|java|kt|go|rs|cs|scala|swift|php|c|h|cpp|css|scss)$/.test(ext)) {
    t = t.replace(/^\s*\/\*[\s\S]*?\*\/[ \t]*\n?/gm, "").replace(/^[ \t]*\/\/(?!\s*@ts|\s*eslint).*\n/gm, "");
  } else if (/^(py|rb|sh|yml|yaml|toml|conf|ini|tf|ex|exs)$/.test(ext) || /^(dockerfile|makefile|procfile)/i.test(base)) {
    t = t.replace(/^[ \t]*#(?!!).*\n/gm, "");
  } else if (/^(md|mdx)$/.test(ext)) {
    t = t
      .replace(/<!--[\s\S]*?-->/g, "")
      .replace(/^\s*\[!\[.*$/gm, "")
      .replace(/^\s*!\[[^\]]*\]\([^)]*\)\s*$/gm, "")
      .replace(/<img[^>]*>/gi, "");
  } else if (ext === "sql") {
    t = t.replace(/^[ \t]*--.*\n/gm, "");
  }
  t = t
    .split("\n")
    .map((l) => (l.length > 240 ? l.slice(0, 240) + " …" : l))
    .join("\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return t;
}

const encodePath = (p: string) => p.split("/").map(encodeURIComponent).join("/");
const neutralise = (s: string) => s.replace(/<\/(file|repo|tree)>/gi, "<\\/$1>");

// Gemini models take ~1M tokens, so we can afford a lot more than the first version did.
// Files are put in the prompt best-first, so smaller models that trim the end lose only the least useful ones.
const BUDGET_CHARS = 220_000;
const MAX_FILES = 110;

/** Plain-language breakdown of what was NOT read, so the UI can be honest about coverage. */
function skippedCounts(blobs: TreeEntry[], read: Set<string>): { generated: number; tests: number; other: number } {
  let generated = 0;
  let tests = 0;
  let other = 0;
  for (const b of blobs) {
    if (read.has(b.path)) continue;
    if (IGNORE_DIR.test(b.path) || IGNORE_FILE.test(b.path) || BINARY.test(b.path)) generated++;
    else if (/(^|\/)(tests?|__tests__|spec|specs|e2e|cypress|fixtures|mocks?|__mocks__)(\/|$)|\.(test|spec)\./i.test(b.path)) tests++;
    else other++;
  }
  return { generated, tests, other };
}

export interface Digest {
  text: string;
  meta: RepoMeta;
  /** set when the probe found a finished plan for this exact repo state, so no files were downloaded */
  hit?: CachedPlan;
}

/** Called once the repo's tree id is known; return a stored plan to skip downloading and the AI call. */
export type Probe = (ref: RepoRef, treeSha: string, isPrivate: boolean) => Promise<CachedPlan | null>;

/** Words from the user's focus question; files whose path contains one get pulled up the ranking. */
export function focusWords(focus?: string): string[] {
  const stop = new Set(["what", "when", "does", "this", "that", "with", "from", "into", "data", "flow", "happens", "how", "the", "and", "user", "works"]);
  return [...new Set((focus ?? "").toLowerCase().match(/[a-z][a-z0-9]{3,}/g) ?? [])].filter((w) => !stop.has(w)).slice(0, 8);
}

export async function fetchRepoDigest(ref: RepoRef, token?: string, focus?: string, probe?: Probe): Promise<Digest> {
  const { owner, repo } = ref;
  const infoRes = await gh(`/repos/${owner}/${repo}`, token);
  if (!infoRes.ok) throw explain(infoRes, !!token);
  const info = (await infoRes.json()) as { default_branch: string; description: string | null; private: boolean };

  // Resolve branch: try refs parsed from the URL, then the default branch.
  const tries = [...ref.refs, info.default_branch];
  let branch = "";
  let tree: TreeEntry[] = [];
  let truncated = false;
  let treeSha = "";
  for (const b of tries) {
    const res = await gh(`/repos/${owner}/${repo}/git/trees/${encodeURIComponent(b)}?recursive=1`, token);
    if (res.ok) {
      const json = (await res.json()) as { sha?: string; tree: TreeEntry[]; truncated: boolean };
      treeSha = json.sha ?? "";
      branch = b;
      tree = json.tree;
      truncated = json.truncated;
      break;
    }
    if (res.status !== 404 && res.status !== 422) throw explain(res, !!token);
  }
  if (!branch) throw new RepoError("Couldn't read the repository's file tree (is it empty?).", 404);

  if (probe && treeSha) {
    const hit = await probe(ref, treeSha, info.private);
    if (hit) return { text: "", meta: hit.meta, hit };
  }

  const blobs = tree.filter((t) => t.type === "blob");
  const words = focusWords(focus);
  const candidates = blobs
    .map((t) => scoreFile(t.path, t.size ?? 0))
    .filter((c): c is Candidate => c !== null)
    .map((c) => (words.some((w) => c.path.toLowerCase().includes(w)) ? { ...c, score: c.score + 30 } : c))
    .sort((a, b) => b.score - a.score || a.path.length - b.path.length);

  // Cap how many near-identical files of one kind we take (e.g. 40 Terraform files).
  const perKind = new Map<string, number>();
  const chosen: Candidate[] = [];
  let estimate = 0;
  for (const c of candidates) {
    const kind = `${c.score >= 60 ? "hi" : "lo"}:${c.path.split("/").pop()?.split(".").pop()}:${c.path.split("/").slice(0, -1).join("/")}`;
    const n = perKind.get(kind) ?? 0;
    if (n >= 10) continue;
    perKind.set(kind, n + 1);
    const est = Math.min(c.size, c.cap);
    if (estimate + est > BUDGET_CHARS) continue;
    chosen.push(c);
    estimate += est;
    if (chosen.length >= MAX_FILES) break;
  }

  const isPrivate = info.private;
  const files = await pool(chosen, 8, async (c) => {
    try {
      let res: Response;
      if (token) {
        res = await fetch(`https://api.github.com/repos/${owner}/${repo}/contents/${encodePath(c.path)}?ref=${encodeURIComponent(branch)}`, {
          headers: { Accept: "application/vnd.github.raw+json", "User-Agent": UA, Authorization: `Bearer ${token}` },
          signal: AbortSignal.timeout(15000),
        });
      } else {
        res = await fetch(`https://raw.githubusercontent.com/${owner}/${repo}/${encodeURIComponent(branch)}/${encodePath(c.path)}`, {
          headers: { "User-Agent": UA },
          signal: AbortSignal.timeout(15000),
        });
      }
      if (!res.ok) return null;
      let text = await res.text();
      if (text.includes("\u0000")) return null;
      text = condense(c.path, text);
      if (text.length > c.cap) text = text.slice(0, c.cap) + "\n... [truncated]";
      return { path: c.path, text };
    } catch {
      return null;
    }
  });
  const got = files.filter((f): f is { path: string; text: string } => f !== null);
  if (got.length === 0) throw new RepoError("Found the repo but couldn't read any files from it.", 502);

  const { lines, shown } = compactTree(tree, 450);
  const parts: string[] = [];
  parts.push(`<repo name="${owner}/${repo}" branch="${branch}" description="${(info.description ?? "").replace(/"/g, "'")}">`);
  parts.push(`<tree files="${blobs.length}" shown="${shown}">`);
  parts.push(neutralise(lines.join("\n")));
  parts.push(`</tree>`);
  for (const f of got) parts.push(`<file path="${f.path}">\n${neutralise(f.text)}\n</file>`);
  parts.push(`</repo>`);
  const text = parts.join("\n");

  return {
    text,
    meta: {
      owner,
      repo,
      branch,
      description: info.description ?? "",
      isPrivate,
      filesRead: got.map((f) => f.path),
      totalFiles: blobs.length,
      skipped: skippedCounts(blobs, new Set(got.map((f) => f.path))),
      treeTruncated: truncated,
      chars: text.length,
      treeSha,
    },
  };
}

// Small in-memory cache so "pick question" then "draft plan" doesn't refetch.
// Only PUBLIC repos are cached, so a private digest can never be served to someone without the token.
const cache = new Map<string, { at: number; digest: Digest }>();
const TTL = 10 * 60 * 1000;

export async function getDigest(input: string, token?: string, focus?: string, probe?: Probe): Promise<Digest> {
  const ref = parseRepoUrl(input);
  const key = `v5|${ref.owner}/${ref.repo}|${ref.refs.join(",")}|${focusWords(focus).join(",")}`.toLowerCase();
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < TTL) return hit.digest;
  const digest = await fetchRepoDigest(ref, token || undefined, focus, probe);
  if (!digest.meta.isPrivate && !digest.hit) {
    cache.set(key, { at: Date.now(), digest });
    if (cache.size > 30) cache.delete(cache.keys().next().value as string);
  }
  return digest;
}
