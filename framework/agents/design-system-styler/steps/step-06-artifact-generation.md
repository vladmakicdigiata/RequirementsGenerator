---
name: step-06-artifact-generation
description: 'Render the one design-system.html holding every mode in files_to_write: build each mode''s design-tokens object, write them to .workspace/render-in.json, run design-system-render.cjs once (it renders the page — both modes behind a Light/Dark switch when both were chosen — fills the catalogue + standards, checks and writes), verify the write, then fill the brand faces (font-embed.cjs).'
# Variables referenced (inherited from agent):
# prompt_artifact_generation: 'framework/agents/design-system-styler/prompt-templates/artifact-generation.md'
# render_tool: 'framework/tools/design-system-render.cjs'
# (the template, the component catalogue, the standards appendix and the font-rule data files are read by the render tool, not by this step)
# render_input: 'generated-docs/design-system/.workspace/render-in.json'
# output_path: 'generated-docs/design-system/design-system.html'
# review_path: 'generated-docs/design-system/.workspace/review.html'
# previous_format: 'generated-docs/design-system/design-system-light.html', 'generated-docs/design-system/design-system-dark.html' (retired by §D.3)
---

# Step 6: Generate the Artefact

## 0. Read inputs

Read `framework/agents/design-system-styler/prompt-templates/artifact-generation.md` — what goes into each design-tokens object (§3) and its provenance rules (§4).

**Do not read** `framework/assets/template-design-system.html`, the component catalogue (`data/component-catalogue.md`), the standards appendix (`framework/assets/design-system-standards.html`), `data/font-rules.md` or `data/font-availability-rules.md`. `framework/tools/design-system-render.cjs` (a render tool — `docs/maintenance.md` → *New deterministic render step*) reads all of them, renders the page and checks the input against them. **This step never writes HTML.**

**Inputs (in-memory after step-05b):**

