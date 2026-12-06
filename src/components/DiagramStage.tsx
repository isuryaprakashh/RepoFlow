"use client";

import dynamic from "next/dynamic";
import { useState, type ReactNode } from "react";
import { Accordion, Disclosure } from "@/components/Disclosure";
import { Button, buttonClass } from "@/components/ui/Button";
import { InteractiveDiagram } from "@/components/InteractiveDiagram";
import { readmeSnippet, type LayoutResult } from "@/lib/layout";
import { download, sceneToSvgString, svgToPngBlob } from "@/lib/render";

const ExcalidrawEditor = dynamic(() => import("@/components/ExcalidrawEditor"), {
  ssr: false,
  loading: () => <div className="fixed inset-0 z-50 flex items-center justify-center bg-paper text-sm text-muted">Opening the editor…</div>,
});

const icon = "h-4 w-4 shrink-0";
const stroke = { fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round" } as const;
const PencilIcon = () => (
  <svg viewBox="0 0 24 24" className={icon} {...stroke} aria-hidden>
    <path d="M12 20h9" />
    <path d="M16.5 3.5a2.1 2.1 0 013 3L7 19l-4 1 1-4 12.5-12.5z" />
  </svg>
);
const DownloadIcon = () => (
  <svg viewBox="0 0 24 24" className={icon} {...stroke} aria-hidden>
    <path d="M12 3v12" />
    <path d="M7 11l5 5 5-5" />
    <path d="M5 21h14" />
  </svg>
);
const LinkIcon = () => (
  <svg viewBox="0 0 24 24" className={icon} {...stroke} aria-hidden>
    <path d="M10 14a5 5 0 007 0l3-3a5 5 0 00-7-7l-1 1" />
    <path d="M14 10a5 5 0 00-7 0l-3 3a5 5 0 007 7l1-1" />
  </svg>
);

function CopyButton({ text, label = "Copy" }: { text: string; label?: string }) {
  const [done, setDone] = useState(false);
  return (
    <Button
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setDone(true);
          setTimeout(() => setDone(false), 1500);
        } catch {
          /* clipboard blocked: the text is still selectable on screen */
        }
      }}
    >
      {done ? "Copied ✓" : label}
    </Button>
  );
}

type Shared = { url: string; durable: boolean };

