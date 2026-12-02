# Artifact Generation — Prompt Template

**Purpose:** What the model builds for step-06: one **design-tokens object** per mode (and per palette), which step-06 writes into `.workspace/render-in.json`. The page itself is rendered by `framework/tools/design-system-render.cjs`: every placeholder of `framework/assets/template-design-system.html`, the on-colours, the four contrast pairs, the component catalogue and the standards appendix. The rendering rules live in the template's header comment (**RENDER RULES**), which the tool implements. **The model never reads the template and never writes HTML.**

**Usage:** Read this file using the Read tool. Apply §3 and §4 to the in-memory results: the completed per-mode token sets from step-05b, `{{palettes}}`, `{{extraction_status}}`, the mode state (`{{mode_choice}}`, `{{extracted_scheme}}`, `{{hue_source_mode}}`, `{{files_to_write}}`, `{{primary_mode}}`), plus the brand references (`{{references}}`, with final statuses, and `{{lead_url}}`).

---

## 1. Output File

Every written mode goes into **one** file: `generated-docs/design-system/design-system.html`. A one-mode run gets one token set and no switch; a two-mode run gets both token sets and a Light ↔ Dark switch in the brand bar that opens at the viewer's OS mode (template header: MODES). Which modes are written is decided in step-05b: **every mode the consultant asked for, plus the hue-source mode always** (`{{files_to_write}}`). The per-mode `design-system-light.html` / `design-system-dark.html` files are the previous format, retired by step-06 §D.3.

The **hue source** is the mode whose palette is grounded in the brand references — whichever scheme the references' `background` puts it in, dark as readily as light — or light when no reference declared a background (`declared-light`). The other mode is **derived** from it per `framework/agents/design-system-styler/data/cross-mode-derivation-rules.md` and is **never presented as extracted**.

The file carries each mode's token set twice: a `<script type="application/json" id="design-tokens-<mode>">` block per mode, light first (machine encoding; downstream tools `JSON.parse` it), and the visual sections (human encoding). The tool renders both from the object you build in §3, so they always agree.

---

## 2. Rendering Is the Tool's Job

`node framework/tools/design-system-render.cjs render --in <render-in.json> --out <path>` (step-06 §D; one render writes every mode) fills the whole page from `render-in.json`: the attribution paragraph, the swatches, the typography / shadow / motion specimens, the font links and the render note, the palette custom properties and their measured on-colours, the four contrast pairs (computed from the colour hexes), the adjustments line, the review render's tab bar, and — in the same process — the component catalogue and the standards appendix. It checks the input (the script-checkable part of the old step-06 §C) and fails closed: on any failure it exits 2, prints one `design-system-render render: <reason>` line and writes nothing. Its rules are canonical in the template header; do not restate or re-apply them here.

What stays with the model is the content of the tokens object: the right values, the right `prov` markers and the right `source` strings (§3, §4).

---

## 3. Build the Design-Tokens Object

For each mode in `{{files_to_write}}` (and, on a review render, each palette), build an object with **four** top-level keys. The tool adds the fifth, `contrast`, itself: it computes the four pairs from the colour hexes and joins the helper's `adjustments` lines (step-06 §B). Never write `contrast` yourself — any you write is replaced.

```json
{
  "meta": {
    "references": {{references}},
    "extraction_date": "{{extraction_date}}",
    "extraction_status": "{{extraction_status}}",
    "css_source_type": "{{css_source_type_or_null}}",
    "css_source_url": "{{css_source_url_or_null}}",
    "mode": "{{mode}}",
    "mode_choice": "{{mode_choice}}",
    "hue_source": "{{hue_source}}",
    "primary": {{primary}},
    "palette_option": {{palette_option_or_null}},
    "brand_fonts": {{brand_fonts}}
  },
  "colours": { ... 12 entries (incl. brand) ... },
  "typography": { ... 15 entries ... },
  "effects": { ... 7 entries ... }
}
```