- The **hue-source token set** — 12 colours (incl. the identity-only `brand`; status colours are the helper's house set), 15 typography, 7 effects — in `{{hue_source_mode}}`'s scheme.
- The **other-mode token set**, if `{{derived_mode_requested}}` — the same 34 tokens in the opposite mode. Derived: its colours other than `brand` and its 3 shadows carry `derived: …` source strings. Extracted (`{{hue_source}} == extracted-both`): its colours carry the alt-scheme selectors. Its 19 shared tokens (and `brand`) are copied verbatim.
- `{{palettes}}` — the helper's per-palette, per-mode `{ colours, on_colours, contrast, fills, adjustments }` (step-05b §G). **Every colour value comes from `{{palettes}}`.** Palette `default` when `{{palette_options}}` is null; otherwise `neutral` and `site_colour` (rendering both is §F, a review render).
- `{{palette_option}}` — `null`, or the option the consultant picked in step-07 (`neutral` | `site-colour`); a final render uses only that palette.
- **Mode state:** `{{files_to_write}}`, `{{hue_source_mode}}`, `{{mode_choice}}`, `{{hue_source}}`, `{{primary_mode}}`, `{{extracted_scheme}}`
- `{{extraction_status}}`, `{{extraction_date}}`, `{{references}}` (final statuses), `{{lead_url}}`, `{{css_source_type}}`, `{{css_source_url}}`
- `{{brand_fonts}}` — the loadable-font contract assembled in step-05b §G. Mode-invariant: the same object goes into both modes' token sets.

## 0-bis. Render Loop

**Review render or final render?** If `{{palette_options}}` is non-null **and** `{{palette_option}}` is still `null` (the consultant has not picked yet), this pass is a **review render**: §A–§C with **both** palettes, then §F instead of §D/§E, then `options.json` (§F.3), then step-07, which asks the palette question. Otherwise (one palette, or the pick is made) this pass is a **final render**: the palette is `default`, or the picked one (`neutral` / `site_colour`), and §A–§E run exactly as below. The real output paths are written **only** by a final render, so an abandoned options run never leaves a two-palette file where `/prototype` reads and never overwrites the last accepted design system.

Every section runs once per pass and covers every mode: the render tool writes **one** file holding every mode in `{{files_to_write}}` (two modes get the OS-default Light/Dark switch; the rules are in the template header's MODES section). The tool orders the modes itself — hue-source first in what it prints, light first on the page — so this step never loops over modes.

## A. Build the Design-Tokens Objects

For each mode in `{{files_to_write}}` — and on a review render, for each of the two palettes — build the design-tokens object per `artifact-generation.md` §3, with `prov` / `source` per §4. Four top-level keys: `meta`, `colours`, `typography`, `effects`. **Do not build `contrast`** — the render tool computes the four pairs from the colour hexes and adds them. `meta.palette_option` is `null` for `default`, `"neutral"` for `neutral`, `"site-colour"` for `site_colour`.

The artefact is generated even when `{{extraction_status}}` ≠ `"success"` (a PDF reference was used instead). The JSON `meta.extraction_status` field records *why* the URL path didn't yield extracted values, and `meta.references` records every reference's status.

## B. Write `render-in.json`

Write `generated-docs/design-system/.workspace/render-in.json` (single `Write`, then `framework/skills/verify-artifact-write.md`, `expected_min_bytes = 512`):

```json
{
  "version": 1,
  "generated_at": "<ISO date>",
  "hue_source_mode": "{{hue_source_mode}}",
  "files_to_write": {{files_to_write}},
  "palettes": {
    "<palette>": {
      "<mode>": { "tokens": { <the §A object> }, "adjustments": [ <{{palettes}}.<palette>.<mode>.adjustments lines, verbatim> ] }
    }
  }
}
```

- A final render has exactly **one** palette key: `default`, or the picked `neutral` / `site_colour`.
- A review render has exactly `neutral` and `site_colour`.
- Every palette carries every mode in `{{files_to_write}}`.
- `adjustments` is the helper's list for that palette and mode, unchanged (`[]` when it made none). The tool joins it with `; ` for the page and for the JSON's `contrast.adjustments`.

## C. Self-Check (what the tool cannot see)

Confirm the two things the tool cannot prove on its own — the first before §D, the second on the first render's output:

- Every `colours.<token>.hex` is copied from `{{palettes}}.<palette>.<mode>.colours` — the helper's output (`.workspace/measure-*` / `derive-*-out.json`) for that palette and mode. The helper is the only source of colour values; that is what guarantees no `primary` / `secondary` / `accent` sits in the reserved zone.
- Every `param` the tool prints in `unlisted_google_native` (§D) — a `google-native` entry that is **not** in `data/font-availability-rules.md` §4.1 — has `evidence` recording first-hand verification this run: a `fonts.googleapis.com` href on the source page (E1) or a successful probe (E3). The tool cannot judge this because `evidence` is free text; it checks a `substituted` / `unverified` `param` against §4.1 itself. An empty list needs nothing. A failure is a hard halt (`RF-04`) — do not repair the record.

Everything else step-06 used to assert is **asserted by `design-system-render.cjs`** (`checkInput` on the input, then `checkInjected` on the finished page): placeholder coverage, JSON validity and shape, the 12 / 15 / 7 token keys, hex format, the closed `prov` set, status colours (`HOUSE_STATUS` on a non-derived token set, `derived: <mode> variant of` on a derived one), `meta` enums and `primary`, `palette_option` against its palette, references, no `data:` URI, every brand-family and availability rule except the evidence one above, the font links (and no other external resource in the page), the derived set's `source` prefixes, and the mode-invariant tokens being identical across the two modes. A failure is exit 2 in §D.

## D. Render and Write

1. Ensure the output directory exists: `Bash mkdir -p generated-docs/design-system`.
2. Run:

   ```
   node framework/tools/design-system-render.cjs render --in generated-docs/design-system/.workspace/render-in.json --out generated-docs/design-system/design-system.html
   ```

   - Exit 2 → the tool failed closed: it printed one `design-system-render render: <reason>` line on stderr and **wrote nothing**, so the previous accepted file (if any) is still in place. Halt per `framework/shared/refusal-registry.md > RF-04`, quoting the stderr line. **Do not repair the input to get past the check** — a brand-family or availability failure means the fault is upstream (step-05 §4b / step-05b §B.2); do not substitute a family, and do not downgrade a `substituted` entry to `unverified`.
   - Exit 0 → it prints `{ sha256, bytes, modes, families, unlisted_google_native }`. `modes` must hold exactly the modes in `{{files_to_write}}` (compare as sets — the tool always prints `{{hue_source_mode}}` first, whatever order `{{files_to_write}}` is in), with `{{hue_source_mode}}` first; otherwise halt with `RF-04`. Store the `sha256` as `{{expected_sha256}}`. Run §C's second check on `unlisted_google_native`.
3. **On this run's first successful final render only:** retire the previous format — `Bash rm -f generated-docs/design-system/design-system-light.html generated-docs/design-system/design-system-dark.html` (a no-op when neither exists). The orchestrator's Reset never deletes an accepted design system, so this is the one point where the previous one is retired — after a palette pick, never before. (The render above already replaced any earlier `design-system.html` in place.)
4. Store `{{artifact_written}} = true`.

## E. Verify the Write

Invoke `framework/skills/verify-artifact-write.md` with:

- `path = "generated-docs/design-system/design-system.html"`
- `expected_sha256 = {{expected_sha256}}` — the tool's printed hash of the bytes it re-read from disk
- `expected_min_bytes = 14000`. The file is now the finished page minus the brand faces, so this floor only catches an empty or near-empty write. (Not raised yet: no real post-render size has been measured, and a floor set by guess risks false `RF-04` halts.)

A retry means **re-running the §D command**, never a `Write` (the same rule as the completeness-reviewer's render step). If the skill returns `pass`, fill the brand faces — the file carries the empty marker block:

```
node framework/tools/font-embed.cjs inject --html generated-docs/design-system/design-system.html --css generated-docs/design-system/.workspace/font-faces.css
```

- Exit ≠ 0 → halt per `framework/shared/refusal-registry.md > RF-04` (the file on disk is not the artefact this step claims to have written).
- Record the printed `sha256` / `bytes` as the file's **final** values; the render tool's hash is superseded. Font-embed's inject stays the last mutation, because it opens the file.

Post-inject checks (Bash `grep -c` / the printed `bytes`, never a `Read` of the file):

- the marker `/* BRAND_FONT_FACES */` no longer appears;
- font-embed's `bytes` ≥ the **render tool's** printed `bytes` + `meta.brand_fonts.embedded_bytes`.

Any failing → `RF-04` halt.

Font-embed's `inject` opens the filled file in the consultant's browser (printed `opened`; `framework/shared/artifact-preview.md`), so the first view already shows the components, the standards and the embedded faces — at the OS colour mode, with the switch in the top bar when the file holds both modes. `opened: null` is not a failure — the preview is best-effort.

Then advance to step-07.

If the skill returns `RF-04 trigger`, halt per the refusal-registry surface — the agent does not write a `completed` event for itself, the orchestrator surfaces the refusal, and the consultant resolves the underlying filesystem issue before re-running.

## F. Review Render (two palettes offered, no pick yet)

Runs instead of §D/§E when §0-bis selects a review render. `render-in.json` (§B) holds both palettes, each with every mode in `{{files_to_write}}`.

1. Run the render tool once with `--review`:

   ```
   node framework/tools/design-system-render.cjs render --in generated-docs/design-system/.workspace/render-in.json --out generated-docs/design-system/.workspace/review.html --review
   ```

   It renders both palettes and every mode into one file — the Option 1 / Option 2 tab bar plus, on a two-mode run, the Light/Dark switch (up to 4 states), both hexes on the primary / secondary / accent swatches, one JSON block per mode holding the neutral palette with `meta.palette_option: null` — and fails closed if the two palettes differ anywhere outside primary, secondary and accent (and their adjustment lines). The rules are in the template header's REVIEW RENDER section. Exit 2 → `RF-04`, as in §D; exit 0 → `modes` must hold exactly the modes in `{{files_to_write}}`, `{{hue_source_mode}}` first, as in §D.
2. Verify and fill as in §E, with `path` set to the review file and its own printed `sha256`, then `font-embed.cjs inject --html` on the review file, and §E's post-inject checks. `RF-04` → halt; unlike §E, a failed inject leaves the review file in place — nothing downstream reads it, it is never previewed unfilled, and `.workspace` is scratch. Font-embed's `inject` opens the review file in the consultant's browser once it is filled (allowlisted in `framework/shared/artifact-preview.md`).

### F.3 `options.json` — the resume record

After the review file is written and verified, write `generated-docs/design-system/.workspace/options.json` (single `Write`, then `verify-artifact-write`, `expected_min_bytes = 512`). It holds everything a **final render** needs, so step-07 can collapse — now or after a resume — without re-extracting (the embedded faces stay in `.workspace/font-faces.css` beside it, which a resume reuses as is):

```json
{
  "version": 1,
  "references": [ { "kind": "url", "ref": "…", "status": "used" } ], "files_to_write": ["light", "dark"],
  "hue_source_mode": "light", "hue_source": "extracted-light", "mode_choice": "both",
  "palettes": {
    "neutral":     { "<mode>": { "tokens": { <the §A object for that mode, meta.palette_option = "neutral"> }, "on_colours": { … }, "adjustments": [ … ] } },
    "site_colour": { "<mode>": { "tokens": { … meta.palette_option = "site-colour" … }, "on_colours": { … }, "adjustments": [ … ] } }
  },
  "shared": { "assign_decisions": [ … ], "brand": "#…", "extraction_method": "…",
              "font_rejected_heading": null, "font_rejected_body": null, "brand_fonts": { … },
              "attribution": { "extraction_status": "…", "lead_url": "…" } },
  "review_files": ["generated-docs/design-system/.workspace/review.html"]
}
```

`tokens` is exactly the §A object for that mode and palette. **A final render after a resume** (step-07 §A-0) takes the chosen palette's entry for each mode — `tokens` verbatim and `adjustments` — into a one-palette `render-in.json` (§B; the palette key is `neutral` or `site_colour`), then runs §D–§E (one render, every mode). (`on_colours` is kept for the record; the render tool recomputes the on-colours and ignores the key.) `options.json` is read only by step-07 and the orchestrator's resume gate — never by any other pipeline — and is deleted with the rest of `.workspace/` on accept.

---

**Next:** Read fully and follow `step-07-handback.md`.
