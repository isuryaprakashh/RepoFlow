"use client";

import { GithubIcon, REPO_URL } from "@/components/GithubLink";
import { Showcase } from "@/components/Showcase";
import { LogoMark } from "@/components/Logo";
import { Button } from "@/components/ui/Button";
import { useEffect, useRef, useState } from "react";
import { DiagramStage } from "@/components/DiagramStage";
import { Disclosure } from "@/components/Disclosure";
import { PlanTables } from "@/components/PlanTables";
import { layoutPlan, normalizePlan, type LayoutResult } from "@/lib/layout";
import { SAMPLE_PLAN } from "@/lib/sample";
import type { Plan, RepoMeta } from "@/lib/types";

type PlanResponse = { plan: Plan; meta: RepoMeta; model: string; attempts: { model: string; ok: boolean }[]; cached?: boolean };

async function post<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((json as { error?: string }).error ?? `Request failed (${res.status})`);
  return json as T;
}

const FLOW_IDEAS = ["User sign-in", "Where data is stored", "One request, start to finish"];
const REFINE_IDEAS = ["Simplify it", "Add more detail", "Show databases and storage", "Show third-party services", "Group the background jobs"];

const PROGRESS = [
  "Reading files from GitHub…",
  "Working out how data moves through the code…",
  "Drawing boxes and arrows…",
  "Still working. Big repos can take a minute…",
];

function Progress({ step }: { step: number }) {
  return (
    <div role="status" aria-live="polite" className="flex items-center gap-3 rounded-2xl border border-line bg-white/70 p-4 text-sm">
      <span className="h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-ink border-t-transparent" aria-hidden />
      <div>
        <p>{PROGRESS[Math.min(step, PROGRESS.length - 1)]}</p>
        <p className="mt-0.5 text-xs text-muted">Usually under a minute. A repo you drew before comes back instantly.</p>
      </div>
    </div>
  );
}

