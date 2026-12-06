# RepoFlow

Paste a GitHub repo, get a hand-drawn data-flow diagram you can edit in the browser (or download as `.excalidraw`, PNG, SVG).

Try it live: [RepoFlow](https://repoflow.suryaprakash.me)
![How RepoFlow works end to end](https://repoflow.suryaprakash.me/d/89b19bfad0f7c87b24f9.svg)

Flow: read repo (GitHub API) -> Gemini drafts the plan (components / steps / boundaries), trying a chain of models until one gives a good answer -> a deterministic layout engine draws it and runs the checks. An optional "focus" question and a "redraw with changes" box steer it.

## Run

```powershell
npm install
copy .env.example .env.local   # then set GEMINI_API_KEY
npm run dev
```

"Try an example" works with no key.

## Project structure

```
src/
  app/                 Next.js routes
    page.tsx             the single page (landing + result)
    api/plan/            POST: repo -> plan (probe, cache, Gemini chain)
    api/share/           POST: store a finished SVG, returns a README link
    d/[file]/            GET: serve a stored SVG (sandboxed, CSP)
    globals.css          colour tokens and fonts
  components/          UI
    ui/Button.tsx        the one button (solid / soft)
    DiagramStage.tsx     result actions: edit, download, README link, accordion
    InteractiveDiagram.tsx  the diagram plus the hover/click highlight
    ExcalidrawEditor.tsx    in-page Excalidraw editor (lazy loaded)
    Disclosure.tsx, PlanTables.tsx, Logo.tsx
  lib/                 logic, no React
    github.ts            repo reader (picks the files that matter, within a size budget)
    ai.ts                Gemini calls, prompts, the fallback chain
    plancache.ts         finished-plan cache (memory + disk)
    layout.ts            plan -> Excalidraw scene (grid, routing, labels, checks)
    render.ts            SVG/PNG preview and export
    share.ts             stored diagram links and SVG safety checks
    ratelimit.ts, http.ts, types.ts, sample.ts
tests/                 vitest: layout, plan cache, share safety, fallback chain
docs/design-system.md  tokens, components and the design audit
.parked/               set-aside "play the flow" animation code (not compiled)
```

## Test

```powershell
npm test
```

## Deploy on Cloudflare

Runs as a Cloudflare Worker (OpenNext adapter). Shared diagrams and the plan cache are stored in Workers KV.

```bash
npx wrangler login
npx wrangler secret put GEMINI_API_KEY      # optional: GITHUB_TOKEN too
npm run deploy
```

The site is set up for `repoflow.suryaprakash.me` (see `routes` in `wrangler.jsonc`); change it there and in `.env.production` for another domain.
Local preview: copy `.dev.vars.example` to `.dev.vars`, then `npm run preview`. On Windows, WSL is recommended.
