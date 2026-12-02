---
description: Run the design-system styler (brand references → design tokens) end-to-end.
---

Launch the design-system orchestrator at `framework/orchestrators/design-system-orch.md`.

Follow the orchestrator exactly — run the single agent in the prescribed foreground:

1. `framework/agents/design-system-styler.md` — wait for the design-system document to be accepted.

Honour the startup gate (overwrite / keep / cancel) and the handback gate defined in the orchestrator. Do not perform any task that is not listed in the orchestrator. The agent is stand-alone — it does not read `generated-docs/requirements/`, `framework/state/`, or `framework/shared/`.

**Colour modes.** After extraction, step-05b asks which colour mode(s) to ship — **light only / dark only / both** — and names the scheme it actually found, because a reference URL ships a dark palette as readily as a light one. Whichever scheme was extracted is the **hue source**; the other mode is *derived* from the same brand hues, never separately extracted. The hue-source file is always written (it is the grounded record and the derivation seed) alongside whatever was asked for, and it carries `meta.primary: true` — so asking for one mode against a site in the other scheme legitimately produces two files, and the run says so.

**Colour choices.** Colour roles are assigned by a deterministic helper (`framework/tools/colour-tokens.cjs`): red / orange / amber are reserved for error and warning, so they never become a primary, secondary or accent colour, in either mode. A red brand shows through the identity-only `brand` token (header strip, brand mark). When the brand's own colours cannot fill the primary role and the site also uses a non-reserved colour sparingly, two palettes are offered: step-06 writes one Option 1 / Option 2 review file to `generated-docs/design-system/.workspace/review.html`, and step-07 asks which one to keep. The real file is written only after the pick. An interrupted run is resumable at that question: the next `/design-system` offers *Resume at palette choice*, and the accepted design system stays untouched until a palette is picked.

The final artefact is `generated-docs/design-system/design-system.html` — one self-contained HTML file. When both modes were chosen it holds both, behind a Light/Dark switch in the top bar that opens at the viewer's OS mode. It carries one embedded `<script type="application/json" id="design-tokens-<mode>">` block per mode (LLM-readable) and visual sections (swatches, type specimens, shadow / motion / contrast pairs) for consultant review via `file://`. The previous per-mode `design-system-light.html` / `design-system-dark.html` files are retired by the next final render.
