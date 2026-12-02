<!-- ROLE: shared (cross-pipeline consultant affordance). Canonical definition of the auto-open-in-browser behaviour and its path allowlist — referenced by path, never restated. Implemented by framework/tools/open-artifact.cjs, run from framework/skills/verify-artifact-write.md step 4 and from font-embed.cjs inject. -->

# Artefact preview (auto-open in the default browser)

**Purpose.** Canonical rule for opening a freshly-written HTML artefact in the consultant's default browser **as soon as it passes verification — before the accept gate**, so the artefact is already on screen when the gate appears. Reviewing a wireframe set, a design system, or an analysis no longer requires an alt-tab-and-navigate round trip on every gate; the consultant reads the artefact, then switches back and answers.

## Mechanism — one step in `verify-artifact-write`

The open is **step 4 (*Preview*) of `framework/skills/verify-artifact-write.md`**: on every `.html` `pass`, the verifying agent runs

```
node framework/tools/open-artifact.cjs --open <path>
```

and the helper prints `OPENED <path>` or `SKIPPED <path> (<reason>)` on stdout, exiting 0 either way. The helper owns every decision (allowlist, size floor, unfilled fonts, opt-out); callers never pre-filter.

**Why verify, and not the artefact's own write.** `verify-artifact-write` runs after **every** artefact write, however the bytes were produced — a `Write`, a scratchpad render script (`python render.py …`, `node build.cjs …`), or a `cp` from the scratchpad. Renders rarely go through `Write`: across the Sep–Nov 2026 session logs, 2 of 55 analysis/review runs wrote their final HTML with `Write`, while 43 of 47 runs that produced one ran the verify step on it. The retired predecessor — a `PostToolUse` hook on `Write` — therefore almost never fired.

**Why the result is printed to stdout.** The agent must *see* that the tab was opened. A hook's output never reached the model, so agents that had been told the artefact "opened in your browser" opened it themselves (`Start-Process`) in ~40% of runs — and when the hook had fired too, the consultant got two tabs. `/design-system`'s `inject`, which already printed `opened` where the agent could read it, drew a manual open in 3 of ~40 runs. Verify step 4 also forbids any other way of opening the artefact.

**Design-system files open at `inject`, not at verify.** `/design-system` writes its file with an unfilled `brand-font-faces` block, verifies it, and fills it a few tool calls later. The render tool (`design-system-render.cjs`, which also fills the catalogue and standards) never opens anything; the faces are filled by `font-embed.cjs inject` (step-06), which is still the open point. A file opened at verify time would show its brand specimens in the system font, so `--open` **skips** a file that still holds the `/* BRAND_FONT_FACES */` marker, and `inject` opens the file once it has filled it (`openIfAllowed` in `open-artifact.cjs` — same allowlist, opt-out and launch). One tab per render: `inject` refuses an already-filled file, so it cannot open the same render twice.

**No dedupe state.** Verify returns `pass` once per render, and the preview runs only on `pass`: a silent retry (step 2a) opens once, after the retry passes; a doctype-first failure (step 2b) never opens the malformed file — only the caller's re-render, on its own `pass`. A `Revise` loop re-renders different bytes and opens a fresh tab, which is what the consultant needs to see. A `file://` page cannot reuse an existing tab.

**No restart, no wiring.** The helper and the skill both live in `framework/` and travel with the tree; nothing is registered in `.claude/settings.json`, so a workspace copy has the affordance as soon as it has the files. The helper's `--open` call is pre-allowed in `.claude/settings.json > permissions.allow` so it never prompts.

**Retired hook, stale workspaces.** A workspace whose `.claude/settings.json` still registers the old `PostToolUse:Write` hook (`node framework/tools/open-artifact.cjs`, no flag) is harmless with the current helper: invoked with no recognised flag it reads nothing, prints nothing and exits 0. Delete the stale `hooks.PostToolUse` group when convenient.

## Path allowlist (canonical)

Repo-relative, forward-slashed. **Allowlist-only** — anything unmatched is skipped, so there is no deny list to keep in sync.

```
^generated-docs/analyse-requirements/[^/]+/[^/]+\.html$
^generated-docs/analyse-inputs/[^/]+/[^/]+\.html$
^generated-docs/review-requirements/[^/]+/[^/]+\.html$
^generated-docs/review-inputs/[^/]+/[^/]+\.html$
^generated-docs/design-system/design-system\.html$
^generated-docs/design-system/\.workspace/review\.html$
^wireframes/[^/]+/index\.html$
```

| Pipeline | Opens | Tabs per run |
|---|---|---|
| `/analyse-requirement` | the methodology artefact | 1 |
| `/analyse-inputs` | the methodology artefact | 1 |
| `/review-requirement` | the methodology artefact | 1 |
| `/review-inputs` | the methodology artefact | 1 |
| `/design-system` | `design-system.html` (every mode the run wrote, behind the Light/Dark switch); when two palettes are offered, first `.workspace/review.html` (the option-tab review file), then the final file after the pick | 1 (2 on an options run) |
| `/wireframe` | `index.html` only | 1 |

