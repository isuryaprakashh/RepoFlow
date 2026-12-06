# RepoFlow design system

How the RepoFlow pages look and behave today, plus an audit of where the code drifts from it.
Source of truth: `src/app/globals.css` (tokens), `src/components/*` (components), `src/lib/layout.ts` (diagram palette).

## 1. Principles

1. **Paper and ink.** A warm paper background, one dark ink colour, thin warm-grey lines. Nothing else competes with the diagram.
2. **Hand-drawn where it is a headline, plain where it is a control.** The hand font (Excalifont if installed, otherwise the device's handwriting font such as Segoe Print) is for titles only; all buttons and body text use the system sans font.
3. **Pills for actions, soft cards for content.** Anything you can press is a pill. Anything that holds content is a large-radius card.
4. **Quiet by default.** Advanced things (tables, files read, alternative export routes) live in an accordion. Warnings appear only when something is wrong.

## 2. Tokens

### Colour (UI)
| Token | Value | Use |
|---|---|---|
| `paper` | `#fcfaf5` | Page background, diagram canvas, hover fill |
| `ink` | `#24334c` | Text, primary buttons, selected state, focus border |
| `line` | `#e4ddc9` | Every border and divider (`/70` for dividers inside cards) |
| `muted` | `#687079` | Secondary text, placeholders, closed-chevron |
| `accent` | `#b8452f` (terracotta) | A faint border and tint only, so the colour never dominates: soft buttons, chips, Download bar and Interactive switch have a 35% terracotta outline with ink text and a 10% tint on hover |
| `accent-soft` | `#fbeae2` | Fill of the main buttons (Edit, Draw diagram, Get a README link, Redraw) and the selected scope option, with ink text |
| white (`bg-white`, `/70`, `/50`) | | Inputs, cards, soft buttons |
| amber (50 / 300 / 900) | Tailwind | Warnings and tidy-up notes |
| red (50 / 300 / 700 / 900) | Tailwind | Errors |

### Colour (diagram, separate palette, set in `layout.ts`)
| Role | Stroke | Fill |
|---|---|---|
| user | `#c92a2a` | `#ffc9c9` |
| app / storage / ops | `#1971c2` | `#a5d8ff` |
| subsystem | `#2b8a3e` | `#b2f2bb` |
| external | `#5f3dc4` | `#e5dbff` |
| boundary | `#687079` dashed | transparent |

Do not use diagram colours for UI chrome, and do not use UI colours inside the diagram. The `accent` terracotta is deliberately different from the diagram's blues.

### Typography
| Style | Class | Use |
|---|---|---|
| Display | `hand text-4xl sm:text-5xl` | Home headline |
| Title | `hand text-3xl` | Diagram title |
| Section | `hand text-2xl` | "The flow in plain words", "Put it in your README" |
| Body | `text-[15px]` / `text-base` | Summary list |
| UI | `text-sm` | Buttons, inputs, descriptions |
| Caption | `text-xs` | Chips, hints, file lists |

### Shape
| Token | Class | Use |
|---|---|---|
| Pill | `rounded-full` | Buttons, inputs, chips, toggles, tags |
| Card | `rounded-3xl` | Diagram frame, accordion, README card, refine card |
| Inset | `rounded-2xl` | Code blocks, notices, nested lists, progress bar |

### Control heights
| Size | Class | Use |
|---|---|---|
| Large | `h-12` | Home: repo input, Draw diagram |
| Medium | `h-11` | Edit in Excalidraw, Download bar, Redraw, refine input, Get a README link |
| Small | `h-9` | Soft buttons (Copy, New repo, Open image) |

### Elevation and motion
- Buttons and the diagram frame: `shadow-sm`. The only other shadow is none.
- Transitions: `transition` on buttons (hover opacity or fill); chevron rotates 90° on open; toggle thumb slides.

## 3. Components

### Button (two weights)
| Variant | Use via `<Button variant size>` or `buttonClass()` from `components/ui/Button.tsx` | Use when |
|---|---|---|
| Solid | `h-11 rounded-full border border-accent/35 bg-accent-soft text-ink shadow-sm hover:bg-accent/15` | The one main action in a group: Draw diagram, Edit in Excalidraw, Get a README link, Redraw |
| Soft | `h-9 rounded-full border border-line bg-white shadow-sm hover:bg-paper` | Everything else: Copy, New repo, Open the image |
| Segmented | One bordered pill with dividers (`Download | PNG | SVG | .excalidraw`) | A set of sibling choices that act immediately |

States: default, hover (opacity 90% on solid, `paper` fill on soft), disabled (`opacity-50`, not clickable), busy (label changes to a verb ending in "…", for example "Rendering…").
Icons: 16px stroke icons, `currentColor`, before the label.

### Text input
`h-11` or `h-12`, `rounded-full`, `border-line`, white fill, `px-5`; focus changes the border to `ink`. Placeholders are examples ("e.g. …"). Every input has a visible label or an `aria-label`.

### Scope toggle (radiogroup)
Two pills in one outlined pill; the selected one is filled `ink`. "The whole system" is the default and carries a small "default" tag. "One specific flow" reveals an input plus three idea chips (sign-in, where data is stored, one request start to finish: flows almost every repo has).

### Chip
`rounded-full border-line bg-white px-3 py-1 text-xs`. Used for idea suggestions and quick refinements. One click acts (fills the field, or redraws immediately).

### Interactive switch
Pill with label and a track; `role="switch"`, `aria-checked`. Off by default, top-right above the diagram. On: hover lights a box with its arrows and neighbours, click pins it.

### Accordion (`Accordion` + `Disclosure`)
One card, thin dividers between rows, a chevron that rotates when open, an optional right-aligned hint. Use it for anything most people never need.

### Card
`rounded-3xl border-line bg-white/70 p-6`, hand-font heading, one muted sentence, then the action.

### Notices
| Kind | Look | Use |
|---|---|---|
| Error | red-50 / red-300 / red-900, `role="alert"`, receives focus | A request failed |
| Warning | amber-50 / amber-300 / amber-900 | Layout issue or localhost link |
| Info | `muted` text, no box | Hints under controls |
| Progress | white card with spinner, `role="status"`, `aria-live="polite"` | Work in progress |

### Diagram frame
`rounded-3xl`, `paper` fill, `shadow-sm`. The SVG fills the width with an exact aspect ratio, so the frame is the size of the drawing (no empty band).

## 4. Page patterns

- **Home:** headline, one sentence, repo field plus Draw diagram, scope toggle, private-repo token as a collapsed line, "Try an example".
- **Result:** title and repo chip, Interactive switch, diagram, action row (Edit + Download bar), Refine card, plain-words summary, README card, accordion of everything else.
- **Editor:** full-screen overlay with a slim header (title, Save, Done); closes with Escape.

## 5. Audit (as of this version)

**Score: 78 / 100.** The system is small and coherent. The main gaps are missing focus styles and duplicated button styles.

### Naming and structure
| Issue | Where | Recommendation |
|---|---|---|
| Button classes are copied inline instead of reused | `page.tsx` (3 buttons), `ExcalidrawEditor.tsx` (2), `InteractiveDiagram.tsx` (switch), `DiagramStage.tsx` (the only place with `pillSolid` / `pillSoft`) | Move the two weights into a shared `Button` component and use it everywhere |
| Shared styles live in a feature file | `pillSolid` / `pillSoft` exported from `DiagramStage.tsx` | Move to `components/ui/` |

### Token coverage
| Category | Defined | Off-system values found |
|---|---|---|
| Colour | 4 + hand font | 1 hardcoded `#ffffff` (ExcalidrawEditor); amber and red come straight from Tailwind, not tokens |
| Radius | pill / 3xl / 2xl | Leftovers: `rounded-lg` (error banner, warning list), `rounded-xl` (switch info panel, tables), plain `rounded` (tags in PlanTables) |
| Spacing | none (Tailwind scale) | Fine; no arbitrary spacing |
| Typography | 6 sizes | 2 one-offs: `text-[15px]`, `text-[10px]` (the "default" tag is below a readable size) |
| Control height | 9 / 11 / 12 | Three sizes where two would do |

### Component completeness
| Component | States | Variants | Docs | Score |
|---|---|---|---|---|
| Button | hover, disabled, busy ✅; **focus-visible ❌** | solid, soft, segmented ✅ | this file | 7/10 |
| Input | focus (border only), disabled ✅ | 2 heights | this file | 6/10 |
| Scope toggle | selected, disabled ✅ | none | this file | 8/10 |
| Interactive switch | on, off ✅ | none | this file | 8/10 |
| Accordion | open, closed, hover ✅ | with / without hint | this file | 9/10 |
| Notices | 4 kinds ✅ | none | this file | 8/10 |

### Accessibility
- **No `focus-visible` styles anywhere.** Buttons rely on the browser default ring; inputs remove the outline and change only the border colour, which is a weak cue on a warm-grey border.
- **Disabled opacity is inconsistent:** `opacity-50` in 7 places, `opacity-40` in 1.
- **Contrast:** `muted` (`#687079`) on `paper` is about 4.9:1, which passes for body text. The 10px "default" tag in `muted` on `paper` is too small to rely on.
- **Good:** radiogroup and switch roles are set, the error banner takes focus, progress is announced politely, the editor closes on Escape, all icons are `aria-hidden` next to a text label.

### Priority actions
1. **Add a visible focus ring** (`focus-visible:ring-2 ring-ink/40 ring-offset-2`) to buttons, inputs, chips, the switch and the accordion summary.
2. ~~Extract a `Button` component~~ Done: `components/ui/Button.tsx`. Chips, the scope toggle, the Interactive switch and the Download segments are still hand-styled.
3. **Finish the radius migration:** change the remaining `rounded-lg`, `rounded-xl` and plain `rounded` to the pill / 3xl / 2xl set, and make the "default" tag at least `text-xs`.
4. Make amber and red real tokens (`--warn`, `--error`) so they can change in one place.
5. Pick one disabled opacity (`50`) and two control heights.