export function DiagramStage({ result, more, refine }: { result: LayoutResult; more?: ReactNode; refine?: ReactNode }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [shared, setShared] = useState<Shared | null>(null);
  const { scene, plan, checks, warnings, width, height } = result;
  const topic = plan.topic;
  const failed = checks.filter((c) => !c.ok);

  const run = async (kind: "svg" | "png" | "share") => {
    setBusy(kind);
    setErr(null);
    try {
      if (kind === "svg" || kind === "png") {
        const svg = sceneToSvgString(scene, width, height);
        if (kind === "svg") download(`${topic}-data-flow.svg`, svg, "image/svg+xml");
        else download(`${topic}-data-flow.png`, await svgToPngBlob(svg, width, height, 2));
      } else {
        const res = await fetch("/api/share", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ svg: sceneToSvgString(scene, width, height) }) });
        const json = (await res.json().catch(() => ({}))) as { url?: string; durable?: boolean; error?: string };
        if (!res.ok || !json.url) throw new Error(json.error ?? "Could not create a link.");
        setShared({ url: json.url, durable: json.durable !== false });
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Export failed");
    } finally {
      setBusy(null);
    }
  };

  const embed = shared ? `![${plan.title}](${shared.url})` : "";
  const snippet = readmeSnippet(topic, plan.title);
  const seg = "h-full px-4 text-sm transition hover:bg-accent/10 disabled:opacity-50";

  return (
    <div>
      <InteractiveDiagram result={result} />

      <div className="mt-5 flex flex-wrap items-center gap-3">
        <Button variant="solid" size="md" onClick={() => setEditing(true)}>
          <PencilIcon /> Edit in Excalidraw
        </Button>
        <div className="inline-flex h-11 items-stretch overflow-hidden rounded-full border border-accent/35 bg-white text-ink shadow-sm" role="group" aria-label="Download">
          <span className="inline-flex items-center gap-2 bg-accent-soft pl-5 pr-3 text-sm font-medium text-ink">
            <DownloadIcon /> Download
          </span>
          <button type="button" disabled={busy !== null} className={`${seg} border-l border-accent/25`} onClick={() => run("png")}>
            {busy === "png" ? "…" : "PNG"}
          </button>
          <button type="button" disabled={busy !== null} className={`${seg} border-l border-accent/25`} onClick={() => run("svg")}>
            SVG
          </button>
          <button type="button" className={`${seg} border-l border-accent/25 pr-5`} onClick={() => download(`${topic}-data-flow.excalidraw`, JSON.stringify(scene, null, 2))}>
            .excalidraw
          </button>
        </div>
      </div>
      <p className="mt-2.5 text-sm text-muted">Edit opens the real Excalidraw editor on this page: move boxes, retype labels, add logos. No account, no file dragging.</p>
      {err && <p role="alert" className="mt-2 text-sm text-red-700">{err}</p>}

      {refine}

      <section className="mt-10">
        <h3 className="hand text-3xl font-bold">The flow in plain words</h3>
        <ol className="mt-3 list-decimal space-y-2.5 pl-5 text-base leading-relaxed">
          {plan.summary.map((l, i) => (
            <li key={i}>{l}</li>
          ))}
        </ol>
      </section>

      {/* The automatic layout checks always run; users only hear about them when something is off. */}
      {(failed.length > 0 || warnings.length > 0) && (
        <div className="mt-6 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
          <p className="font-medium">A small thing to tidy: use Edit in Excalidraw to nudge it.</p>
          <ul className="mt-1 list-disc pl-5 text-xs">
            {failed.map((c) => (
              <li key={c.name}>
                {c.name}
                {c.detail ? `: ${c.detail}` : ""}
              </li>
            ))}
            {warnings.map((w, i) => (
              <li key={`w${i}`}>{w}</li>
            ))}
          </ul>
        </div>
      )}

      <section className="mt-10 rounded-3xl border border-line bg-white/70 p-6">
        <h3 className="hand text-3xl font-bold">Put it in your README</h3>
        <p className="mt-1 text-sm text-muted">Get a link to the diagram image and paste one line into your README. It works anywhere an image does, including GitHub.</p>
        {!shared ? (
          <Button variant="solid" size="md" disabled={busy !== null} className="mt-4" onClick={() => run("share")}>
            <LinkIcon /> {busy === "share" ? "Creating link…" : "Get a README link"}
          </Button>
        ) : (
          <div className="mt-4">
            <pre className="overflow-x-auto rounded-2xl border border-line bg-white p-4 text-xs">{embed}</pre>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <CopyButton text={embed} label="Copy markdown" />
              <CopyButton text={shared.url} label="Copy link only" />
              <a href={shared.url} target="_blank" rel="noopener noreferrer" className={buttonClass("soft", "sm")}>Open the image ↗</a>
            </div>
            {/^https?:\/\/(localhost|127\.|\[::1\])/.test(shared.url) && (
              <p className="mt-3 rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-900">
                This link points at your own computer, so it only works for you. Once RepoFlow is deployed to a public address, the same button gives a link that works for everyone.
              </p>
            )}
            {!shared.durable && <p className="mt-2 text-xs text-muted">Note: this host does not keep files between requests, so the link may stop working.</p>}
          </div>
        )}
      </section>

      <div className="mt-6">
        <Accordion>
          <Disclosure title="Keep the files in your repo instead" hint="PNG + .excalidraw">
            <p className="text-muted">
              Download the <b>PNG</b> (or SVG) and the <b>.excalidraw</b> file, save them as <code className="rounded-full bg-white px-2">docs/{topic}-data-flow.png</code> and <code className="rounded-full bg-white px-2">docs/{topic}-data-flow.excalidraw</code>, then paste:
            </p>
            <pre className="mt-3 overflow-x-auto rounded-2xl border border-line bg-white p-4 text-xs">{snippet}</pre>
            <div className="mt-3">
              <CopyButton text={snippet} label="Copy snippet" />
            </div>
          </Disclosure>
          <Disclosure title="Open it on excalidraw.com instead">
            <ol className="list-decimal space-y-1.5 pl-5">
              <li>Click <b>.excalidraw</b> in the Download bar. It saves a small file to your Downloads folder.</li>
              <li>Go to <a className="underline" href="https://excalidraw.com" target="_blank" rel="noopener noreferrer">excalidraw.com</a>, open the menu (☰, top left) and choose <b>Open</b>, then pick that file. Dropping the file onto the page works too.</li>
            </ol>
          </Disclosure>
          {more}
        </Accordion>
      </div>

      {editing && <ExcalidrawEditor scene={scene} topic={topic} onClose={() => setEditing(false)} />}
    </div>
  );
}