**Deliberate exclusions** — each is a decision, not an oversight:

- **`wireframes/<slug>/<variant>/screen-NN-*.html`** — three path segments, so the `wireframes/` pattern cannot match. `index.html` is the comparator's intended entry point (§1 scope details, §2 side-by-side screen-link columns, §3 variant cards, §4 trade-off matrix), and each screen link opens the real wireframe in a new tab on click. Opening the screens up front would be 10–25 tabs per run and would bypass the navigation the comparator exists to provide.
- **`generated-docs/design-system/.workspace/**`** — an extra segment; the transient styler workspace never matches, **except** `.workspace/review.html`, the palette-option review file: the consultant must see both options before answering step-07's palette question, and they are written to `.workspace/` precisely so an abandoned run never leaves a two-palette file where `/prototype` reads. Everything else in `.workspace/` (JSON scratch, `options.json`) stays excluded.
- **`generated-docs/design-system/design-system-(light|dark).html`** — the previous per-mode format, no longer authored (the next final render retires them). Not opened: the one `design-system.html` holds both modes.
- **`prototypes/**`** — `/prototype` produces a Next.js app served by `npm run dev`, not a `file://` artefact. Previewing it needs a dev-server-and-navigate affordance, which is out of scope here.
- **`framework/**`, `template/**`, `documentation/**`** — templates and inputs are not run outputs.
- **Non-`.html` artefacts** (`*.sidecar.json`, `_drift.json`, `manifest.json`, `variant-position.json`, `scope.json`) and the markdown-artefact pipelines (`/requirements`, `/generate-prd`, `/export-requirements`, `/resolve-review`) — nothing to open in a browser. Verify step 4 runs only on `.html` paths.

## Failure semantics — non-fatal, and no `RF-NN`

Every path exits 0. A missing file, an absent browser association, or a launch error is reported as `SKIPPED … (<reason>)` and the pipeline proceeds untouched; the consultant opens the artefact manually, exactly as before this affordance existed.

**A failed preview is not a refusal and deliberately has no predicate in `framework/shared/refusal-registry.md`.** That registry's severities are `pause` (halt and offer a bounded choice set) and `hard` (halt and fail handback); a viewer that did not launch warrants neither, and minting an `RF-NN` would give a convenience affordance pipeline-halting semantics. The precedent for a component that surfaces no refusal at all is `framework/skills/render-visual-to-raster.md > Refusal handling`.

Consequently, **consultant-facing prose must never assert that a tab exists.** The correct phrasing names the path as a fallback:

> Opened in your browser — if it didn't open, open `<path>` via `file://`.

In a gate summary the sentence is fixed, and is used **verbatim** immediately before the gate's closing question:

> `Opened in your browser (if not, open it via `file://`). `

**This is an obligation, not a convention.** It is enforced as rule 13 of `framework/shared/output-readability.md` (whose Scope table already binds *every consultant-facing question, batch, and gate summary*), and every gate-bearing artefact agent carries it. The reason is diagnostic: a gate that names the preview turns a preview that did not happen into a same-day report. The sentence is **not** an instruction to the agent to open anything — verify step 4 has already done it.

## Opt-out

Set `REQGEN_NO_AUTO_OPEN` to any value other than empty / `0` / `false`. The helper reports `SKIPPED … (REQGEN_NO_AUTO_OPEN is set)` and launches nothing. Set it in `.claude/settings.json > env` to disable the affordance for the workspace, or in the shell environment for one session.

## Platform

- **Windows** — `rundll32.exe url.dll,FileProtocolHandler <file-url>`. Chosen over `cmd /c start "" "<path>"`: no shell, so no quoting or metacharacter hazard, and the path is percent-encoded via `pathToFileURL`. The child is detached, so it survives the Bash/PowerShell tool call that spawned it (the same launch `inject` has always used).
- **macOS** — `open <path>` · **Linux** — `xdg-open <path>`. Present but untested, consistent with the workspace's Windows/PowerShell-first posture.

## Testing

- `node framework/tools/open-artifact.cjs --dry-run <repo-relative-path> [...]` prints `OPEN <path>` or `SKIP <path> (<reason>)` per argument without touching disk or launching anything. Use it to verify allowlist changes.
- `node --test framework/tools/open-artifact.test.cjs` covers the open/skip decisions with a stub launcher (no browser opens), the stdout result line, and the no-op behaviour of a stale hook invocation.

## Referenced by

`framework/skills/verify-artifact-write.md` (step 4 — the call site), `framework/tools/font-embed.cjs` (`inject`), `docs/maintenance.md`, `docs/architecture.md`, `framework/dependency-graphs.md`, `framework/shared/output-readability.md` (rule 13). The allowlist and the failure semantics are defined **here only** (canonical-source rule); callers reference this file, they do not restate it.