export default function Home() {
  const [busy, setBusy] = useState(false);
  const [step, setStep] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const [repoUrl, setRepoUrl] = useState("");
  const [token, setToken] = useState("");
  const [focus, setFocus] = useState("");
  const [scope, setScope] = useState<"all" | "flow">("all");
  const [feedback, setFeedback] = useState("");

  const [meta, setMeta] = useState<RepoMeta | null>(null);
  const [plan, setPlan] = useState<Plan | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [result, setResult] = useState<LayoutResult | null>(null);
  const [usedModel, setUsedModel] = useState<{ model: string; fallbacks: number; cached: boolean } | null>(null);
  const [isExample, setIsExample] = useState(false);
  const [drawn, setDrawn] = useState(0); // bumps on every new diagram so hover/pin state resets
  const errRef = useRef<HTMLParagraphElement>(null);

  // advance the status line while the request is in flight
  useEffect(() => {
    if (!busy) return;
    const t = setInterval(() => setStep((s) => Math.min(s + 1, 3)), 6000);
    return () => clearInterval(t);
  }, [busy]);

  useEffect(() => {
    if (error) errRef.current?.focus();
  }, [error]);

  /** Lay out a plan. Runs after a paint so the progress message shows during the ~1s search. */
  function show(raw: Plan, after?: () => void) {
    const { plan: clean, warnings: w } = normalizePlan(raw);
    setStep(2);
    setTimeout(() => {
      try {
        setResult(layoutPlan(clean));
        setDrawn((n) => n + 1);
        setPlan(clean);
        setWarnings(w);
        after?.();
      } catch (err) {
        setError(err instanceof Error ? `Couldn't lay out the diagram: ${err.message}` : "Couldn't lay out the diagram.");
      } finally {
        setBusy(false);
      }
    }, 40);
  }

  async function generate(opts?: { feedback?: string; fresh?: boolean }) {
    if (!repoUrl.trim()) return setError("Paste a GitHub repo URL first.");
    setError(null);
    setStep(0);
    setBusy(true);
    try {
      const data = await post<PlanResponse>("/api/plan", {
        repoUrl,
        token: token || undefined,
        question: scope === "flow" ? focus.trim() || undefined : undefined,
        feedback: opts?.feedback,
        fresh: opts?.fresh || undefined,
        previousPlan: opts?.feedback ? plan : undefined,
      });
      setMeta(data.meta);
      setUsedModel({ model: data.model, fallbacks: data.attempts.filter((a) => !a.ok).length, cached: data.cached === true });
      setIsExample(false);
      show(data.plan, () => setFeedback(""));
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
      setBusy(false);
    }
  }

  function useExample() {
    setError(null);
    setBusy(true);
    setMeta(null);
    setUsedModel(null);
    setIsExample(true);
    show(SAMPLE_PLAN);
  }

  function reset() {
    setPlan(null);
    setResult(null);
    setMeta(null);
    setError(null);
    setFeedback("");
    setIsExample(false);
  }

  const done = result && plan;

  return (
    <div className="mx-auto w-full max-w-5xl px-5 pb-20 pt-8">
      <header className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <button type="button" onClick={reset} className="flex items-center gap-3 text-left" aria-label="RepoFlow, start over">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border-2 border-accent">
            <LogoMark className="h-9 w-9" />
          </span>
          <span className="text-3xl font-bold leading-none tracking-tight">RepoFlow</span>
          <span className="ml-1 hidden text-sm text-muted sm:inline">hand-drawn data-flow diagrams from any GitHub repo</span>
        </button>
        <div className="flex items-center gap-3">
          {done && (
            <Button onClick={reset}>
              ← New repo
            </Button>
          )}
          <a href={REPO_URL} target="_blank" rel="noopener noreferrer" aria-label="RepoFlow on GitHub" className="flex h-11 w-11 items-center justify-center rounded-full text-ink transition hover:bg-accent/10">
            <GithubIcon className="h-6 w-6" />
          </a>
        </div>
      </header>

      {error && (
        <div className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-2 rounded-2xl border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-900">
          <p ref={errRef} tabIndex={-1} role="alert" className="min-w-0 flex-1">
            {error}
          </p>
          {repoUrl.trim() && !busy && (
            <Button size="sm" onClick={() => generate(plan ? { feedback: feedback.trim() || undefined } : undefined)}>
              Try again
            </Button>
          )}
        </div>
      )}

      {!done && (
        <section className="flex min-h-[calc(100vh-11rem)] flex-col items-center justify-center pb-10 text-center">
          <h1 className="hand text-4xl leading-tight sm:text-5xl">
            Paste a repo.
            <br />
            Get the data-flow diagram.
          </h1>
          <p className="mx-auto mt-3 max-w-xl text-muted">
            One click. We read the repo, work out how data moves through it, and draw an editable diagram you can drop into your README.
          </p>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              generate();
            }}
            className="mt-8 w-full max-w-2xl"
          >
            <label htmlFor="repo" className="sr-only">GitHub repository</label>
            <div className="flex flex-col gap-2 rounded-3xl border border-line bg-white p-2 shadow-md sm:flex-row sm:items-center sm:rounded-full sm:p-1.5 transition focus-within:border-ink focus-within:ring-2 focus-within:ring-ink/20">
              <svg viewBox="0 0 24 24" className="ml-3 hidden h-5 w-5 shrink-0 text-muted sm:block" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                <circle cx="11" cy="11" r="7" />
                <path d="M20 20l-3.5-3.5" />
              </svg>
              <input
                id="repo"
                value={repoUrl}
                onChange={(e) => setRepoUrl(e.target.value)}
                placeholder="github.com/username/repo"
                autoComplete="off"
                spellCheck={false}
                disabled={busy}
                data-own-focus
                className="h-12 min-w-0 flex-1 rounded-full bg-transparent px-4 outline-none placeholder:text-muted/70 sm:px-2"
              />
              <Button type="submit" variant="solid" size="lg" disabled={busy} className="w-full sm:w-auto">
                {busy ? "Working…" : "Draw diagram"}
              </Button>
            </div>

            <fieldset className="mt-8">
              <legend className="mb-2 w-full text-center text-base font-semibold">What should the diagram show?</legend>
              <div role="radiogroup" className="inline-flex rounded-full border border-line bg-white p-1 text-sm">
                {([["all", "The whole system"], ["flow", "One specific flow"]] as const).map(([v, label]) => (
                  <button
                    key={v}
                    type="button"
                    role="radio"
                    aria-checked={scope === v}
                    disabled={busy}
                    onClick={() => setScope(v)}
                    className={`rounded-full px-4 py-1.5 font-semibold transition-colors ${scope === v ? "bg-accent-soft text-ink" : "text-muted hover:text-ink"}`}
                  >
                    {label}
                    {v === "all" && <span className={`ml-2 hidden rounded-full px-1.5 py-0.5 text-[10px] uppercase tracking-wide sm:inline ${scope === v ? "bg-white/20" : "bg-paper text-muted"}`}>default</span>}
                  </button>
                ))}
              </div>
              {scope === "all" ? (
                <p className="mt-2 text-sm text-muted">We pick the most important path through the code, from the user to storage and third-party services.</p>
              ) : (
                <div className="mt-3">
                  <input
                    id="focus"
                    value={focus}
                    onChange={(e) => setFocus(e.target.value)}
                    maxLength={300}
                    disabled={busy}
                    placeholder="e.g. What happens when a user sends a chat message?"
                    aria-label="The flow to explain"
                    className="h-12 w-full rounded-full border border-line bg-white px-5 focus:border-ink"
                  />
                  <div className="mt-2 flex flex-wrap justify-center gap-1.5">
                    {FLOW_IDEAS.map((idea) => (
                      <button
                        key={idea}
                        type="button"
                        disabled={busy}
                        onClick={() => setFocus(idea)}
                        className={`rounded-full border px-3 py-1 text-xs hover:bg-paper ${focus === idea ? "border-ink bg-white" : "border-line bg-white/70"}`}
                      >
                        {idea}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </fieldset>

            <details className="mt-5 text-sm">
              <summary className="cursor-pointer text-muted">Private repo? Add a GitHub token</summary>
              <label htmlFor="tok" className="mt-2 block text-xs text-muted">
                A token with read access to contents. It is only used to read the repo and is never stored or logged.
              </label>
              <input
                id="tok"
                type="password"
                value={token}
                onChange={(e) => setToken(e.target.value)}
                autoComplete="off"
                placeholder="github_pat_…"
                className="mt-1 h-11 w-full rounded-full border border-line bg-white px-5 focus:border-ink"
              />
            </details>
          </form>

          {busy && (
            <div className="mt-5 w-full max-w-2xl text-left">
              <Progress step={step} />
            </div>
          )}

          {!busy && (
            <p className="mt-8 text-sm text-muted">
              Just want to see the result?{" "}
              <button type="button" className="underline hover:text-ink" onClick={useExample}>Try an example</button> (no repo needed).
            </p>
          )}
        </section>
      )}

      {!done && !busy && <Showcase />}

      {done && (
        <section>
          <h2 className="hand text-4xl font-bold leading-tight sm:text-5xl">{result.plan.title}</h2>
          <p className="mt-2 flex flex-wrap items-center gap-2 text-sm text-muted">
            {isExample ? (
              <span className="rounded-full border border-line bg-white px-2.5 py-0.5 text-xs text-ink">Example, not a real repo</span>
            ) : (
              meta && (
                <>
                  <span className="rounded-full border border-line bg-white px-2.5 py-0.5 font-mono text-xs text-ink">
                    {meta.owner}/{meta.repo} @ {meta.branch}
                  </span>
                  <span>
                    · Based on {meta.filesRead.length} of {meta.totalFiles} files{" "}
                    <button
                      type="button"
                      className="underline hover:text-ink"
                      onClick={() => {
                        const row = document.getElementById("what-we-read") as HTMLDetailsElement | null;
                        if (!row) return;
                        row.open = true;
                        row.scrollIntoView({ behavior: "smooth", block: "center" });
                      }}
                    >
                      see which
                    </button>
                  </span>
                </>
              )
            )}
            {usedModel?.cached && (
              <span>
                · saved earlier, shown instantly{" "}
                <button type="button" disabled={busy} onClick={() => generate({ fresh: true })} className="underline hover:text-ink disabled:opacity-50">
                  Draw it again from scratch
                </button>
              </span>
            )}
            {usedModel && usedModel.fallbacks > 0 && (
              <span title="Earlier models were busy, over quota or gave a thin answer, so a backup model was used.">· drawn by a backup model</span>
            )}
          </p>

          <div className="mt-4">
            <DiagramStage
              key={drawn}
              result={result}
              refine={
          <div className="mt-8 rounded-3xl border border-line bg-white/70 p-6">
            {isExample ? (
              <p className="text-sm text-muted">This is a made-up example. Click “New repo” to draw your own.</p>
            ) : (
              <>
                <h3 className="hand text-3xl font-bold">Refine this diagram</h3>
                <p className="mt-0.5 text-sm text-muted">Pick a quick change, or describe your own. We redraw it with your change.</p>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {REFINE_IDEAS.map((idea) => (
                    <button
                      key={idea}
                      type="button"
                      disabled={busy}
                      onClick={() => generate({ feedback: idea })}
                      className="rounded-full border border-accent/35 bg-white px-3.5 py-2.5 text-xs text-ink sm:py-1.5 shadow-sm transition hover:bg-accent/10 disabled:opacity-50"
                    >
                      {idea}
                    </button>
                  ))}
                </div>
                <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                  <input
                    id="fb"
                    value={feedback}
                    onChange={(e) => setFeedback(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && feedback.trim() && !busy && generate({ feedback })}
                    placeholder="Or say it in your own words, e.g. add Redis between the API and the queue"
                    aria-label="Describe a change"
                    maxLength={1000}
                    disabled={busy}
                    className="h-11 min-w-0 flex-1 rounded-full border border-line bg-white px-5 focus:border-ink"
                  />
                  <Button variant="solid" size="md" disabled={busy || !feedback.trim()} onClick={() => generate({ feedback })}>
                    {busy ? "Redrawing…" : "Redraw"}
                  </Button>
                </div>
                {busy && (
                  <div className="mt-3">
                    <Progress step={step} />
                  </div>
                )}
              </>
            )}
          </div>
              }
              more={
                <>
              {meta && !isExample && (
                <Disclosure id="what-we-read" title="What we read" hint={`${meta.filesRead.length} of ${meta.totalFiles} files`}>
              <p className="mt-2 text-muted">
                We read the files that explain how the system fits together: config, Docker and infra files, routes, database schema, services and the README. The AI also saw the full list of file names, so it knows everything that exists.
              </p>
              <p className="mt-2 text-muted">
                Not read: {meta.skipped.generated} images, lockfiles and build output, {meta.skipped.tests} test files, and {meta.skipped.other} other source files that ranked lower.
                {meta.treeTruncated ? " This repo is so big that GitHub gave us only part of its file list." : ""} Missing something? Go back, choose “One specific flow”, describe it and draw again: files that match your words get read first.
              </p>
              <ul className="mt-3 max-h-48 columns-1 overflow-auto rounded-2xl border border-line bg-white p-3 font-mono text-xs sm:columns-2">
                {meta.filesRead.map((f) => (
                  <li key={f} className="break-all">{f}</li>
                ))}
              </ul>
                            </Disclosure>
              )}
              <Disclosure title="Every component, step and boundary" hint="tables">
            {warnings.length > 0 && (
              <ul className="mt-3 list-disc rounded-2xl border border-amber-300 bg-amber-50 py-2 pl-8 pr-3 text-sm text-amber-900">
                {warnings.map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
            )}
            <PlanTables plan={plan} />
          </Disclosure>
                </>
              }
            />
          </div>

        </section>
      )}

      <footer className="mt-16 border-t border-line pt-4 text-xs text-muted">
        Diagrams are built from what the code shows; anything inferred is marked “(?)”. RepoFlow uses AI, which can make mistakes. Always double-check a diagram before you publish it.
        <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 font-bold text-ink">
          RepoFlow is open source. Contribute to help make it a better product.
          <a href={REPO_URL} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 underline hover:text-accent">
            <GithubIcon className="h-4 w-4" /> isuryaprakashh/RepoFlow
          </a>
        </p>
        <nav className="mt-2 flex gap-4" aria-label="Legal">
          <a href="/terms" className="underline hover:text-ink">Terms of Service</a>
          <a href="/privacy" className="underline hover:text-ink">Privacy Policy</a>
        </nav>
      </footer>
    </div>
  );
}