- `meta.references`: the brand references, in the order the consultant gave them — `[{ "kind": "url" | "pdf", "ref": "<url or documentation/… path>", "status": "used" | "failed — <reason>" | "skipped — <reason>" }]`, copied from `{{references}}` with final statuses. Never empty, and at least one entry is `used` (a run with none stops at `RF-14` before this step).
- `meta.extraction_date`: ISO date (e.g. `2026-05-04`).
- `meta.extraction_status`: the lead URL's capture — one of `success | not_applicable | fetch_failed | no_css | css_fetch_failed | insufficient_data | workspace_read_failed | playwright_unavailable` (`not_applicable` = no URL references were given). Still write the artefact on any other status when a PDF reference was used — the status records *why* the URL path didn't yield extracted values.
- `meta.css_source_type`, `meta.css_source_url`: present on the Playwright path, `null` otherwise.
- `meta.mode`: the colour mode **this token set** describes — `light` or `dark`; it equals its block's id suffix.
- `meta.mode_choice`: what the consultant selected at step-05b — one of `light-only | dark-only | both`. The **same value in every token set**.
- `meta.hue_source`: which palette is grounded, and how — one of `extracted-light` (the URL shipped a light scheme), `extracted-dark` (the URL shipped a dark scheme), `extracted-both` (the site ships its own other scheme too, so neither token set is derived), or `declared-light` (no reference declared a background, so the light palette is the hue source — a default for missing evidence, not "light is authoritative"). The **same value in every token set**.
- `meta.palette_option`: matches the palette the object belongs to — `null` for `default`, `"neutral"` for `neutral`, `"site-colour"` for `site_colour`. (A review render's JSON block shows `null` regardless; the tool sets that.)
- `meta.primary`: a JSON **boolean** (not a string). `true` in exactly one token set — **the hue-source mode's**, because that palette is the one grounded in the real brand; the derived mode is `false`. Derive it as `mode == hue_source_mode`. When only one file is written it is necessarily `true`.
- `meta.brand_fonts`: the loadable-font contract assembled in step-05b §G — a `families` array of exactly two entries (`heading`, then `body`, each with a `delivery`), a deduped `links` array for the `link`-delivery families, and `embedded_bytes`. Emit `{{brand_fonts}}` as the object it already is; **do not rebuild or reorder it**. Its `status` values (`google-native | substituted | unverified`) are an *availability* enum, **not** a third `prov` marker — the `prov` set stays closed at two. Because typography is mode-invariant, this object is byte-identical in both token sets. Canonical field definitions: `data/font-availability-rules.md` §6.2.

Note that `meta.mode` varies per token set while `mode_choice`, `hue_source` and `brand_fonts` do not; `primary` is the join between them. The token counts are 12 / 15 / 7 (34; `brand` is the 12th colour), and each emitted token set's five top-level keys (`meta`, `colours`, `typography`, `effects`, `contrast`) are unchanged, so existing downstream parsers of the `design-tokens` block keep working.

Each colour / typography / effects entry has the shape `{"hex" | "value": "...", "prov": "extracted|system-derived", "source": "..."}`. The full key list is documented in the template's JSON SHAPE comment block. Colour hexes are `#RRGGBB`, uppercase, copied from the helper output in `{{palettes}}` — the helper is the only source of colour values.

Token values (hex codes, CSS lengths, font stacks, shadow declarations) must not contain `"`, `<` or `>` — the tool fails closed on one. `source` strings may contain any character; the tool escapes them.

---

## 4. Provenance Tagging Rules

For every token in the doc:

- If the in-memory token came from a brand reference (step-05), tag it `extracted`. JSON `source` = the reference: `<url> <selector or custom property>` for a page, `<file>.pdf p.N: "<as written>"` for a PDF brand guide.
- If a fixed rule produced it (step-05b), tag it `system-derived`. JSON `source` = the rule: `house default` (sizes, line heights, shadows, motion), `HOUSE_STATUS` (status colours), `neutral ladder` (a neutral the references did not give), `cascade fallback — <decisions line>` (a helper-filled role), or `interim font fallback`.
- If the token is a **cross-mode derived** colour or shadow in the derived set (step-05b §F), tag it `system-derived`. JSON `source` = `derived: <target-mode> variant of <source-mode> <token> (<source-hex>)` — e.g. `derived: light variant of dark primary (#7AA2F7)`. This includes the four status colours: in a derived set they carry `derived: …`, not `HOUSE_STATUS`.
- The derived set's **19 shared tokens** (15 typography + 3 transitions + easing) keep the hue-source set's markers and source strings **verbatim** — they were not re-derived, so their provenance does not change.
- Never leave a `prov` value empty. **Never invent a third marker** — a derived value is `system-derived`, because it was not read from a reference. There is no `derived-from-mode` marker and no `consultant-specified` marker; the `source` string carries the detail, the marker set stays at two.
- For status colours (success/warning/error/info), `prov` is **always** `system-derived` — they are the helper's fixed house set, never extracted. Their `source` is `HOUSE_STATUS` on every token set except a derived one (see above).
- `brand` keeps the `prov` / `source` step-05b §C gave it (`extracted` — a PDF's declared brand, or the lead URL's area-weighted capture) in **both** token sets — it is mode-invariant, so the other-mode set copies it verbatim rather than tagging it `derived:`.

Source-context examples (the JSON `source` field; the tool shows the same string in the visual sections):

- `--brand-primary in :root` (CSS custom property)
- `.btn background-color` (class declaration)
- `body color` (element selector)
- `brand-guide.pdf p.4: "RGB 202 43 61"` (a PDF brand guide's declared colour; tag `extracted`)
- `cascade fallback — secondary = #605150: brand-tinted neutral` (a helper fallback; tag `system-derived`)
- `house default` (sizes, line heights, shadows, motion; tag `system-derived`)
- `neutral ladder` (a neutral no reference gave; tag `system-derived`)
- `HOUSE_STATUS` (status colours; tag `system-derived`)
- `derived: dark variant of light background (#FFFFFF)` (cross-mode derivation)
- `derived: light variant of dark shadow_md (0 4px 6px rgba(0,0,0,0.32))` (cross-mode derivation)
