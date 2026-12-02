# Component Catalogue

**Role:** Data file consumed by `framework/tools/design-system-blocks.cjs` (`injectBlocks`, called in-process by `framework/tools/design-system-render.cjs`, which `framework/agents/design-system-styler/steps/step-06-artifact-generation.md` §D runs) to populate the **Components** section of `generated-docs/design-system/design-system.html` (the section is rendered once and is mode-free — it serves every colour mode the file holds).

**Why this file exists:** the component visualisation section is the single most-edited piece of the design-system artefact — consultants will routinely tune which components render, what their visuals look like, and which states are shown. Keeping everything component-related in one file means a single edit touches one place.

## How the styler consumes this file

`framework/tools/design-system-blocks.cjs` reads this file once the render tool has filled every other placeholder (step-06 itself never reads it), then does the steps below. This file is canonical; the tool implements it — change both together.

1. Parses the **Render order** list below — components whose slug is *commented out* (a line beginning with `<!--` inside the list, or a leading `#` before the bullet) are skipped.
2. Concatenates the single **Component CSS** block (one fenced `css` block) into a substitution buffer.
3. For each enabled component family, in render order, extracts the family's two fenced `html` blocks — **Live demo** then **States matrix** — and the family's optional **family script** (one `js` fence after the states matrix), wraps each pair in the standard `<div class="cv-family">` wrapper with the family title + note — the wrapper also carries `id="cv-family-<slug>"` and ends with a Back to top link — and appends them to a specimens buffer.
4. Before step 5, applies the neutral-ink rewrite described under **Neutral ink rewrite** below (every render, every mode).
5. Token-substitutes both buffers: for every reference of the form `{{typography.<token>.value}}` or `{{effects.<token>.value}}`, substitutes the actual value from the file's first `design-tokens-<mode>` JSON block (typography and motion are identical across modes). The three shadow references `{{effects.shadow_sm|shadow_md|shadow_lg.value}}` are the exception: they become `var(--e-shadow-sm|md|lg)`, which the render tool declares per mode, because shadows differ between modes. No other substitution semantics — just literal string replacement. **Colours are never substituted into the catalogue:** every colour is a `var(--c-<token>)` reference and every label on a fill is a `var(--on-<fill>)` reference, resolved by the template's `{{THEME_VARS}}` block (the render tool builds it from the helper's colours and measured on-colours, once per mode). That is what lets one file switch between two modes, and a review file between two palettes, without rendering the catalogue twice.
6. Substitutes the CSS buffer into the template's `{{COMPONENT_STYLES}}` placeholder and the specimens buffer into `{{COMPONENT_SPECIMENS}}`, then appends each family script, unsubstituted, after the last family. The tool also fills the brand bar's `<!-- COMPONENT_MENU -->` marker with one link per enabled family.

## Neutral ink rewrite

The constants in this catalogue are authored **black-based** — borders, hover/active tints, focus rings, the table's header and zebra fills, and the switch's off-state track are all `rgba(0,0,0,<alpha>)`. On a light surface they read as subtle darkening; on a dark surface they are invisible, so on dark they must be white instead.

The tool applies exactly one mechanical replacement to both buffers, on every render:

> every `rgba(0,0,0,` is rewritten to `rgba(var(--cv-ink),`; `--cv-ink` is `0,0,0` in light and `255,255,255` in dark, declared per mode by the render tool — **same alpha, nothing else changed**.

So one copy of the component CSS serves both modes: the neutral flips when the mode's vars flip.

There is one exemption: the modal's scrim (`.cv-modal-window::backdrop`) must dim the page in both modes — a white scrim on dark would wash the page out. It is written in the space-separated `rgb(0 0 0 / <alpha>)` form, which the rewrite does not match, and it is the only black constant allowed in that form. Every other black constant in this file is a border, a tint, a fill, or a ring, and every one of them should invert on dark.

**Shadows are not inked.** Shadow references (`box-shadow: {{effects.shadow_sm|md|lg.value}}`) become `var(--e-shadow-sm|md|lg)`, and the render tool declares each mode's own shadow values — **dark shadow values are deliberately black with raised alpha** (elevation in a dark palette is carried mainly by a lighter `surface`, with the shadow as a secondary cue). The rewrite runs on the RAW buffers, before token substitution, and the shadow values live in the per-mode vars, so they are untouched by construction and no per-line exemption marker is needed.

**No HTML escaping required.** Token values are hex codes (`#RRGGBB`), CSS lengths (`16px`), font-family stacks (`'Manrope', sans-serif`), shadow declarations (`0 1px 2px rgba(0,0,0,0.08)`), durations (`200ms`), and easing curves (`cubic-bezier(0.4, 0, 0.2, 1)`). None contain HTML-special characters.

**Determinism:** for a fixed token set, the rendered components section is byte-identical across runs. The styler does not interpret the catalogue prose — it extracts code blocks and substitutes tokens.

## Token reference syntax

Inside the CSS block and the HTML snippets below, any reference of the form `{{<json-path>}}` is replaced with the in-memory token value at that path:

| Reference pattern | Substituted value example |
|---|---|
| `var(--c-<name>)` — colour token, `_` written as `-` (`var(--c-text-muted)`) | resolved by `{{THEME_VARS}}`, not substituted |
| `var(--on-<fill>)` — measured label colour on a fill (`primary`, `secondary`, `accent`, `brand`, `success`, `warning`, `error`, `info`) | resolved by `{{THEME_VARS}}`, not substituted |
| `{{typography.<name>.value}}` | `'Manrope', sans-serif` or `600` or `16px` |
| `{{effects.<name>.value}}` | `200ms` or `cubic-bezier(0.4,0,0.2,1)`; `shadow_sm|md|lg` become `var(--e-shadow-sm|md|lg)` |

Token paths used in this catalogue must exist in the JSON shape defined in the template header comment, and every `--c-*` / `--on-*` name must be one the template's THEME VARS list defines. **Never put `var(--c-surface)` (or any fixed colour) as the label on a fill** — labels on fills are always the measured `var(--on-<fill>)`. Adding a reference to a token that isn't in that shape makes `design-system-blocks.cjs` fail (`unknown token reference`, exit 2), and step-06 halts with `RF-04`. Write every black constant exactly as `rgba(0,0,0,<alpha>)` — a spaced form would escape the ink rewrite, so the tool refuses it.

## State-forcing convention

The component CSS pairs every **live-state selector** with a matching **forced-state class**. For example:

```css
.cv-btn-primary:hover,
.cv-btn-primary.cv-force-hover { filter: brightness(0.92); }
```

Live demos use the bare semantic markup (`<button class="cv-btn cv-btn-primary">`) — real `:hover` / `:focus` / `:active` work when the consultant interacts in a browser. State matrices use the forced classes (`.cv-force-hover`, `.cv-force-active`, `.cv-force-focus`, `.cv-force-disabled`) so every state is visible in static screenshots or PDF export.

`disabled` and `:checked` use the genuine HTML attribute / pseudo-class — no force class needed.

## Native-control policy

Some inputs are drawn partly by the **user agent**, not by this catalogue: `type="date"`, `datetime-local`, `time`, `month`, `week` render their own picker indicator; checkboxes and radios render their own box/dot; `<select>` renders its own dropdown chrome.

Two rules follow, and they apply to every family in this file:

1. **Never add a custom icon to a control that already ships one.** A date input styled with a hand-authored SVG calendar glyph shows **two** calendars — the UA's and ours. Date fields therefore use a bare `<input type="date" class="cv-input">` with no icon and no positioning wrapper. (This is why there is no generic `.cv-input-wrap` / `.cv-input-icon` helper. The two fields that carry icons follow the same rule the other way round: Edge ships its own reveal eye inside a password input, and Chromium and Safari ship their own clear button inside a search input, so the catalogue switches those off (`::-ms-reveal`, `::-webkit-search-cancel-button`) and draws the only eye and the only clear button.)
2. **Never colour a UA-drawn part with a literal colour or a filter.** The UA paints those parts from the document's `color-scheme`, which the template sets **per mode** in `:root` (`light` on a light render, `dark` on a dark render — see the DOC CHROME block in `framework/assets/template-design-system.html`). The UA default is a **black** glyph, which is invisible on a dark render's `surface`; a hardcoded light glyph would then be invisible on a light render. Letting `color-scheme` drive it is the only treatment that is correct in both modes, and it is why the catalogue's rules for `::-webkit-calendar-picker-indicator` set nothing but `opacity` and `cursor`.

Note this is **not** covered by the *Neutral ink rewrite* above: the rewrite only touches `rgba(0,0,0,` constants that this catalogue authors. A glyph the browser paints has no declaration in the buffer to rewrite, so it can only be fixed by `color-scheme`.

## Family scripts

A family may carry one `js` fence after its states matrix, only for behaviour CSS and native HTML cannot give; the states matrix never depends on it, and the live demo stays usable without it — except `modal`, whose `<dialog>` can only be opened modally by script (the states matrix still shows it open).
It is one self-contained IIFE: no globals, no network. The tool refuses `{{`, `rgba(`, `</script`, `<script`, `<!--`, `fetch(`, `import(`, `XMLHttpRequest` and script creation.
No line may start with `---` (it ends the family section; the tool refuses the unclosed fence). A family's fences open with exactly ` ```html ` or ` ```js ` and close with exactly ` ``` `, each at the start of a line; the tool refuses any other fence-like line.
The tool emits it after every family, so a script reaches every specimen.

The families that carry one, and what each script does. This list is the canonical one: the glossary and the template point here instead of repeating it, and `design-system-blocks.test.cjs` fails when it drifts from the `js` fences below.

- `form-inputs` — keeps the slider's value bubble in step while it is dragged; the password field's eye shows or hides what was typed; the searchbox's clear button (or Escape) empties the field.
- `tooltip` — decides when the tooltip bubble shows and where it sits.
- `modal` — the trigger opens its `<dialog>` as a modal (centred, over a backdrop); Cancel, × and Escape close it natively.
- `page-loading` — simulates a page load.
- `brand` — the brand bar's Components menu (document chrome, not a specimen): shows it on mouse hover or keyboard focus and hides it on leave or Escape; clicks only navigate.

---

## Render order

Render the families listed below, in this order. Comment out a line (prefix with `<!--`) to skip that family without deleting it from this file.

1. buttons
2. form-inputs
3. alerts
4. toasts
5. badges
6. cards
7. data-table
8. list
9. breadcrumb
10. tabs
11. accordion
12. tooltip
13. modal
14. page-loading
15. brand

---

## Component CSS

The styler substitutes the *contents* of this single fenced block (no fences, no surrounding text) into the template's `{{COMPONENT_STYLES}}` placeholder. Tokens are substituted first; the resulting CSS string lands inside the template's existing `<style>` block.

```css
/* === Component visualisation (cv-*) ====================================
   Brand-defining properties (colour, font, shadow, motion) reference
   tokens via token-reference substitution. Structural properties (padding,
   border-radius, gap, border-width, focus-ring offset) are hardcoded
   neutral constants — they are pattern decisions, not brand decisions.
   Spacing / radius / border-colour token categories are deliberately out
   of scope; if a brand-extracted spacing scale is ever required, these
   constants become its seed values.

   Neutral COLOUR constants here are black-based — rgba(0,0,0,<alpha>)
   for borders, hover/active tints, thead + zebra fills, focus rings, and
   the switch off-state track. design-system-blocks.cjs rewrites every
   rgba(0,0,0, to rgba(var(--cv-ink), at the same alpha (--cv-ink is
   0,0,0 light, 255,255,255 dark); shadow tokens resolve through the
   per-mode --e-shadow-* vars instead. See "Neutral ink rewrite" above.

   Every live :hover / :focus / :active / :disabled / :checked rule is
   paired with a .cv-force-{state} sibling so the static state matrix
   renders the same visuals without user interaction.
   ====================================================================== */

/* Layout */
.cv-family { margin: 24px 0 32px 0; }
.cv-family:not(:last-child) {
  padding-bottom: 24px;
  border-bottom: 1px solid rgba(0,0,0,0.08);
}
.cv-family > h3 {
  font-family: {{typography.heading_family.value}};
  font-weight: {{typography.heading_weight.value}};
  font-size: 15px;
  margin: 0 0 4px 0;
  color: var(--c-text);
  text-transform: none;
  letter-spacing: 0;
}
.cv-family > p.cv-note {
  font-size: 11px;
  color: var(--muted);
  margin: 0 0 12px 0;
}
.cv-family > .back-to-top { margin: 12px 0 0 0; padding-top: 0; border-top: 0; }

.cv-row {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
  align-items: center;
  padding: 16px;
  background: var(--c-background);
  border-radius: 6px;
  margin-bottom: 12px;
}
.cv-row.cv-row-col { flex-direction: column; align-items: stretch; }

.cv-state-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(160px, 100%), 1fr));
  gap: 12px;
  padding: 16px;
  background: var(--c-background);
  border-radius: 6px;
}
.cv-state-cell {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 8px;
  padding: 12px;
  background: var(--c-surface);
  border-radius: 4px;
  border: 1px solid rgba(0,0,0,0.08);
  min-width: 0;
}
.cv-state-cell .cv-input,
.cv-state-cell .cv-textarea,
.cv-state-cell .cv-select {
  width: 100%;
  max-width: 100%;
}
.cv-state-label {
  font-size: 10px;
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--c-text-muted);
}

/* --- Buttons ----------------------------------------------------------- */
.cv-btn {
  display: inline-block;
  padding: 8px 16px;
  border: 1px solid transparent;
  border-radius: 4px;
  font-family: {{typography.body_family.value}};
  font-weight: 600;
  font-size: 13px;
  line-height: 1.4;
  cursor: pointer;
  text-decoration: none;
  user-select: none;
  transition: filter {{effects.transition_base.value}} {{effects.easing_standard.value}},
              background {{effects.transition_base.value}} {{effects.easing_standard.value}},
              box-shadow {{effects.transition_base.value}} {{effects.easing_standard.value}};
}
.cv-btn:focus-visible,
.cv-btn.cv-force-focus {
  outline: 2px solid var(--c-primary);
  outline-offset: 2px;
}
.cv-btn:disabled,
.cv-btn.cv-force-disabled {
  opacity: 0.5;
  cursor: not-allowed;
  pointer-events: none;
}
.cv-btn-primary { background: var(--c-primary); color: var(--on-primary); }
.cv-btn-primary:hover, .cv-btn-primary.cv-force-hover { filter: brightness(0.92); }
.cv-btn-primary:active, .cv-btn-primary.cv-force-active { filter: brightness(0.82); }
.cv-btn-secondary { background: var(--c-secondary); color: var(--on-secondary); }
.cv-btn-secondary:hover, .cv-btn-secondary.cv-force-hover { filter: brightness(0.92); }
.cv-btn-secondary:active, .cv-btn-secondary.cv-force-active { filter: brightness(0.82); }
.cv-btn-ghost {
  background: transparent;
  color: var(--c-text);
  border-color: rgba(0,0,0,0.20);
}
.cv-btn-ghost:hover, .cv-btn-ghost.cv-force-hover { background: rgba(0,0,0,0.04); }
.cv-btn-ghost:active, .cv-btn-ghost.cv-force-active { background: rgba(0,0,0,0.08); }
.cv-btn-destructive { background: var(--c-error); color: var(--on-error); }
.cv-btn-destructive:hover, .cv-btn-destructive.cv-force-hover { filter: brightness(0.92); }
.cv-btn-destructive:active, .cv-btn-destructive.cv-force-active { filter: brightness(0.82); }

/* --- Form inputs ------------------------------------------------------- */
.cv-field { display: flex; flex-direction: column; gap: 4px; min-width: 220px; }
.cv-field-label {
  font-family: {{typography.body_family.value}};
  font-size: 12px;
  font-weight: 600;
  color: var(--c-text);
}
.cv-field-hint {
  font-size: 11px;
  color: var(--c-text-muted);
}
.cv-field-error {
  font-size: 11px;
  color: var(--c-error);
}
.cv-input, .cv-textarea, .cv-select {
  font-family: {{typography.body_family.value}};
  font-size: 13px;
  padding: 8px 12px;
  border: 1px solid rgba(0,0,0,0.20);
  border-radius: 4px;
  background: var(--c-surface);
  color: var(--c-text);
  transition: border-color {{effects.transition_base.value}} {{effects.easing_standard.value}},
              box-shadow {{effects.transition_base.value}} {{effects.easing_standard.value}};
}
.cv-input:focus, .cv-input.cv-force-focus,
.cv-textarea:focus, .cv-textarea.cv-force-focus,
.cv-select:focus, .cv-select.cv-force-focus {
  outline: none;
  border-color: var(--c-primary);
  box-shadow: 0 0 0 3px rgba(0,0,0,0.04);
}
.cv-input.cv-error, .cv-input.cv-force-error,
.cv-textarea.cv-error, .cv-textarea.cv-force-error {
  border-color: var(--c-error);
}
.cv-input:disabled, .cv-input.cv-force-disabled,
.cv-textarea:disabled, .cv-textarea.cv-force-disabled,
.cv-select:disabled, .cv-select.cv-force-disabled {
  opacity: 0.5;
  cursor: not-allowed;
  background: var(--c-background);
}
.cv-textarea { resize: vertical; min-height: 64px; }

/* Native picker controls — date / datetime-local / time / month / week.
   These inputs ship their OWN user-agent picker indicator, so they get NO
   custom SVG icon and no icon wrapper: two glyphs on one field is the bug,
   not the feature.

   The indicator's colour is painted by the UA from the document's
   `color-scheme`, which the template sets per mode in :root (`light` on a
   light render, `dark` on a dark render) — see the template's DOC CHROME
   block. Never hardcode a colour, a fill, or an invert() filter here: the
   UA default is a black glyph, which vanishes on a dark surface, and a
   hardcoded light glyph would then vanish on a light one. Opacity and
   cursor are the only properties this catalogue owns. */
.cv-input[type="date"]::-webkit-calendar-picker-indicator,
.cv-input[type="datetime-local"]::-webkit-calendar-picker-indicator,
.cv-input[type="time"]::-webkit-calendar-picker-indicator,
.cv-input[type="month"]::-webkit-calendar-picker-indicator,
.cv-input[type="week"]::-webkit-calendar-picker-indicator {
  opacity: 0.7;
  cursor: pointer;
}
.cv-input:hover::-webkit-calendar-picker-indicator,
.cv-input:focus::-webkit-calendar-picker-indicator { opacity: 1; }

/* Checkbox / Radio */
.cv-check-row { display: flex; align-items: center; gap: 8px; cursor: pointer; }
.cv-check-row input[type="checkbox"],
.cv-check-row input[type="radio"] {
  width: 16px; height: 16px;
  accent-color: var(--c-primary);
  cursor: pointer;
  margin: 0;
}
.cv-check-row span {
  font-family: {{typography.body_family.value}};
  font-size: 13px;
  color: var(--c-text);
}

/* Toggle switch (CSS-only via :checked) */
.cv-switch { position: relative; display: inline-block; width: 40px; height: 22px; flex: 0 0 auto; }
.cv-switch input { opacity: 0; width: 0; height: 0; position: absolute; }
.cv-switch .cv-switch-track {
  position: absolute;
  inset: 0;
  background: rgba(0,0,0,0.20);
  border-radius: 11px;
  transition: background {{effects.transition_base.value}} {{effects.easing_standard.value}};
}
.cv-switch .cv-switch-track::before {
  content: "";
  position: absolute;
  top: 2px; left: 2px;
  width: 18px; height: 18px;
  background: var(--c-surface);
  border-radius: 50%;
  transition: transform {{effects.transition_base.value}} {{effects.easing_standard.value}};
  box-shadow: {{effects.shadow_sm.value}};
}
.cv-switch input:checked + .cv-switch-track { background: var(--c-primary); }
.cv-switch input:checked + .cv-switch-track::before { transform: translateX(18px); }
.cv-switch input:focus-visible + .cv-switch-track { outline: 2px solid var(--c-primary); outline-offset: 2px; }
.cv-switch.cv-force-on .cv-switch-track { background: var(--c-primary); }
.cv-switch.cv-force-on .cv-switch-track::before { transform: translateX(18px); }
.cv-switch.cv-force-disabled { opacity: 0.5; pointer-events: none; }

/* Slider (native range; the catalogue draws track, fill, thumb, bubble)
   A native <input type="range"> keeps keyboard and screen-reader behaviour.
   --pos (0..1) is set inline on .cv-range-wrap, so every specimen renders
   without script; the form-inputs family script only keeps --pos, the
   bubble and the current number of every slider (live demo and states
   matrix) in step while its value changes.
   WebKit and Firefox pseudo-elements never share a rule: a selector list
   with one unknown pseudo-element is dropped whole. */
.cv-range-wrap {
  --thumb-half: 9px;
  position: relative;
  display: flex;
  flex-direction: column;
  gap: 6px;
  width: 100%;
  padding-top: 30px;
}
.cv-range {
  --fill-to: calc(var(--thumb-half) + var(--pos, 0) * (100% - 2 * var(--thumb-half)));
  -webkit-appearance: none;
  appearance: none;
  width: 100%;
  height: 18px;
  margin: 0;
  background: transparent;
  cursor: pointer;
}
.cv-range:focus { outline: none; }
.cv-range:disabled { cursor: not-allowed; }
.cv-range::-webkit-slider-runnable-track {
  height: 4px;
  border-radius: 2px;
  background: linear-gradient(to right, var(--c-primary) 0 var(--fill-to), rgba(0,0,0,0.20) var(--fill-to) 100%);
}
.cv-range::-moz-range-track { height: 4px; border-radius: 2px; background: rgba(0,0,0,0.20); }
.cv-range::-moz-range-progress { height: 4px; border-radius: 2px; background: var(--c-primary); }
.cv-range::-webkit-slider-thumb {
  -webkit-appearance: none;
  appearance: none;
  box-sizing: border-box;
  width: 18px;
  height: 18px;
  margin-top: -7px;
  border-radius: 50%;
  background: var(--c-surface);
  border: 2px solid var(--c-primary);
  box-shadow: {{effects.shadow_sm.value}};
  transition: box-shadow {{effects.transition_base.value}} {{effects.easing_standard.value}},
              transform {{effects.transition_base.value}} {{effects.easing_standard.value}};
}
.cv-range::-moz-range-thumb {
  box-sizing: border-box;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: var(--c-surface);
  border: 2px solid var(--c-primary);
  box-shadow: {{effects.shadow_sm.value}};
  transition: box-shadow {{effects.transition_base.value}} {{effects.easing_standard.value}},
              transform {{effects.transition_base.value}} {{effects.easing_standard.value}};
}
.cv-range:hover:not(:disabled)::-webkit-slider-thumb,
.cv-range.cv-force-hover::-webkit-slider-thumb { box-shadow: 0 0 0 6px rgba(0,0,0,0.08); }
.cv-range:hover:not(:disabled)::-moz-range-thumb,
.cv-range.cv-force-hover::-moz-range-thumb { box-shadow: 0 0 0 6px rgba(0,0,0,0.08); }
.cv-range:active::-webkit-slider-thumb,
.cv-range.cv-force-active::-webkit-slider-thumb { transform: scale(1.15); box-shadow: 0 0 0 8px rgba(0,0,0,0.12); }
.cv-range:active::-moz-range-thumb,
.cv-range.cv-force-active::-moz-range-thumb { transform: scale(1.15); box-shadow: 0 0 0 8px rgba(0,0,0,0.12); }
.cv-range:focus-visible::-webkit-slider-thumb,
.cv-range.cv-force-focus::-webkit-slider-thumb { outline: 2px solid var(--c-primary); outline-offset: 2px; }
.cv-range:focus-visible::-moz-range-thumb,
.cv-range.cv-force-focus::-moz-range-thumb { outline: 2px solid var(--c-primary); outline-offset: 2px; }
.cv-range-wrap:has(> .cv-range:disabled),
.cv-range-wrap.cv-force-disabled { opacity: 0.5; }
.cv-range-bubble {
  position: absolute;
  top: 0;
  left: calc(var(--thumb-half) + var(--pos, 0) * (100% - 2 * var(--thumb-half)));
  transform: translateX(-50%);
  min-width: 24px;
  padding: 2px 6px;
  border-radius: 4px;
  text-align: center;
  background: var(--c-primary);
  color: var(--on-primary);
  font-family: {{typography.body_family.value}};
  font-size: 11px;
  font-weight: 600;
  line-height: 1.6;
  font-variant-numeric: tabular-nums;
  pointer-events: none;
}
.cv-range-bubble::after {
  content: "";
  position: absolute;
  left: 50%;
  bottom: -4px;
  transform: translateX(-50%);
  border: 4px solid transparent;
  border-bottom: 0;
  border-top-color: var(--c-primary);
}
.cv-range-scale {
  display: flex;
  justify-content: space-between;
  padding: 0 var(--thumb-half);
  font-family: {{typography.body_family.value}};
  font-size: 11px;
  color: var(--c-text-muted);
  font-variant-numeric: tabular-nums;
  user-select: none;
}
.cv-range-scale span { position: relative; width: 0; display: flex; justify-content: center; }
.cv-range-scale span::before {
  content: "";
  position: absolute;
  width: 1px;
  height: 4px;
  margin-top: -6px;
  background: rgba(0,0,0,0.20);
}
.cv-range-scale span.cv-current { color: var(--c-primary); font-weight: 700; }
@media (prefers-reduced-motion: reduce) {
  .cv-range::-webkit-slider-thumb { transition: none; }
  .cv-range::-moz-range-thumb { transition: none; }
}

/* Password field (input + show/hide eye as one bordered control)
   The wrapper draws the border, so its focus, error and disabled looks
   mirror .cv-input's and the inner input drops its own. Forced states use
   the existing classes in the existing places: cv-force-focus / -error /
   -disabled on the inner input, cv-force-hover / -focus on the eye; the
   wrapper reads them with :has().
   Edge draws its own reveal eye in a password input; it is switched off so
   ours is the only one. ::-ms-reveal stays alone in its rule: a selector
   list with one unknown pseudo-element is dropped whole. */
.cv-input[type="password"]::-ms-reveal { display: none; }
.cv-password {
  display: flex;
  align-items: stretch;
  width: 100%;
  border: 1px solid rgba(0,0,0,0.20);
  border-radius: 4px;
  background: var(--c-surface);
  transition: border-color {{effects.transition_base.value}} {{effects.easing_standard.value}},
              box-shadow {{effects.transition_base.value}} {{effects.easing_standard.value}};
}
.cv-password:focus-within,
.cv-password:has(.cv-force-focus) {
  border-color: var(--c-primary);
  box-shadow: 0 0 0 3px rgba(0,0,0,0.04);
}
.cv-password:has(> .cv-input.cv-error),
.cv-password:has(> .cv-input.cv-force-error) { border-color: var(--c-error); }
.cv-password:has(> .cv-input:disabled),
.cv-password:has(> .cv-input.cv-force-disabled) {
  opacity: 0.5;
  background: var(--c-background);
}
.cv-password > .cv-input,
.cv-password > .cv-input:focus,
.cv-password > .cv-input:disabled,
.cv-password > .cv-input.cv-force-focus,
.cv-password > .cv-input.cv-force-disabled {
  flex: 1 1 auto;
  min-width: 0;
  border: 0;
  border-radius: 4px 0 0 4px;
  box-shadow: none;
  background: transparent;
  opacity: 1;
}
.cv-password-toggle {
  display: inline-flex;
  flex: 0 0 auto;
  align-items: center;
  justify-content: center;
  width: 36px;
  padding: 0;
  border: 0;
  border-radius: 0 3px 3px 0;
  background: transparent;
  color: var(--c-text-muted);
  cursor: pointer;
  transition: color {{effects.transition_base.value}} {{effects.easing_standard.value}};
}
.cv-password-toggle svg { width: 16px; height: 16px; }
/* No divider and no hover / press fill: the eye matches the UA-drawn date
   indicator and select arrow, which only strengthen on hover. */
.cv-password-toggle:hover:not(:disabled),
.cv-password-toggle.cv-force-hover { color: var(--c-text); }
.cv-password-toggle:active:not(:disabled),
.cv-password-toggle.cv-force-active { color: var(--c-text); }
.cv-password-toggle:focus-visible,
.cv-password-toggle.cv-force-focus { outline: 2px solid var(--c-primary); outline-offset: -2px; }
.cv-password-toggle:disabled { cursor: not-allowed; }
.cv-password-toggle[aria-pressed="true"] { color: var(--c-primary); }
.cv-password-toggle .cv-password-eye-off { display: none; }
.cv-password-toggle[aria-pressed="true"] .cv-password-eye { display: none; }
.cv-password-toggle[aria-pressed="true"] .cv-password-eye-off { display: inline; }

/* Searchbox (search icon + input + clear button as one bordered control)
   Same skeleton as .cv-password: the wrapper draws the border, so its focus
   and disabled looks mirror .cv-input's and the inner input drops its own.
   The clear button shows only while the field has content: it is hidden
   while the placeholder shows or the field is disabled, so the states
   matrix needs no script and every searchbox must carry a placeholder.
   Chromium and Safari draw their own clear button in a search input; it is
   switched off so ours is the only one. Each pseudo-element stays alone in
   its rule: a selector list with one unknown pseudo-element is dropped whole. */
.cv-search > .cv-input::-webkit-search-cancel-button {
  -webkit-appearance: none;
  appearance: none;
  display: none;
}
.cv-search > .cv-input::-webkit-search-decoration {
  -webkit-appearance: none;
  appearance: none;
}
.cv-search {
  display: flex;
  align-items: center;
  width: 100%;
  border: 1px solid rgba(0,0,0,0.20);
  border-radius: 4px;
  background: var(--c-surface);
  transition: border-color {{effects.transition_base.value}} {{effects.easing_standard.value}},
              box-shadow {{effects.transition_base.value}} {{effects.easing_standard.value}};
}
.cv-search:focus-within,
.cv-search:has(.cv-force-focus) {
  border-color: var(--c-primary);
  box-shadow: 0 0 0 3px rgba(0,0,0,0.04);
}
.cv-search:has(> .cv-input:disabled),
.cv-search:has(> .cv-input.cv-force-disabled) {
  opacity: 0.5;
  background: var(--c-background);
}
.cv-search > .cv-input,
.cv-search > .cv-input:focus,
.cv-search > .cv-input:disabled,
.cv-search > .cv-input.cv-force-focus,
.cv-search > .cv-input.cv-force-disabled {
  -webkit-appearance: none;
  appearance: none;
  flex: 1 1 auto;
  min-width: 0;
  padding-left: 0;
  padding-right: 4px;
  border: 0;
  border-radius: 0;
  box-shadow: none;
  background: transparent;
  opacity: 1;
}
.cv-search-icon {
  flex: 0 0 auto;
  width: 16px;
  height: 16px;
  margin: 0 8px 0 10px;
  color: var(--c-text-muted);
  pointer-events: none;
}
.cv-search-clear {
  display: inline-flex;
  flex: 0 0 auto;
  align-items: center;
  justify-content: center;
  width: 24px;
  height: 24px;
  margin-right: 6px;
  padding: 0;
  border: 0;
  border-radius: 4px;
  background: transparent;
  color: var(--c-text-muted);
  cursor: pointer;
  transition: background {{effects.transition_base.value}} {{effects.easing_standard.value}},
              color {{effects.transition_base.value}} {{effects.easing_standard.value}};
}
.cv-search-clear svg { width: 14px; height: 14px; }
.cv-search-clear:hover,
.cv-search-clear.cv-force-hover { color: var(--c-text); background: rgba(0,0,0,0.04); }
.cv-search-clear:active,
.cv-search-clear.cv-force-active { background: rgba(0,0,0,0.08); }
.cv-search-clear:focus-visible,
.cv-search-clear.cv-force-focus { outline: 2px solid var(--c-primary); outline-offset: -2px; }
.cv-search:has(> .cv-input:placeholder-shown) > .cv-search-clear,
.cv-search:has(> .cv-input:disabled) > .cv-search-clear { display: none; }

/* --- Alerts ------------------------------------------------------------ */
.cv-alert {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: 12px 16px;
  border-radius: 6px;
  /* Always-on edge (design-system-standards §Feedback > Elevation & edge):
     a 1px border all round in the severity colour — status fills are gated
     against surface at the non-text target, so the edge survives surface ==
     background — plus the 4px leading severity stripe. The fill is a light
     severity tint, so the whole box reads as one shape. */
  border: 1px solid;
  border-left-width: 4px;
  font-family: {{typography.body_family.value}};
  font-size: 13px;
  line-height: 1.5;
  width: 100%;
  max-width: 480px;
}
.cv-alert strong { font-weight: 600; color: var(--c-text); }  /* severity is carried by stripe, edge, tint and icon; a status hue as text fails 4.5:1 on real brands */
.cv-alert-success { background: color-mix(in srgb, var(--c-success) 8%, var(--c-surface)); border-color: var(--c-success); color: var(--c-text); }
.cv-alert-warning { background: color-mix(in srgb, var(--c-warning) 8%, var(--c-surface)); border-color: var(--c-warning); color: var(--c-text); }
.cv-alert-error { background: color-mix(in srgb, var(--c-error) 8%, var(--c-surface)); border-color: var(--c-error); color: var(--c-text); }
.cv-alert-info { background: color-mix(in srgb, var(--c-info) 8%, var(--c-surface)); border-color: var(--c-info); color: var(--c-text); }

/* --- Toasts --------------------------------------------------------------
A toast floats over whatever the page shows, so its edge never relies on
background contrast: solid surface, the modal's always-on 1px text_muted
edge, shadow_lg, and the alert's 4px leading severity stripe. The specimens
sit in place; a real toast is fixed near a viewport edge. */
.cv-toast {
  display: flex;
  align-items: center;
  gap: 10px;
  box-sizing: border-box;
  width: 100%;
  max-width: 360px;
  padding: 10px 8px 10px 12px;
  background: var(--c-surface);
  border: 1px solid var(--c-text-muted);
  border-left-width: 4px;
  border-radius: 6px;
  box-shadow: {{effects.shadow_lg.value}};
  color: var(--c-text);
  font-family: {{typography.body_family.value}};
  font-size: 13px;
  line-height: 1.5;
}
.cv-toast-success { border-left-color: var(--c-success); }
.cv-toast-warning { border-left-color: var(--c-warning); }
.cv-toast-error   { border-left-color: var(--c-error); }
.cv-toast-info    { border-left-color: var(--c-info); }
.cv-toast .cv-toast-icon { flex: 0 0 auto; width: 16px; height: 16px; }
.cv-toast-success .cv-toast-icon { color: var(--c-success); }
.cv-toast-warning .cv-toast-icon { color: var(--c-warning); }
.cv-toast-error   .cv-toast-icon { color: var(--c-error); }
.cv-toast-info    .cv-toast-icon { color: var(--c-info); }
.cv-toast-body { flex: 1 1 auto; min-width: 0; }
.cv-toast-action {
  flex: 0 0 auto;
  background: transparent;
  border: 0;
  padding: 4px 8px;
  border-radius: 3px;
  font-family: {{typography.body_family.value}};
  font-size: 13px;
  font-weight: 600;
  color: var(--c-primary);
  cursor: pointer;
}
.cv-toast-action:hover { background: rgba(0,0,0,0.04); }
.cv-toast-action:focus-visible { outline: 2px solid var(--c-primary); outline-offset: -2px; }

/* --- Badges ------------------------------------------------------------ */
.cv-badge {
  display: inline-block;
  padding: 2px 8px;
  border-radius: 999px;
  font-family: {{typography.body_family.value}};
  font-size: 11px;
  font-weight: 600;
  line-height: 1.6;
  letter-spacing: 0.02em;
}
.cv-badge-success { background: var(--c-success); color: var(--on-success); }
.cv-badge-warning { background: var(--c-warning); color: var(--on-warning); }
.cv-badge-error   { background: var(--c-error);   color: var(--on-error); }
.cv-badge-info    { background: var(--c-info);    color: var(--on-info); }
.cv-badge-neutral { background: rgba(0,0,0,0.08); color: var(--c-text); }

/* --- Cards ------------------------------------------------------------- */
.cv-card {
  background: var(--c-surface);
  border-radius: 8px;
  padding: 16px;
  box-shadow: {{effects.shadow_sm.value}};
  transition: box-shadow {{effects.transition_base.value}} {{effects.easing_standard.value}},
              transform {{effects.transition_base.value}} {{effects.easing_standard.value}};
  width: 100%;
  max-width: 280px;
  font-family: {{typography.body_family.value}};
  font-size: 13px;
  color: var(--c-text);
}
.cv-card:hover, .cv-card.cv-force-hover {
  box-shadow: {{effects.shadow_md.value}};
  transform: translateY(-1px);
}
.cv-card .cv-card-title {
  font-family: {{typography.heading_family.value}};
  font-weight: {{typography.heading_weight.value}};
  font-size: {{typography.size_lg.value}};
  margin: 0 0 6px 0;
  color: var(--c-text);
}
.cv-card .cv-card-body { color: var(--c-text-muted); margin: 0 0 12px 0; }
.cv-card .cv-card-actions { display: flex; gap: 8px; }

/* --- Data table -------------------------------------------------------- */
.cv-table {
  width: 100%;
  border-collapse: separate;
  border-spacing: 0;
  font-family: {{typography.body_family.value}};
  font-size: 13px;
  color: var(--c-text);
  background: var(--c-surface);
  border: 1px solid rgba(0,0,0,0.08);
  border-radius: 6px;
  overflow: hidden;
  box-shadow: {{effects.shadow_sm.value}};
}
.cv-table thead th {
  text-align: left;
  padding: 10px 12px;
  background: var(--c-background);
  color: var(--c-text-muted);
  font-weight: 600;
  font-size: 11px;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  border-bottom: 1px solid rgba(0,0,0,0.08);
  cursor: pointer;
  transition: background {{effects.transition_base.value}} {{effects.easing_standard.value}};
}
.cv-table thead th:hover, .cv-table thead th.cv-force-hover {
  background: rgba(0,0,0,0.04);
  color: var(--c-text);
}
.cv-table thead th .cv-sort-arrow { font-size: 9px; margin-left: 4px; color: var(--c-primary); }
.cv-table tbody tr { transition: background {{effects.transition_base.value}} {{effects.easing_standard.value}}; }
.cv-table tbody tr:nth-child(even) { background: var(--c-background); }
.cv-table tbody tr:hover, .cv-table tbody tr.cv-force-hover { background: rgba(0,0,0,0.04); }
.cv-table tbody tr.cv-row-selected,
.cv-table tbody tr.cv-force-selected {
  background: color-mix(in srgb, var(--c-primary) 10%, transparent);
  box-shadow: inset 3px 0 0 var(--c-primary);
}
.cv-table td { padding: 10px 12px; border-bottom: 1px solid rgba(0,0,0,0.04); }
.cv-table tbody tr:last-child td { border-bottom: 0; }

/* --- List (link rows: main line + muted status line + chevron) ----------
   Each item is one full-width link; the whole row is the click target.
   Selected mirrors the data table's selected row (10% primary tint + 3px
   inset bar); the selected rule follows the hover rule so a hovered
   selected row keeps its tint. Disabled uses the genuine aria-disabled
   attribute (no force class). The list clips its rows to its rounded
   corners, so the focus ring is drawn inset. On a tinted row (hover,
   pressed, selected) the status line switches to text: a muted colour
   at the 4.5:1 floor on surface falls below it on any tint. */
.cv-list {
  list-style: none;
  margin: 0;
  padding: 0;
  width: 100%;
  max-width: 360px;
  background: var(--c-surface);
  border: 1px solid rgba(0,0,0,0.12);
  border-radius: 6px;
  overflow: hidden;
}
.cv-list > li + li { border-top: 1px solid rgba(0,0,0,0.08); }
.cv-list-item {
  display: flex;
  align-items: center;
  gap: 12px;
  box-sizing: border-box;
  min-height: 52px;
  padding: 8px 12px;
  font-family: {{typography.body_family.value}};
  font-size: 13px;
  line-height: 1.4;
  color: var(--c-text);
  text-decoration: none;
  transition: background {{effects.transition_base.value}} {{effects.easing_standard.value}};
}
.cv-list-text {
  flex: 1 1 auto;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 2px;
}
.cv-list-label,
.cv-list-meta { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.cv-list-meta { font-size: 12px; font-weight: 400; color: var(--c-text-muted); }
.cv-list-icon {
  flex: 0 0 auto;
  width: 16px;
  height: 16px;
  color: var(--c-text-muted);
  transition: color {{effects.transition_base.value}} {{effects.easing_standard.value}},
              transform {{effects.transition_base.value}} {{effects.easing_standard.value}};
}
.cv-list-item:hover,
.cv-list-item.cv-force-hover { background: rgba(0,0,0,0.04); }
.cv-list-item:hover .cv-list-icon,
.cv-list-item.cv-force-hover .cv-list-icon { color: var(--c-text); transform: translateX(2px); }
.cv-list-item:active,
.cv-list-item.cv-force-active { background: rgba(0,0,0,0.08); }
.cv-list-item:focus-visible,
.cv-list-item.cv-force-focus { outline: 2px solid var(--c-primary); outline-offset: -2px; }
.cv-list-item[aria-current="true"],
.cv-list-item.cv-force-selected {
  background: color-mix(in srgb, var(--c-primary) 10%, transparent);
  box-shadow: inset 3px 0 0 var(--c-primary);
  font-weight: 600;
}
.cv-list-item[aria-current="true"] .cv-list-icon,
.cv-list-item.cv-force-selected .cv-list-icon { color: var(--c-primary); }
.cv-list-item:hover .cv-list-meta,
.cv-list-item.cv-force-hover .cv-list-meta,
.cv-list-item:active .cv-list-meta,
.cv-list-item.cv-force-active .cv-list-meta,
.cv-list-item[aria-current="true"] .cv-list-meta,
.cv-list-item.cv-force-selected .cv-list-meta { color: var(--c-text); }
.cv-list-item[aria-disabled="true"] { opacity: 0.5; pointer-events: none; }
@media (prefers-reduced-motion: reduce) {
  .cv-list-icon { transition: none; }
}

/* --- Tabs (pure CSS: each radio sits inside its label; a panel follows its label) --- */
.cv-tabs {
  display: flex;
  flex-wrap: wrap;
  isolation: isolate;
  width: 100%;
  max-width: 520px;
}
/* The rule is its own flex line between the labels (order 0) and the
   panels (order 2), so it shows whether or not a panel is open. Paint order is
   rule, then labels, then panel: a selected label's border covers the rule. */
.cv-tabs::before {
  content: "";
  order: 1;
  flex: 0 0 100%;
  border-bottom: 1px solid rgba(0,0,0,0.12);
}
.cv-tabs .cv-tab-label input {
  position: absolute;
  opacity: 0;
  pointer-events: none;
}
.cv-tabs .cv-tab-label {
  position: relative;
  z-index: 1;
  padding: 8px 14px;
  font-family: {{typography.body_family.value}};
  font-size: 13px;
  font-weight: 500;
  color: var(--c-text-muted);
  cursor: pointer;
  border-bottom: 2px solid transparent;
  margin-bottom: -1px;
  transition: color {{effects.transition_base.value}} {{effects.easing_standard.value}},
              border-color {{effects.transition_base.value}} {{effects.easing_standard.value}};
}
.cv-tabs .cv-tab-label:hover,
.cv-tabs .cv-tab-label.cv-force-hover { color: var(--c-text); }
.cv-tabs .cv-tab-label:has(input:focus-visible),
.cv-tabs .cv-tab-label.cv-force-focus { outline: 2px solid var(--c-primary); outline-offset: -2px; }
.cv-tabs .cv-tab-label:has(input:checked) {
  color: var(--c-primary);
  border-bottom-color: var(--c-primary);
  font-weight: 600;
}
.cv-tabs .cv-tab-panel {
  z-index: 1;
  order: 2;
  flex: 0 1 100%;
  min-width: 0;
  display: none;
  padding: 16px;
  font-family: {{typography.body_family.value}};
  font-size: 13px;
  color: var(--c-text);
  background: var(--c-surface);
  border-radius: 0 0 6px 6px;
}
.cv-tabs .cv-tab-label:has(input:checked) + .cv-tab-panel { display: block; }

/* --- Breadcrumb (separator drawn by CSS; no JS) ------------------------ */
.cv-breadcrumb ol {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  row-gap: 4px;
  margin: 0;
  padding: 0;
  list-style: none;
}
.cv-breadcrumb li {
  display: inline-flex;
  align-items: center;
  min-width: 0;
}
/* The second content declaration gives the glyph empty alt text, so screen
   readers skip it; browsers without alt-text support keep the first. */
.cv-breadcrumb li + li::before {
  content: ">";
  content: ">" / "";
  margin: 0 8px;
  font-family: {{typography.body_family.value}};
  font-size: 12px;
  color: var(--c-text-muted);
}
.cv-crumb {
  display: inline-block;
  max-width: 220px;
  padding-block: 2px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-family: {{typography.body_family.value}};
  font-size: 13px;
  line-height: 1.4;
  color: var(--c-text-muted);
  text-decoration: none;
  border-radius: 2px;
  transition: color {{effects.transition_base.value}} {{effects.easing_standard.value}};
}
.cv-crumb:hover,
.cv-crumb.cv-force-hover {
  color: var(--c-primary);
  text-decoration: underline;
  text-underline-offset: 3px;
}
.cv-crumb:focus-visible,
.cv-crumb.cv-force-focus {
  outline: 2px solid var(--c-primary);
  outline-offset: 2px;
}
.cv-crumb[aria-current="page"],
.cv-crumb[aria-current="page"]:hover,
.cv-crumb[aria-current="page"].cv-force-hover {
  color: var(--c-text);
  font-weight: 600;
}

/* --- Accordion (pure CSS via <details>) --------------------------------
   Two behaviours, one markup:
     - single-open: every <details> in the group shares one `name`
       attribute (native exclusive accordion). Opening one closes the
       others — the browser enforces it, no JavaScript.
     - multi-open:  no `name`; each item toggles independently.
   Browsers without `name` support fall back to multi-open behaviour.

   Open / close animates the panel height via ::details-content plus
   interpolate-size. Browsers without either toggle instantly instead.
   ====================================================================== */
.cv-acc-variants {
  display: flex;
  flex-wrap: wrap;
  gap: 16px;
  width: 100%;
}
.cv-acc-variant {
  flex: 1 1 280px;
  min-width: 0;
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.cv-acc-caption {
  font-family: {{typography.body_family.value}};
  font-size: 12px;
  color: var(--c-text-muted);
  margin: 0;
}
.cv-acc-caption strong { color: var(--c-text); font-weight: 600; }

.cv-accordion {
  width: 100%;
  background: var(--c-surface);
  border: 1px solid rgba(0,0,0,0.12);
  border-radius: 8px;
  overflow: hidden;
  font-family: {{typography.body_family.value}};
  font-size: 13px;
  color: var(--c-text);
  interpolate-size: allow-keywords;
}
.cv-acc-item + .cv-acc-item { border-top: 1px solid rgba(0,0,0,0.12); }

/* Header: tinted band so it reads as a header against the surface-coloured
   panel. Every state sets background-color only, so the expanded bar
   (a background-image) survives hover and press. */
.cv-acc-summary {
  list-style: none;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 12px 16px;
  cursor: pointer;
  font-weight: 500;
  color: var(--c-text);
  user-select: none;
  background-color: rgba(0,0,0,0.06);
  background-repeat: no-repeat;
  transition: background-color {{effects.transition_fast.value}} {{effects.easing_standard.value}};
}
.cv-acc-summary::-webkit-details-marker { display: none; }
.cv-acc-title { flex: 1 1 auto; min-width: 0; }

/* Chevron: CSS-drawn, points down when closed, up when open. */
.cv-acc-summary::after {
  content: "";
  flex: 0 0 auto;
  width: 7px;
  height: 7px;
  margin: 0 2px 3px 4px;
  border-right: 2px solid var(--c-text-muted);
  border-bottom: 2px solid var(--c-text-muted);
  transform: rotate(45deg);
  transition: transform {{effects.transition_fast.value}} {{effects.easing_standard.value}},
              border-color {{effects.transition_fast.value}} {{effects.easing_standard.value}};
}

/* Hover darkens the band and the chevron; press darkens the band further. */
.cv-acc-summary:hover,
.cv-acc-summary.cv-force-hover { background-color: rgba(0,0,0,0.11); }
.cv-acc-summary:hover::after,
.cv-acc-summary.cv-force-hover::after { border-color: var(--c-text); }
.cv-acc-summary:active,
.cv-acc-summary.cv-force-active { background-color: rgba(0,0,0,0.16); }
/* Inset ring: the container clips with overflow:hidden, so an outside
   offset would be cut off at the accordion's edge. */
.cv-acc-summary:focus-visible,
.cv-acc-summary.cv-force-focus {
  outline: 2px solid var(--c-primary);
  outline-offset: -2px;
}

/* Expanded: heavier title, primary chevron, primary bar on the left, and a
   rule between header and panel. The bar is a background-image, not an
   inset box-shadow: a box-shadow on a fractional-height header leaks a
   faint primary-coloured seam along its bottom edge. */
.cv-acc-item[open] > .cv-acc-summary {
  font-weight: 600;
  background-image: linear-gradient(var(--c-primary), var(--c-primary));
  background-size: 3px 100%;
  border-bottom: 1px solid rgba(0,0,0,0.12);
}
.cv-acc-item[open] > .cv-acc-summary::after {
  transform: rotate(-135deg);
  margin-bottom: -3px;
  border-color: var(--c-primary);
}

/* Panel open / close animation. */
.cv-acc-item::details-content {
  block-size: 0;
  overflow: clip;
  transition: block-size {{effects.transition_fast.value}} {{effects.easing_standard.value}},
              content-visibility {{effects.transition_fast.value}} allow-discrete;
}
.cv-acc-item[open]::details-content { block-size: auto; }

.cv-acc-panel {
  padding: 12px 16px 16px 16px;
  color: var(--c-text-muted);
  line-height: 1.5;
}
.cv-acc-panel p { margin: 0; }
.cv-acc-fields {
  display: grid;
  grid-template-columns: max-content 1fr;
  gap: 6px 16px;
  margin: 0;
}
.cv-acc-fields dt { color: var(--c-text-muted); }
.cv-acc-fields dd { margin: 0; color: var(--c-text); }

@media (prefers-reduced-motion: reduce) {
  .cv-acc-summary,
  .cv-acc-summary::after,
  .cv-acc-item::details-content { transition: none; }
}

/* --- Tooltip (popover) --------------------------------------------------
   The bubble is a real element in the browser's top layer (the popover
   API), so it takes the brand: surface fill, text colour, body font,
   shadow token. Line breaking is CSS: the bubble shrinks to fit short text
   and wraps long text at a maximum measure (--cv-tip-measure). Nothing is
   hand-broken except deliberate structure (a field list).
   ------------------------------------------------------------------------ */
:root { --cv-tip-measure: 43ch; } /* ~50 characters of prose in a typical sans font */

.cv-tip {
  box-sizing: border-box;
  max-inline-size: min(var(--cv-tip-measure), calc(100vw - 16px));
  margin: 0;
  padding: 6px 10px;
  border: 1px solid rgba(0,0,0,0.12);
  border-radius: 6px;
  background: var(--c-surface);
  color: var(--c-text);
  box-shadow: {{effects.shadow_lg.value}};
  font-family: {{typography.body_family.value}};
  font-size: 12px;
  font-weight: 400;
  line-height: {{typography.lh_base.value}};
  text-align: start;
  text-wrap: pretty;          /* avoids a one-word last line where supported */
  overflow-wrap: break-word;  /* last resort for an unbreakable token */
}
/* Live bubble: positioned next to its trigger by the family script. */
.cv-tip[popover] {
  position: fixed;
  inset: auto;
  overflow: visible;
}
.cv-tip[popover]:popover-open {
  opacity: 1;
  transition: opacity {{effects.transition_fast.value}} {{effects.easing_standard.value}};
}
@starting-style { .cv-tip[popover]:popover-open { opacity: 0; } }
/* States matrix: the same bubble, forced visible and laid out in flow. */
.cv-tip.cv-force-open { display: block; position: static; width: max-content; }

/* Structured content: one fact per row. */
.cv-tip-fields {
  display: grid;
  grid-template-columns: auto auto;
  gap: 2px 10px;
  margin: 0;
}
.cv-tip-fields dt { color: var(--c-text-muted); }
.cv-tip-fields dd { margin: 0; }

/* --- Triggers --------------------------------------------------------- */
.cv-tip-trigger {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 20px;
  height: 20px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: transparent;
  color: var(--c-text-muted);
  cursor: help;
  vertical-align: middle;
  transition: background {{effects.transition_fast.value}} {{effects.easing_standard.value}},
              color {{effects.transition_fast.value}} {{effects.easing_standard.value}};
}
.cv-tip-trigger svg { width: 16px; height: 16px; }
.cv-tip-trigger:hover,
.cv-tip-trigger.cv-force-hover { background: rgba(0,0,0,0.06); color: var(--c-text); }

/* Any element that carries a tooltip must take keyboard focus. */
[data-cv-tip]:focus-visible,
.cv-tip-trigger.cv-force-focus,
.cv-tip-term.cv-force-focus { outline: 2px solid var(--c-primary); outline-offset: 2px; border-radius: 3px; }

.cv-btn-icon {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 34px;
  height: 34px;
  padding: 0;
}
.cv-btn-icon svg { width: 16px; height: 16px; }

.cv-tip-term {
  text-decoration: underline dotted;
  text-decoration-color: var(--c-text-muted);
  text-underline-offset: 3px;
  cursor: help;
}

/* Host for a DISABLED control: .cv-btn:disabled sets pointer-events:none and
   a disabled button cannot take focus, so the host takes hover and focus. */
.cv-tip-host { display: inline-block; cursor: not-allowed; border-radius: 4px; }

.cv-cell-truncate {
  max-width: 220px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

/* --- Demo layout -------------------------------------------------------- */
.cv-tip-label-row { display: inline-flex; align-items: center; gap: 4px; }
.cv-tip-caption {
  font-family: {{typography.body_family.value}};
  font-size: 12px;
  color: var(--c-text-muted);
  margin: 0 0 8px 0;
}
.cv-tip-group { display: flex; flex-wrap: wrap; gap: 12px; align-items: center; }
.cv-tip-groups { display: flex; flex-direction: column; gap: 16px; width: 100%; } /* definite width: the wrapping .cv-row would size it to the table's min-content */
.cv-tip-groups .cv-field { max-width: 360px; }
.cv-tip-text-grid {
  margin-top: 12px;
  grid-template-columns: repeat(auto-fit, minmax(min(380px, 100%), 1fr));
}
.cv-tip-pair { display: flex; flex-direction: column; align-items: flex-start; gap: 6px; }

/* --- Modal / Dialog (native <dialog>) ------------------------------------
The live demo is a <dialog> the family script opens with showModal(): the
browser puts it in the top layer, centres it in the viewport (its default
fixed position with margin: auto — so no margin or position here may
override that) and draws ::backdrop behind it. Cancel and × are submit
buttons in a <form method="dialog">, which closes it natively; Esc too.
The states matrix's static "Open" copy is a plain <div> sharing these rules. */
.cv-modal-window {
  font-family: {{typography.body_family.value}};
  box-sizing: border-box;
  max-width: min(420px, calc(100vw - 32px));
  background: var(--c-surface);
  /* Always-on edge: 1px pattern width + brand token colour. text_muted is
     guaranteed to contrast with surface (contrast-validation), so the modal
     edge stays visible even when surface == background (e.g. inside the
     surface-backed states-matrix cell). Shadow is retained as a second,
     independent separation mechanism. */
  border: 1px solid var(--c-text-muted);
  border-radius: 8px;
  padding: 20px;
  box-shadow: {{effects.shadow_lg.value}};
  color: var(--c-text);
}
/* The scrim is the one black constant the ink rewrite must not reach: a modal
   dims the page in both modes. It is written in the space-separated rgb()
   form, which the rewrite does not match (see "Neutral ink rewrite"). */
.cv-modal-window::backdrop { background: rgb(0 0 0 / 0.5); }
.cv-modal-window .cv-modal-title {
  font-family: {{typography.heading_family.value}};
  font-weight: {{typography.heading_weight.value}};
  font-size: {{typography.size_lg.value}};
  margin: 0 0 8px 0;
}
.cv-modal-window .cv-modal-body {
  font-size: 13px;
  color: var(--c-text-muted);
  margin: 0 0 16px 0;
  line-height: 1.5;
}
.cv-modal-window .cv-modal-actions {
  display: flex;
  gap: 8px;
  justify-content: flex-end;
}
/* The × anchors to the window: the open <dialog> is already fixed; only the
   static matrix copy needs a positioned box. */
div.cv-modal-window { position: relative; }
.cv-modal-close {
  position: absolute;
  top: 10px;
  right: 10px;
  background: transparent;
  border: 0;
  font-size: 18px;
  font-family: {{typography.body_family.value}};
  line-height: 1;
  cursor: pointer;
  color: var(--c-text-muted);
  padding: 4px 8px;
  border-radius: 3px;
}
.cv-modal-close:hover { color: var(--c-text); background: rgba(0,0,0,0.04); }

/* --- Icons (inline SVG, inherits currentColor) ------------------------- */
.cv-icon {
  display: inline-block;
  width: 14px;
  height: 14px;
  vertical-align: -2px;
  flex: 0 0 auto;
}
.cv-btn .cv-icon { margin-right: 6px; }

/* --- Button loading state --------------------------------------------- */
.cv-btn-loading { pointer-events: none; }
.cv-btn-loading::before {
  content: "";
  display: inline-block;
  width: 11px;
  height: 11px;
  border-radius: 50%;
  border: 2px solid currentColor;
  border-right-color: transparent;
  vertical-align: -1px;
  margin-right: 8px;
  animation: cv-spin 720ms linear infinite;
}
@keyframes cv-spin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) {
  .cv-btn-loading::before { animation: none; }
}

/* --- Page loading (overlay + ring spinner) ------------------------------
   One classic animation: a faint full ring with one primary arc turning at
   constant speed (reuses @keyframes cv-spin above). The veil is the page
   background at 75%, so the page underneath fades back in both modes. The
   overlay is decoration (aria-hidden); a separate role="status" span outside
   the busy region carries the announcement. */
.cv-pageload-actions { display: flex; flex-wrap: wrap; gap: 8px; }
.cv-pageload-region { position: relative; align-self: stretch; border-radius: 6px; overflow: hidden; }
/* The page being loaded: an empty bordered box, the height of a short table. */
.cv-pageload-box {
  box-sizing: border-box;
  height: 157px;
  background: var(--c-surface);
  border: 1px solid rgba(0,0,0,0.08);
  border-radius: 6px;
}
.cv-pageload {
  position: absolute;
  inset: 0;
  z-index: 10;
  display: flex;
  align-items: center;
  justify-content: center;
  background: color-mix(in srgb, var(--c-background) 75%, transparent);
  cursor: progress;
}
.cv-pageload[hidden] { display: none; }
.cv-pageload.cv-pageload-fixed { position: fixed; z-index: 1000; }
.cv-spinner {
  display: block;
  width: 40px;
  height: 40px;
  box-sizing: border-box;
  border-radius: 50%;
  border: 4px solid rgba(0,0,0,0.12);
  border-top-color: var(--c-primary);
  animation: cv-spin 800ms linear infinite;
}
/* Reduced motion slows the spinner instead of stopping it: a frozen ring
   reads as "stuck" (design-system-standards: keep in-flight spinners). */
@media (prefers-reduced-motion: reduce) {
  .cv-spinner { animation-duration: 2400ms; }
}
.cv-sr-only {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip: rect(0 0 0 0);
  white-space: nowrap;
  border: 0;
}

/* --- Form: required indicator ----------------------------------------- */
.cv-required {
  color: var(--c-error);
  margin-left: 2px;
  font-weight: 600;
}
.cv-field-error {
  display: inline-flex;
  align-items: center;
  gap: 4px;
}

/* --- Alerts: icon + dismiss ------------------------------------------ */
.cv-alert { align-items: center; }
.cv-alert .cv-alert-icon { flex: 0 0 auto; width: 16px; height: 16px; vertical-align: 0; }
.cv-alert-success .cv-alert-icon { color: var(--c-success); }
.cv-alert-warning .cv-alert-icon { color: var(--c-warning); }
.cv-alert-error .cv-alert-icon { color: var(--c-error); }
.cv-alert-info .cv-alert-icon { color: var(--c-info); }
.cv-alert-body { flex: 1 1 auto; min-width: 0; }
.cv-alert-dismiss,
.cv-toast-dismiss {
  flex: 0 0 auto;
  background: transparent;
  border: 0;
  font-size: 16px;
  font-family: {{typography.body_family.value}};
  line-height: 1;
  cursor: pointer;
  color: var(--c-text-muted);
  padding: 4px 8px;
  border-radius: 3px;
}
.cv-alert-dismiss:hover,
.cv-toast-dismiss:hover { color: var(--c-text); background: rgba(0,0,0,0.04); }

/* --- Data table: numeric alignment, actions column, pagination, states */
.cv-table th.cv-cell-num,
.cv-table td.cv-cell-num {
  text-align: right;
  font-variant-numeric: tabular-nums;
}
.cv-table th.cv-cell-actions,
.cv-table td.cv-cell-actions {
  text-align: right;
  white-space: nowrap;
}
.cv-table .cv-cell-actions .cv-btn {
  padding: 4px 8px;
  font-size: 12px;
  margin-left: 4px;
}
.cv-table th[aria-sort="ascending"],
.cv-table th[aria-sort="descending"] {
  color: var(--c-text);
}
.cv-table th[aria-sort="ascending"] .cv-sort-arrow,
.cv-table th[aria-sort="descending"] .cv-sort-arrow {
  color: var(--c-primary);
  opacity: 1;
}
.cv-sort-arrow.cv-sort-inactive {
  color: var(--c-text-muted);
  opacity: 0.5;
}
/* Footer = the table's own <tfoot>: one cell spanning every column, inside the
   table border. The flex layout sits on an inner div, because a display:flex
   td stops being a table cell and loses its colspan. */
.cv-table tfoot td {
  border-top: 1px solid rgba(0,0,0,0.08);
  border-bottom: 0;
}
.cv-table-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 10px;
  font-size: 12px;
  color: var(--c-text-muted);
}
.cv-pagination {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.cv-pagination .cv-btn {
  padding: 4px 10px;
  font-size: 12px;
}
.cv-pagesize {
  display: inline-flex;
  align-items: center;
  gap: 6px;
}
.cv-pagesize select {
  font-family: {{typography.body_family.value}};
  font-size: 12px;
  padding: 3px 6px;
  border: 1px solid rgba(0,0,0,0.20);
  border-radius: 3px;
  background: var(--c-surface);
  color: var(--c-text);
}
.cv-table-state {
  padding: 24px 12px;
  text-align: center;
  color: var(--c-text-muted);
  font-size: 12px;
  background: var(--c-surface);
  border-radius: 6px;
  width: 100%;
}
.cv-table-state strong {
  color: var(--c-text);
  display: block;
  margin-bottom: 4px;
  font-size: 13px;
}

/* Brand identity — `brand` is identity-only: header bar / logo strip,
   brand mark, empty-state illustration. Never a button, link, badge,
   focus ring or text colour. */
.cv-brand-strip {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 16px;
  background: var(--c-brand);
  color: var(--on-brand);
  border-radius: 6px;
  font-family: {{typography.heading_family.value}};
  font-weight: {{typography.heading_weight.value}};
  font-size: 14px;
  width: 100%;
}
.cv-brand-mark {
  width: 22px;
  height: 22px;
  border-radius: 5px;
  background: var(--c-brand);
  box-shadow: inset 0 0 0 2px var(--on-brand);
  flex: 0 0 auto;
}
.cv-brand-strip .cv-brand-mark { background: transparent; }
.cv-brand-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 16px;
  color: var(--c-text-muted);
  font-family: {{typography.body_family.value}};
  font-size: 13px;
}
.cv-brand-empty svg { width: 48px; height: 48px; color: var(--c-brand); }
.cv-brand-forbidden {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 6px 12px;
  border: 1px dashed rgba(0,0,0,0.4);
  border-radius: 6px;
  color: var(--c-text-muted);
  font-family: {{typography.body_family.value}};
  font-size: 12px;
  text-decoration: line-through;
}
.cv-brand-forbidden::before {
  content: "";
  width: 12px;
  height: 12px;
  border-radius: 3px;
  background: var(--c-brand);
}

/* Sticky brand bar — the document's own top menu (markup in
   template-design-system.html, outside <main>). The bar is `brand`; every
   label, hover tint, focus ring and underline is `on-brand`, measured
   against `brand` by the colour helper. Nothing on it uses `brand` or
   `primary` as a link colour. The Components menu is a manual popover
   anchored to its link; the brand family script shows it on mouse hover or
   keyboard focus and hides it on leave or Escape (clicks only navigate).
   The menu panel is surface-coloured and named `.brand-menu`,
   outside the `.brand-bar` on-brand rules.
   The bottom edge uses the doc chrome's --border-strong so a dark brand
   bar still separates from a dark page. */
.brand-bar {
  position: sticky;
  top: 0;
  z-index: 50;
  background: var(--c-brand);
  color: var(--on-brand);
  border-bottom: 1px solid var(--border-strong);
  box-shadow: 0 2px 8px rgba(0,0,0,0.12);
  font-family: {{typography.heading_family.value}};
}
.brand-bar-inner {
  max-width: 1200px;
  margin: 0 auto;
  padding: 0 24px;
  display: flex;
  align-items: stretch;
  gap: 20px;
  min-height: 56px;
}
.brand-bar a { color: var(--on-brand); text-decoration: none; }
.brand-bar a:focus-visible { outline: 2px solid var(--on-brand); outline-offset: -4px; border-radius: 4px; }
.brand-bar-id { display: flex; align-items: center; gap: 10px; flex: 0 0 auto; }
.brand-bar-mark {
  width: 22px;
  height: 22px;
  border-radius: 5px;
  box-shadow: inset 0 0 0 2px var(--on-brand);
  flex: 0 0 auto;
}
.brand-bar-name { font-weight: {{typography.heading_weight.value}}; font-size: 15px; }
.brand-bar-sub {
  font-size: 12px;
  opacity: 0.8;
  padding-left: 10px;
  border-left: 1px solid color-mix(in srgb, var(--on-brand) 40%, transparent);
}
.brand-bar-nav { flex: 1 1 auto; display: flex; overflow-x: auto; scrollbar-width: none; }
.brand-bar-nav > ul { list-style: none; margin: 0; padding: 0; display: flex; align-items: stretch; }
.brand-bar-nav > ul > li > a {
  display: flex;
  align-items: center;
  height: 100%;
  padding: 0 12px;
  white-space: nowrap;
  font-size: 14px;
  font-weight: 500;
  border-top: 3px solid transparent;
  border-bottom: 3px solid transparent;
  transition: background {{effects.transition_base.value}} {{effects.easing_standard.value}}, border-color {{effects.transition_base.value}} {{effects.easing_standard.value}};
}
.brand-bar-nav > ul > li > a:hover { background: color-mix(in srgb, var(--on-brand) 12%, transparent); border-bottom-color: var(--on-brand); }
.brand-bar-nav > ul > li > a:active { background: color-mix(in srgb, var(--on-brand) 20%, transparent); }

/* Components menu trigger — a sibling link (to #components), so it inherits
   the link rules above; it is also the menu's anchor. */
.brand-bar-menu-btn {
  anchor-name: --brand-menu;
  gap: 6px;
}
.brand-bar-nav li:has(.brand-menu:popover-open) .brand-bar-menu-btn {
  background: color-mix(in srgb, var(--on-brand) 12%, transparent);
  border-bottom-color: var(--on-brand);
}
.brand-bar-menu-chev { width: 10px; height: 10px; transition: transform {{effects.transition_base.value}} {{effects.easing_standard.value}}; }
.brand-bar-nav li:has(.brand-menu:popover-open) .brand-bar-menu-chev { transform: rotate(180deg); }

/* Components menu panel — a popover in the top layer, so the nav's
   overflow-x cannot clip it; anchored under the button, flipped left near
   the right edge. Surface-coloured: it reads as a menu, not as the bar. */
.brand-menu {
  inset: auto;
  margin: 0;
  position-anchor: --brand-menu;
  position-area: bottom span-right;
  position-try-fallbacks: flip-inline;
  width: 240px;
  max-height: calc(100vh - 116px);
  overflow-y: auto;
  padding: 6px;
  border: 1px solid rgba(0,0,0,0.12);
  border-radius: 8px;
  background: var(--c-surface);
  color: var(--c-text);
  box-shadow: {{effects.shadow_lg.value}};
  font-size: 14px;
}
.brand-menu ul { list-style: none; margin: 0; padding: 0; }
.brand-menu a { display: block; padding: 7px 10px; border-radius: 5px; color: var(--c-text); text-decoration: none; }
.brand-menu a:hover { background: rgba(0,0,0,0.06); }
.brand-menu a:active { background: rgba(0,0,0,0.10); }
.brand-menu a:focus-visible { outline: 2px solid var(--c-primary); outline-offset: -2px; }
.brand-menu-all { font-weight: 600; }
.brand-menu hr { border: 0; border-top: 1px solid rgba(0,0,0,0.08); margin: 6px 4px; }
/* No anchor positioning: pin the panel under the bar's left edge; the brand
   script then lets the whole bar carry the hover so the pointer can reach it. */
@supports not (position-area: bottom) {
  .brand-menu { top: 56px; left: 16px; }
  @media (max-width: 760px) { .brand-menu { top: 93px; } }
}
@media (max-width: 760px) {
  main [id] { scroll-margin-top: 108px; }
  .brand-bar-inner { flex-wrap: wrap; gap: 0 12px; padding: 0 16px; }
  .brand-bar-id { min-height: 48px; }
  .brand-bar-sub { display: none; }
  .brand-bar-nav {
    flex-basis: 100%;
    min-height: 44px;
    border-top: 1px solid color-mix(in srgb, var(--on-brand) 25%, transparent);
  }
}
```

---

## buttons

**Tokens consumed:** `colours.primary`, `colours.secondary`, `colours.error`, `colours.surface`, `colours.text`, the measured `--on-primary` / `--on-secondary` / `--on-error` labels, `typography.body_family`, `effects.transition_base`, `effects.easing_standard`.

### Live demo

```html
<div class="cv-row">
  <button type="button" class="cv-btn cv-btn-primary">Save changes</button>
  <button type="button" class="cv-btn cv-btn-secondary">Cancel</button>
  <button type="button" class="cv-btn cv-btn-ghost">Archive</button>
  <button type="button" class="cv-btn cv-btn-destructive">
    <svg class="cv-icon" viewBox="0 0 16 16" aria-hidden="true" fill="currentColor"><path d="M6 2h4v1h3v1H3V3h3V2zm-1 3h6l-.5 8.5a1.5 1.5 0 0 1-1.5 1.4H7a1.5 1.5 0 0 1-1.5-1.4L5 5zm2 1v7h1V6H7zm2 0v7h1V6H9z"/></svg>
    Delete record
  </button>
  <button type="button" class="cv-btn cv-btn-primary cv-btn-loading">Saving…</button>
  <button type="button" class="cv-btn cv-btn-primary" disabled>Disabled</button>
</div>
```

### States matrix

```html
<div class="cv-state-grid">
  <div class="cv-state-cell"><span class="cv-state-label">Default</span><button type="button" class="cv-btn cv-btn-primary">Save</button></div>
  <div class="cv-state-cell"><span class="cv-state-label">Hover</span><button type="button" class="cv-btn cv-btn-primary cv-force-hover">Save</button></div>
  <div class="cv-state-cell"><span class="cv-state-label">Active</span><button type="button" class="cv-btn cv-btn-primary cv-force-active">Save</button></div>
  <div class="cv-state-cell"><span class="cv-state-label">Focus</span><button type="button" class="cv-btn cv-btn-primary cv-force-focus">Save</button></div>
  <div class="cv-state-cell"><span class="cv-state-label">Disabled</span><button type="button" class="cv-btn cv-btn-primary cv-force-disabled">Save</button></div>
  <div class="cv-state-cell"><span class="cv-state-label">Loading</span><button type="button" class="cv-btn cv-btn-primary cv-btn-loading">Saving…</button></div>
  <div class="cv-state-cell"><span class="cv-state-label">Default</span><button type="button" class="cv-btn cv-btn-secondary">Cancel</button></div>
  <div class="cv-state-cell"><span class="cv-state-label">Hover</span><button type="button" class="cv-btn cv-btn-secondary cv-force-hover">Cancel</button></div>
  <div class="cv-state-cell"><span class="cv-state-label">Active</span><button type="button" class="cv-btn cv-btn-secondary cv-force-active">Cancel</button></div>
  <div class="cv-state-cell"><span class="cv-state-label">Focus</span><button type="button" class="cv-btn cv-btn-secondary cv-force-focus">Cancel</button></div>
  <div class="cv-state-cell"><span class="cv-state-label">Disabled</span><button type="button" class="cv-btn cv-btn-secondary cv-force-disabled">Cancel</button></div>
  <div class="cv-state-cell"><span class="cv-state-label">Default</span><button type="button" class="cv-btn cv-btn-ghost">Archive</button></div>
  <div class="cv-state-cell"><span class="cv-state-label">Hover</span><button type="button" class="cv-btn cv-btn-ghost cv-force-hover">Archive</button></div>
  <div class="cv-state-cell"><span class="cv-state-label">Active</span><button type="button" class="cv-btn cv-btn-ghost cv-force-active">Archive</button></div>
  <div class="cv-state-cell"><span class="cv-state-label">Focus</span><button type="button" class="cv-btn cv-btn-ghost cv-force-focus">Archive</button></div>
  <div class="cv-state-cell"><span class="cv-state-label">Disabled</span><button type="button" class="cv-btn cv-btn-ghost cv-force-disabled">Archive</button></div>
  <div class="cv-state-cell"><span class="cv-state-label">Default</span><button type="button" class="cv-btn cv-btn-destructive"><svg class="cv-icon" viewBox="0 0 16 16" aria-hidden="true" fill="currentColor"><path d="M6 2h4v1h3v1H3V3h3V2zm-1 3h6l-.5 8.5a1.5 1.5 0 0 1-1.5 1.4H7a1.5 1.5 0 0 1-1.5-1.4L5 5z"/></svg>Delete</button></div>
  <div class="cv-state-cell"><span class="cv-state-label">Hover</span><button type="button" class="cv-btn cv-btn-destructive cv-force-hover"><svg class="cv-icon" viewBox="0 0 16 16" aria-hidden="true" fill="currentColor"><path d="M6 2h4v1h3v1H3V3h3V2zm-1 3h6l-.5 8.5a1.5 1.5 0 0 1-1.5 1.4H7a1.5 1.5 0 0 1-1.5-1.4L5 5z"/></svg>Delete</button></div>
  <div class="cv-state-cell"><span class="cv-state-label">Active</span><button type="button" class="cv-btn cv-btn-destructive cv-force-active"><svg class="cv-icon" viewBox="0 0 16 16" aria-hidden="true" fill="currentColor"><path d="M6 2h4v1h3v1H3V3h3V2zm-1 3h6l-.5 8.5a1.5 1.5 0 0 1-1.5 1.4H7a1.5 1.5 0 0 1-1.5-1.4L5 5z"/></svg>Delete</button></div>
  <div class="cv-state-cell"><span class="cv-state-label">Focus</span><button type="button" class="cv-btn cv-btn-destructive cv-force-focus"><svg class="cv-icon" viewBox="0 0 16 16" aria-hidden="true" fill="currentColor"><path d="M6 2h4v1h3v1H3V3h3V2zm-1 3h6l-.5 8.5a1.5 1.5 0 0 1-1.5 1.4H7a1.5 1.5 0 0 1-1.5-1.4L5 5z"/></svg>Delete</button></div>
  <div class="cv-state-cell"><span class="cv-state-label">Disabled</span><button type="button" class="cv-btn cv-btn-destructive cv-force-disabled"><svg class="cv-icon" viewBox="0 0 16 16" aria-hidden="true" fill="currentColor"><path d="M6 2h4v1h3v1H3V3h3V2zm-1 3h6l-.5 8.5a1.5 1.5 0 0 1-1.5 1.4H7a1.5 1.5 0 0 1-1.5-1.4L5 5z"/></svg>Delete</button></div>
</div>
```

---

## form-inputs

**Tokens consumed:** `colours.primary`, `colours.error`, `colours.surface`, `colours.background`, `colours.text`, `colours.text_muted`, the measured `--on-primary` label, `typography.body_family`, `effects.transition_base`, `effects.easing_standard`, `effects.shadow_sm`.

### Live demo

```html
<div class="cv-row cv-row-col">
  <div class="cv-field">
    <label class="cv-field-label" for="cv-demo-text">Full name<span class="cv-required" aria-hidden="true">*</span></label>
    <input id="cv-demo-text" type="text" class="cv-input" placeholder="Jane Doe" required aria-required="true">
    <span class="cv-field-hint">First and last as on your ID.</span>
  </div>
  <div class="cv-field">
    <label class="cv-field-label" for="cv-demo-email">Work email<span class="cv-required" aria-hidden="true">*</span></label>
    <input id="cv-demo-email" type="email" class="cv-input" placeholder="name@company.com" required aria-required="true">
  </div>
  <div class="cv-field">
    <label class="cv-field-label" for="cv-demo-password">Password<span class="cv-required" aria-hidden="true">*</span></label>
    <div class="cv-password">
      <input id="cv-demo-password" type="password" class="cv-input" value="Correct-Horse-42" autocomplete="new-password" required aria-required="true" aria-describedby="cv-demo-password-hint">
      <button type="button" class="cv-password-toggle" aria-controls="cv-demo-password" aria-pressed="false" aria-label="Show password">
        <svg class="cv-password-eye" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M1.5 8S4 3.5 8 3.5 14.5 8 14.5 8 12 12.5 8 12.5 1.5 8 1.5 8z"/><circle cx="8" cy="8" r="2"/></svg>
        <svg class="cv-password-eye-off" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M6.6 3.7A6.8 6.8 0 0 1 8 3.5C12 3.5 14.5 8 14.5 8a12 12 0 0 1-1.7 2.2M4.2 4.9A11.6 11.6 0 0 0 1.5 8S4 12.5 8 12.5c1.1 0 2.1-.3 3-.8"/><path d="M6.6 6.6a2 2 0 0 0 2.8 2.8"/><path d="M2 2l12 12"/></svg>
      </button>
    </div>
    <span id="cv-demo-password-hint" class="cv-field-hint">At least 12 characters.</span>
  </div>
  <div class="cv-field">
    <label class="cv-field-label" for="cv-demo-date">Start date</label>
    <input id="cv-demo-date" type="date" class="cv-input">
    <span class="cv-field-hint">Native calendar picker — typed dates parsed per locale.</span>
  </div>
  <div class="cv-field">
    <label class="cv-field-label" for="cv-demo-textarea">Notes</label>
    <textarea id="cv-demo-textarea" class="cv-textarea" placeholder="Optional context…"></textarea>
  </div>
  <div class="cv-field">
    <label class="cv-field-label" for="cv-demo-select">Country</label>
    <select id="cv-demo-select" class="cv-select">
      <option>United Kingdom</option>
      <option>United States</option>
      <option>South Africa</option>
    </select>
  </div>
  <div class="cv-field">
    <label class="cv-field-label" for="cv-demo-search">Search cases</label>
    <div class="cv-search">
      <svg class="cv-search-icon" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="7" cy="7" r="4.5"/><path d="M10.5 10.5 14 14"/></svg>
      <input id="cv-demo-search" type="search" class="cv-input" placeholder="Name, reference or email" autocomplete="off" aria-describedby="cv-demo-search-hint">
      <button type="button" class="cv-search-clear" aria-controls="cv-demo-search" aria-label="Clear search"><svg viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"><path d="M4 4l8 8M12 4l-8 8"/></svg></button>
    </div>
    <span id="cv-demo-search-hint" class="cv-field-hint">Matches as you type.</span>
  </div>
  <div class="cv-field">
    <label class="cv-field-label" for="cv-demo-range">Risk rating</label>
    <div class="cv-range-wrap" style="--pos: 0.5556">
      <span class="cv-range-bubble" aria-hidden="true">6</span>
      <input id="cv-demo-range" type="range" class="cv-range" min="1" max="10" step="1" value="6" aria-describedby="cv-demo-range-hint">
      <div class="cv-range-scale" aria-hidden="true"><span>1</span><span>2</span><span>3</span><span>4</span><span>5</span><span class="cv-current">6</span><span>7</span><span>8</span><span>9</span><span>10</span></div>
    </div>
    <span id="cv-demo-range-hint" class="cv-field-hint">1 = negligible, 10 = critical.</span>
  </div>
  <label class="cv-check-row"><input type="checkbox" checked><span>Email me product updates</span></label>
  <label class="cv-check-row"><input type="radio" name="cv-demo-radio" checked><span>Standard delivery</span></label>
  <label class="cv-check-row"><input type="radio" name="cv-demo-radio"><span>Express delivery</span></label>
  <div class="cv-check-row">
    <label class="cv-switch">
      <input type="checkbox" checked>
      <span class="cv-switch-track"></span>
    </label>
    <span>Two-factor authentication</span>
  </div>
</div>
```

### States matrix

```html
<div class="cv-state-grid">
  <div class="cv-state-cell"><span class="cv-state-label">Default</span><input type="text" class="cv-input" value="Jane Doe"></div>
  <div class="cv-state-cell"><span class="cv-state-label">Focus</span><input type="text" class="cv-input cv-force-focus" value="Jane Doe"></div>
  <div class="cv-state-cell"><span class="cv-state-label">Error</span>
    <input type="text" class="cv-input cv-force-error" value="" aria-invalid="true" aria-describedby="cv-demo-err">
    <span id="cv-demo-err" class="cv-field-error">
      <svg class="cv-icon" viewBox="0 0 16 16" aria-hidden="true" fill="currentColor"><path d="M8 1a7 7 0 1 0 0 14A7 7 0 0 0 8 1zm-.9 3.5h1.8L8.7 9.5H7.3l-.2-5zM8 11.2a1 1 0 1 1 0 2 1 1 0 0 1 0-2z"/></svg>
      Full name is required
    </span>
  </div>
  <div class="cv-state-cell"><span class="cv-state-label">Disabled</span><input type="text" class="cv-input cv-force-disabled" value="Jane Doe" disabled></div>
  <div class="cv-state-cell"><span class="cv-state-label">Date</span><input type="date" class="cv-input"></div>
  <div class="cv-state-cell"><span class="cv-state-label">Switch off</span><label class="cv-switch"><input type="checkbox"><span class="cv-switch-track"></span></label></div>
  <div class="cv-state-cell"><span class="cv-state-label">Switch on</span><span class="cv-switch cv-force-on"><span class="cv-switch-track"></span></span></div>
  <div class="cv-state-cell"><span class="cv-state-label">Switch disabled</span><span class="cv-switch cv-force-disabled"><span class="cv-switch-track"></span></span></div>
  <div class="cv-state-cell"><span class="cv-state-label">Checkbox</span><label class="cv-check-row"><input type="checkbox" checked><span>Subscribe</span></label></div>
  <div class="cv-state-cell"><span class="cv-state-label">Radio</span><label class="cv-check-row"><input type="radio" checked><span>Choose me</span></label></div>
  <div class="cv-state-cell"><span class="cv-state-label">Slider</span><div class="cv-range-wrap" style="--pos: 0.4444"><span class="cv-range-bubble" aria-hidden="true">5</span><input type="range" class="cv-range" min="1" max="10" value="5" aria-label="Risk rating, Slider"><div class="cv-range-scale" aria-hidden="true"><span>1</span><span>2</span><span>3</span><span>4</span><span class="cv-current">5</span><span>6</span><span>7</span><span>8</span><span>9</span><span>10</span></div></div></div>
  <div class="cv-state-cell"><span class="cv-state-label">Slider hover</span><div class="cv-range-wrap" style="--pos: 0.4444"><span class="cv-range-bubble" aria-hidden="true">5</span><input type="range" class="cv-range cv-force-hover" min="1" max="10" value="5" aria-label="Risk rating, Slider hover"><div class="cv-range-scale" aria-hidden="true"><span>1</span><span>2</span><span>3</span><span>4</span><span class="cv-current">5</span><span>6</span><span>7</span><span>8</span><span>9</span><span>10</span></div></div></div>
  <div class="cv-state-cell"><span class="cv-state-label">Slider dragging</span><div class="cv-range-wrap" style="--pos: 0.4444"><span class="cv-range-bubble" aria-hidden="true">5</span><input type="range" class="cv-range cv-force-active" min="1" max="10" value="5" aria-label="Risk rating, Slider dragging"><div class="cv-range-scale" aria-hidden="true"><span>1</span><span>2</span><span>3</span><span>4</span><span class="cv-current">5</span><span>6</span><span>7</span><span>8</span><span>9</span><span>10</span></div></div></div>
  <div class="cv-state-cell"><span class="cv-state-label">Slider focus</span><div class="cv-range-wrap" style="--pos: 0.4444"><span class="cv-range-bubble" aria-hidden="true">5</span><input type="range" class="cv-range cv-force-focus" min="1" max="10" value="5" aria-label="Risk rating, Slider focus"><div class="cv-range-scale" aria-hidden="true"><span>1</span><span>2</span><span>3</span><span>4</span><span class="cv-current">5</span><span>6</span><span>7</span><span>8</span><span>9</span><span>10</span></div></div></div>
  <div class="cv-state-cell"><span class="cv-state-label">Slider disabled</span><div class="cv-range-wrap cv-force-disabled" style="--pos: 0.4444"><span class="cv-range-bubble" aria-hidden="true">5</span><input type="range" class="cv-range" min="1" max="10" value="5" aria-label="Risk rating, Slider disabled" disabled><div class="cv-range-scale" aria-hidden="true"><span>1</span><span>2</span><span>3</span><span>4</span><span class="cv-current">5</span><span>6</span><span>7</span><span>8</span><span>9</span><span>10</span></div></div></div>
  <div class="cv-state-cell"><span class="cv-state-label">Slider min</span><div class="cv-range-wrap" style="--pos: 0"><span class="cv-range-bubble" aria-hidden="true">1</span><input type="range" class="cv-range" min="1" max="10" value="1" aria-label="Risk rating, Slider min"><div class="cv-range-scale" aria-hidden="true"><span class="cv-current">1</span><span>2</span><span>3</span><span>4</span><span>5</span><span>6</span><span>7</span><span>8</span><span>9</span><span>10</span></div></div></div>
  <div class="cv-state-cell"><span class="cv-state-label">Slider max</span><div class="cv-range-wrap" style="--pos: 1"><span class="cv-range-bubble" aria-hidden="true">10</span><input type="range" class="cv-range" min="1" max="10" value="10" aria-label="Risk rating, Slider max"><div class="cv-range-scale" aria-hidden="true"><span>1</span><span>2</span><span>3</span><span>4</span><span>5</span><span>6</span><span>7</span><span>8</span><span>9</span><span class="cv-current">10</span></div></div></div>
  <div class="cv-state-cell"><span class="cv-state-label">Password</span><div class="cv-password"><input type="password" class="cv-input" value="Correct-Horse-42" aria-label="Password, Password"><button type="button" class="cv-password-toggle" aria-pressed="false" aria-label="Show password"><svg class="cv-password-eye" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M1.5 8S4 3.5 8 3.5 14.5 8 14.5 8 12 12.5 8 12.5 1.5 8 1.5 8z"/><circle cx="8" cy="8" r="2"/></svg><svg class="cv-password-eye-off" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M6.6 3.7A6.8 6.8 0 0 1 8 3.5C12 3.5 14.5 8 14.5 8a12 12 0 0 1-1.7 2.2M4.2 4.9A11.6 11.6 0 0 0 1.5 8S4 12.5 8 12.5c1.1 0 2.1-.3 3-.8"/><path d="M6.6 6.6a2 2 0 0 0 2.8 2.8"/><path d="M2 2l12 12"/></svg></button></div></div>
  <div class="cv-state-cell"><span class="cv-state-label">Password shown</span><div class="cv-password"><input type="text" class="cv-input" value="Correct-Horse-42" aria-label="Password, Password shown"><button type="button" class="cv-password-toggle" aria-pressed="true" aria-label="Show password"><svg class="cv-password-eye" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M1.5 8S4 3.5 8 3.5 14.5 8 14.5 8 12 12.5 8 12.5 1.5 8 1.5 8z"/><circle cx="8" cy="8" r="2"/></svg><svg class="cv-password-eye-off" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M6.6 3.7A6.8 6.8 0 0 1 8 3.5C12 3.5 14.5 8 14.5 8a12 12 0 0 1-1.7 2.2M4.2 4.9A11.6 11.6 0 0 0 1.5 8S4 12.5 8 12.5c1.1 0 2.1-.3 3-.8"/><path d="M6.6 6.6a2 2 0 0 0 2.8 2.8"/><path d="M2 2l12 12"/></svg></button></div></div>
  <div class="cv-state-cell"><span class="cv-state-label">Password focus</span><div class="cv-password"><input type="password" class="cv-input cv-force-focus" value="Correct-Horse-42" aria-label="Password, Password focus"><button type="button" class="cv-password-toggle" aria-pressed="false" aria-label="Show password"><svg class="cv-password-eye" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M1.5 8S4 3.5 8 3.5 14.5 8 14.5 8 12 12.5 8 12.5 1.5 8 1.5 8z"/><circle cx="8" cy="8" r="2"/></svg><svg class="cv-password-eye-off" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M6.6 3.7A6.8 6.8 0 0 1 8 3.5C12 3.5 14.5 8 14.5 8a12 12 0 0 1-1.7 2.2M4.2 4.9A11.6 11.6 0 0 0 1.5 8S4 12.5 8 12.5c1.1 0 2.1-.3 3-.8"/><path d="M6.6 6.6a2 2 0 0 0 2.8 2.8"/><path d="M2 2l12 12"/></svg></button></div></div>
  <div class="cv-state-cell"><span class="cv-state-label">Eye hover</span><div class="cv-password"><input type="password" class="cv-input" value="Correct-Horse-42" aria-label="Password, Eye hover"><button type="button" class="cv-password-toggle cv-force-hover" aria-pressed="false" aria-label="Show password"><svg class="cv-password-eye" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M1.5 8S4 3.5 8 3.5 14.5 8 14.5 8 12 12.5 8 12.5 1.5 8 1.5 8z"/><circle cx="8" cy="8" r="2"/></svg><svg class="cv-password-eye-off" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M6.6 3.7A6.8 6.8 0 0 1 8 3.5C12 3.5 14.5 8 14.5 8a12 12 0 0 1-1.7 2.2M4.2 4.9A11.6 11.6 0 0 0 1.5 8S4 12.5 8 12.5c1.1 0 2.1-.3 3-.8"/><path d="M6.6 6.6a2 2 0 0 0 2.8 2.8"/><path d="M2 2l12 12"/></svg></button></div></div>
  <div class="cv-state-cell"><span class="cv-state-label">Eye focus</span><div class="cv-password"><input type="password" class="cv-input" value="Correct-Horse-42" aria-label="Password, Eye focus"><button type="button" class="cv-password-toggle cv-force-focus" aria-pressed="false" aria-label="Show password"><svg class="cv-password-eye" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M1.5 8S4 3.5 8 3.5 14.5 8 14.5 8 12 12.5 8 12.5 1.5 8 1.5 8z"/><circle cx="8" cy="8" r="2"/></svg><svg class="cv-password-eye-off" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M6.6 3.7A6.8 6.8 0 0 1 8 3.5C12 3.5 14.5 8 14.5 8a12 12 0 0 1-1.7 2.2M4.2 4.9A11.6 11.6 0 0 0 1.5 8S4 12.5 8 12.5c1.1 0 2.1-.3 3-.8"/><path d="M6.6 6.6a2 2 0 0 0 2.8 2.8"/><path d="M2 2l12 12"/></svg></button></div></div>
  <div class="cv-state-cell"><span class="cv-state-label">Password error</span><div class="cv-password"><input type="password" class="cv-input cv-force-error" value="short" aria-label="Password, Password error" aria-invalid="true"><button type="button" class="cv-password-toggle" aria-pressed="false" aria-label="Show password"><svg class="cv-password-eye" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M1.5 8S4 3.5 8 3.5 14.5 8 14.5 8 12 12.5 8 12.5 1.5 8 1.5 8z"/><circle cx="8" cy="8" r="2"/></svg><svg class="cv-password-eye-off" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M6.6 3.7A6.8 6.8 0 0 1 8 3.5C12 3.5 14.5 8 14.5 8a12 12 0 0 1-1.7 2.2M4.2 4.9A11.6 11.6 0 0 0 1.5 8S4 12.5 8 12.5c1.1 0 2.1-.3 3-.8"/><path d="M6.6 6.6a2 2 0 0 0 2.8 2.8"/><path d="M2 2l12 12"/></svg></button></div><span class="cv-field-error"><svg class="cv-icon" viewBox="0 0 16 16" aria-hidden="true" fill="currentColor"><path d="M8 1a7 7 0 1 0 0 14A7 7 0 0 0 8 1zm-.9 3.5h1.8L8.7 9.5H7.3l-.2-5zM8 11.2a1 1 0 1 1 0 2 1 1 0 0 1 0-2z"/></svg>Use at least 12 characters</span></div>
  <div class="cv-state-cell"><span class="cv-state-label">Password disabled</span><div class="cv-password"><input type="password" class="cv-input cv-force-disabled" value="Correct-Horse-42" aria-label="Password, Password disabled" disabled><button type="button" class="cv-password-toggle" aria-pressed="false" aria-label="Show password" disabled><svg class="cv-password-eye" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M1.5 8S4 3.5 8 3.5 14.5 8 14.5 8 12 12.5 8 12.5 1.5 8 1.5 8z"/><circle cx="8" cy="8" r="2"/></svg><svg class="cv-password-eye-off" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M6.6 3.7A6.8 6.8 0 0 1 8 3.5C12 3.5 14.5 8 14.5 8a12 12 0 0 1-1.7 2.2M4.2 4.9A11.6 11.6 0 0 0 1.5 8S4 12.5 8 12.5c1.1 0 2.1-.3 3-.8"/><path d="M6.6 6.6a2 2 0 0 0 2.8 2.8"/><path d="M2 2l12 12"/></svg></button></div></div>
  <div class="cv-state-cell"><span class="cv-state-label">Search empty</span><div class="cv-search"><svg class="cv-search-icon" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="7" cy="7" r="4.5"/><path d="M10.5 10.5 14 14"/></svg><input type="search" class="cv-input" placeholder="Search" aria-label="Search, Search empty"><button type="button" class="cv-search-clear" aria-label="Clear search"><svg viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"><path d="M4 4l8 8M12 4l-8 8"/></svg></button></div></div>
  <div class="cv-state-cell"><span class="cv-state-label">Search filled</span><div class="cv-search"><svg class="cv-search-icon" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="7" cy="7" r="4.5"/><path d="M10.5 10.5 14 14"/></svg><input type="search" class="cv-input" placeholder="Search" value="Acme Ltd" aria-label="Search, Search filled"><button type="button" class="cv-search-clear" aria-label="Clear search"><svg viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"><path d="M4 4l8 8M12 4l-8 8"/></svg></button></div></div>
  <div class="cv-state-cell"><span class="cv-state-label">Search focus</span><div class="cv-search"><svg class="cv-search-icon" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="7" cy="7" r="4.5"/><path d="M10.5 10.5 14 14"/></svg><input type="search" class="cv-input cv-force-focus" placeholder="Search" value="Acme Ltd" aria-label="Search, Search focus"><button type="button" class="cv-search-clear" aria-label="Clear search"><svg viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"><path d="M4 4l8 8M12 4l-8 8"/></svg></button></div></div>
  <div class="cv-state-cell"><span class="cv-state-label">Clear hover</span><div class="cv-search"><svg class="cv-search-icon" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="7" cy="7" r="4.5"/><path d="M10.5 10.5 14 14"/></svg><input type="search" class="cv-input" placeholder="Search" value="Acme Ltd" aria-label="Search, Clear hover"><button type="button" class="cv-search-clear cv-force-hover" aria-label="Clear search"><svg viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"><path d="M4 4l8 8M12 4l-8 8"/></svg></button></div></div>
  <div class="cv-state-cell"><span class="cv-state-label">Clear focus</span><div class="cv-search"><svg class="cv-search-icon" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="7" cy="7" r="4.5"/><path d="M10.5 10.5 14 14"/></svg><input type="search" class="cv-input" placeholder="Search" value="Acme Ltd" aria-label="Search, Clear focus"><button type="button" class="cv-search-clear cv-force-focus" aria-label="Clear search"><svg viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"><path d="M4 4l8 8M12 4l-8 8"/></svg></button></div></div>
  <div class="cv-state-cell"><span class="cv-state-label">Search disabled</span><div class="cv-search"><svg class="cv-search-icon" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="7" cy="7" r="4.5"/><path d="M10.5 10.5 14 14"/></svg><input type="search" class="cv-input cv-force-disabled" placeholder="Search" value="Acme Ltd" aria-label="Search, Search disabled" disabled><button type="button" class="cv-search-clear" aria-label="Clear search" disabled><svg viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round"><path d="M4 4l8 8M12 4l-8 8"/></svg></button></div></div>
</div>
```

### Script

```js
(() => {
  for (const input of document.querySelectorAll('.cv-range')) {
    const wrap = input.closest('.cv-range-wrap');
    if (!wrap) continue;
    const bubble = wrap.querySelector('.cv-range-bubble');
    const numbers = wrap.querySelectorAll('.cv-range-scale span');
    const min = Number(input.min);
    const max = Number(input.max);
    const sync = () => {
      const v = Number(input.value);
      wrap.style.setProperty('--pos', String((v - min) / (max - min)));
      if (bubble) bubble.textContent = String(v);
      numbers.forEach((n, i) => n.classList.toggle('cv-current', i + min === v));
    };
    input.addEventListener('input', sync);
    sync();
  }
  for (const toggle of document.querySelectorAll('.cv-password-toggle')) {
    const input = toggle.closest('.cv-password')?.querySelector('.cv-input');
    if (!input) continue;
    toggle.addEventListener('click', () => {
      const show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      toggle.setAttribute('aria-pressed', String(show));
    });
  }
  for (const clear of document.querySelectorAll('.cv-search-clear')) {
    const input = clear.closest('.cv-search')?.querySelector('.cv-input');
    if (!input) continue;
    const empty = () => {
      input.value = '';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.focus();
    };
    clear.addEventListener('click', empty);
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && input.value) {
        e.preventDefault();
        empty();
      }
    });
  }
})();
```

---

## alerts

**Tokens consumed:** `colours.success`, `colours.warning`, `colours.error`, `colours.info`, `colours.surface`, `colours.text`, `typography.body_family`.

### Live demo

```html
<div class="cv-row cv-row-col">
  <div class="cv-alert cv-alert-success" role="status">
    <svg class="cv-icon cv-alert-icon" viewBox="0 0 16 16" aria-hidden="true" fill="currentColor"><path d="M8 1a7 7 0 1 0 0 14A7 7 0 0 0 8 1zm3.5 4.7-4 5.3a.7.7 0 0 1-1 .1L4 8.5l1-1 1.9 2 3.4-4.5 1.2.7z"/></svg>
    <div class="cv-alert-body"><strong>Saved.</strong> Your changes were saved.</div>
    <button type="button" class="cv-alert-dismiss" aria-label="Dismiss">×</button>
  </div>
  <div class="cv-alert cv-alert-warning" role="status">
    <svg class="cv-icon cv-alert-icon" viewBox="0 0 16 16" aria-hidden="true" fill="currentColor"><path d="M7.1 1.7a1 1 0 0 1 1.8 0l6 11A1 1 0 0 1 14 14H2a1 1 0 0 1-.9-1.3l6-11zM8 5v4h1V5H8zm0 5.5a.8.8 0 1 0 0 1.6.8.8 0 0 0 0-1.6z"/></svg>
    <div class="cv-alert-body"><strong>Heads up.</strong> Your session expires in 5 minutes.</div>
    <button type="button" class="cv-alert-dismiss" aria-label="Dismiss">×</button>
  </div>
  <div class="cv-alert cv-alert-error" role="alert">
    <svg class="cv-icon cv-alert-icon" viewBox="0 0 16 16" aria-hidden="true" fill="currentColor"><path d="M8 1a7 7 0 1 0 0 14A7 7 0 0 0 8 1zM5.6 5l2.4 2.4L10.4 5l1 1L9 8.4l2.4 2.5-1 1L8 9.4 5.6 12l-1-1 2.4-2.5L4.6 6l1-1z"/></svg>
    <div class="cv-alert-body"><strong>Couldn't reach the server.</strong> Check your connection and try again.</div>
  </div>
  <div class="cv-alert cv-alert-info" role="status">
    <svg class="cv-icon cv-alert-icon" viewBox="0 0 16 16" aria-hidden="true" fill="currentColor"><path d="M8 1a7 7 0 1 0 0 14A7 7 0 0 0 8 1zM8 4.2a.9.9 0 1 1 0 1.8.9.9 0 0 1 0-1.8zM7.2 7h1.6v4.8h.9V13H6.3v-1.2h.9V8.2h-.9V7h.9z"/></svg>
    <div class="cv-alert-body"><strong>FYI.</strong> A new version of the dashboard is available.</div>
    <button type="button" class="cv-alert-dismiss" aria-label="Dismiss">×</button>
  </div>
</div>
```

### States matrix

```html
<div class="cv-state-grid">
  <div class="cv-state-cell"><span class="cv-state-label">Success</span><div class="cv-alert cv-alert-success"><svg class="cv-icon cv-alert-icon" viewBox="0 0 16 16" aria-hidden="true" fill="currentColor"><path d="M8 1a7 7 0 1 0 0 14A7 7 0 0 0 8 1zm3.5 4.7-4 5.3a.7.7 0 0 1-1 .1L4 8.5l1-1 1.9 2 3.4-4.5 1.2.7z"/></svg><div class="cv-alert-body"><strong>Saved.</strong></div></div></div>
  <div class="cv-state-cell"><span class="cv-state-label">Warning</span><div class="cv-alert cv-alert-warning"><svg class="cv-icon cv-alert-icon" viewBox="0 0 16 16" aria-hidden="true" fill="currentColor"><path d="M7.1 1.7a1 1 0 0 1 1.8 0l6 11A1 1 0 0 1 14 14H2a1 1 0 0 1-.9-1.3l6-11zM8 5v4h1V5H8zm0 5.5a.8.8 0 1 0 0 1.6.8.8 0 0 0 0-1.6z"/></svg><div class="cv-alert-body"><strong>Heads up.</strong></div></div></div>
  <div class="cv-state-cell"><span class="cv-state-label">Error</span><div class="cv-alert cv-alert-error"><svg class="cv-icon cv-alert-icon" viewBox="0 0 16 16" aria-hidden="true" fill="currentColor"><path d="M8 1a7 7 0 1 0 0 14A7 7 0 0 0 8 1zM5.6 5l2.4 2.4L10.4 5l1 1L9 8.4l2.4 2.5-1 1L8 9.4 5.6 12l-1-1 2.4-2.5L4.6 6l1-1z"/></svg><div class="cv-alert-body"><strong>Error.</strong></div></div></div>
  <div class="cv-state-cell"><span class="cv-state-label">Info</span><div class="cv-alert cv-alert-info"><svg class="cv-icon cv-alert-icon" viewBox="0 0 16 16" aria-hidden="true" fill="currentColor"><path d="M8 1a7 7 0 1 0 0 14A7 7 0 0 0 8 1zM8 4.2a.9.9 0 1 1 0 1.8.9.9 0 0 1 0-1.8zM7.2 7h1.6v4.8h.9V13H6.3v-1.2h.9V8.2h-.9V7h.9z"/></svg><div class="cv-alert-body"><strong>FYI.</strong></div></div></div>
</div>
```

---

## toasts

**Tokens consumed:** `colours.success`, `colours.warning`, `colours.error`, `colours.info`, `colours.primary`, `colours.surface`, `colours.text`, `colours.text_muted`, `typography.body_family`, `effects.shadow_lg`.

### Live demo

```html
<div class="cv-row cv-row-col">
  <div class="cv-toast cv-toast-success" role="status">
    <svg class="cv-icon cv-toast-icon" viewBox="0 0 16 16" aria-hidden="true" fill="currentColor"><path d="M8 1a7 7 0 1 0 0 14A7 7 0 0 0 8 1zm3.5 4.7-4 5.3a.7.7 0 0 1-1 .1L4 8.5l1-1 1.9 2 3.4-4.5 1.2.7z"/></svg>
    <div class="cv-toast-body">Record archived.</div>
    <button type="button" class="cv-toast-action">Undo</button>
    <button type="button" class="cv-toast-dismiss" aria-label="Dismiss">×</button>
  </div>
  <div class="cv-toast cv-toast-error" role="alert">
    <svg class="cv-icon cv-toast-icon" viewBox="0 0 16 16" aria-hidden="true" fill="currentColor"><path d="M8 1a7 7 0 1 0 0 14A7 7 0 0 0 8 1zM5.6 5l2.4 2.4L10.4 5l1 1L9 8.4l2.4 2.5-1 1L8 9.4 5.6 12l-1-1 2.4-2.5L4.6 6l1-1z"/></svg>
    <div class="cv-toast-body">Couldn't save the record.</div>
    <button type="button" class="cv-toast-action">Retry</button>
    <button type="button" class="cv-toast-dismiss" aria-label="Dismiss">×</button>
  </div>
  <div class="cv-toast cv-toast-info" role="status">
    <svg class="cv-icon cv-toast-icon" viewBox="0 0 16 16" aria-hidden="true" fill="currentColor"><path d="M8 1a7 7 0 1 0 0 14A7 7 0 0 0 8 1zM8 4.2a.9.9 0 1 1 0 1.8.9.9 0 0 1 0-1.8zM7.2 7h1.6v4.8h.9V13H6.3v-1.2h.9V8.2h-.9V7h.9z"/></svg>
    <div class="cv-toast-body">Export started. You can keep working.</div>
    <button type="button" class="cv-toast-dismiss" aria-label="Dismiss">×</button>
  </div>
</div>
```

### States matrix

```html
<div class="cv-state-grid">
  <div class="cv-state-cell"><span class="cv-state-label">Success</span><div class="cv-toast cv-toast-success"><svg class="cv-icon cv-toast-icon" viewBox="0 0 16 16" aria-hidden="true" fill="currentColor"><path d="M8 1a7 7 0 1 0 0 14A7 7 0 0 0 8 1zm3.5 4.7-4 5.3a.7.7 0 0 1-1 .1L4 8.5l1-1 1.9 2 3.4-4.5 1.2.7z"/></svg><div class="cv-toast-body">Saved.</div></div></div>
  <div class="cv-state-cell"><span class="cv-state-label">Warning</span><div class="cv-toast cv-toast-warning"><svg class="cv-icon cv-toast-icon" viewBox="0 0 16 16" aria-hidden="true" fill="currentColor"><path d="M7.1 1.7a1 1 0 0 1 1.8 0l6 11A1 1 0 0 1 14 14H2a1 1 0 0 1-.9-1.3l6-11zM8 5v4h1V5H8zm0 5.5a.8.8 0 1 0 0 1.6.8.8 0 0 0 0-1.6z"/></svg><div class="cv-toast-body">Heads up.</div></div></div>
  <div class="cv-state-cell"><span class="cv-state-label">Error</span><div class="cv-toast cv-toast-error"><svg class="cv-icon cv-toast-icon" viewBox="0 0 16 16" aria-hidden="true" fill="currentColor"><path d="M8 1a7 7 0 1 0 0 14A7 7 0 0 0 8 1zM5.6 5l2.4 2.4L10.4 5l1 1L9 8.4l2.4 2.5-1 1L8 9.4 5.6 12l-1-1 2.4-2.5L4.6 6l1-1z"/></svg><div class="cv-toast-body">Error.</div></div></div>
  <div class="cv-state-cell"><span class="cv-state-label">Info</span><div class="cv-toast cv-toast-info"><svg class="cv-icon cv-toast-icon" viewBox="0 0 16 16" aria-hidden="true" fill="currentColor"><path d="M8 1a7 7 0 1 0 0 14A7 7 0 0 0 8 1zM8 4.2a.9.9 0 1 1 0 1.8.9.9 0 0 1 0-1.8zM7.2 7h1.6v4.8h.9V13H6.3v-1.2h.9V8.2h-.9V7h.9z"/></svg><div class="cv-toast-body">FYI.</div></div></div>
</div>
```

---

## badges

**Tokens consumed:** `colours.success`, `colours.warning`, `colours.error`, `colours.info`, `colours.surface`, `colours.text`, `typography.body_family`.

### Live demo

```html
<div class="cv-row">
  <span class="cv-badge cv-badge-success">Active</span>
  <span class="cv-badge cv-badge-warning">Pending</span>
  <span class="cv-badge cv-badge-error">Failed</span>
  <span class="cv-badge cv-badge-info">Beta</span>
  <span class="cv-badge cv-badge-neutral">Draft</span>
</div>
```

### States matrix

```html
<div class="cv-state-grid">
  <div class="cv-state-cell"><span class="cv-state-label">Success</span><span class="cv-badge cv-badge-success">Active</span></div>
  <div class="cv-state-cell"><span class="cv-state-label">Warning</span><span class="cv-badge cv-badge-warning">Pending</span></div>
  <div class="cv-state-cell"><span class="cv-state-label">Error</span><span class="cv-badge cv-badge-error">Failed</span></div>
  <div class="cv-state-cell"><span class="cv-state-label">Info</span><span class="cv-badge cv-badge-info">Beta</span></div>
  <div class="cv-state-cell"><span class="cv-state-label">Neutral</span><span class="cv-badge cv-badge-neutral">Draft</span></div>
</div>
```

---

## cards

**Tokens consumed:** `colours.surface`, `colours.text`, `colours.text_muted`, `typography.heading_family`, `typography.body_family`, `typography.size_lg`, `effects.shadow_sm`, `effects.shadow_md`, `effects.transition_base`, `effects.easing_standard`.

### Live demo

```html
<div class="cv-row">
  <div class="cv-card">
    <div class="cv-card-title">Customer record</div>
    <div class="cv-card-body">Hover this card to see the elevation animate from <code>shadow-sm</code> to <code>shadow-md</code> using the brand's transition timing.</div>
    <div class="cv-card-actions">
      <button type="button" class="cv-btn cv-btn-primary">Open</button>
      <button type="button" class="cv-btn cv-btn-ghost">Archive</button>
    </div>
  </div>
  <div class="cv-card">
    <div class="cv-card-title">Order #4821</div>
    <div class="cv-card-body">Shipped 2 hours ago. Expected delivery tomorrow.</div>
    <div class="cv-card-actions">
      <button type="button" class="cv-btn cv-btn-secondary">Track</button>
    </div>
  </div>
</div>
```

### States matrix

```html
<div class="cv-state-grid">
  <div class="cv-state-cell"><span class="cv-state-label">Resting</span>
    <div class="cv-card">
      <div class="cv-card-title">Resting</div>
      <div class="cv-card-body">shadow-sm</div>
    </div>
  </div>
  <div class="cv-state-cell"><span class="cv-state-label">Hover</span>
    <div class="cv-card cv-force-hover">
      <div class="cv-card-title">Hover</div>
      <div class="cv-card-body">shadow-md</div>
    </div>
  </div>
</div>
```

---

## data-table

**Tokens consumed:** `colours.surface`, `colours.background`, `colours.text`, `colours.text_muted`, `colours.primary`, `typography.body_family`, `effects.shadow_sm`, `effects.transition_base`, `effects.easing_standard`.

### Live demo

```html
<div class="cv-row cv-row-col">
  <table class="cv-table" aria-label="Customer records">
    <thead>
      <tr>
        <th aria-sort="ascending">Name <span class="cv-sort-arrow">▲</span></th>
        <th aria-sort="none">Status <span class="cv-sort-arrow cv-sort-inactive">⇅</span></th>
        <th aria-sort="none">Updated <span class="cv-sort-arrow cv-sort-inactive">⇅</span></th>
        <th aria-sort="none">Owner <span class="cv-sort-arrow cv-sort-inactive">⇅</span></th>
        <th aria-sort="none" class="cv-cell-num">Value <span class="cv-sort-arrow cv-sort-inactive">⇅</span></th>
        <th class="cv-cell-actions">Actions</th>
      </tr>
    </thead>
    <tbody>
      <tr>
        <td>Acme Corp.</td>
        <td><span class="cv-badge cv-badge-success">Active</span></td>
        <td>2 hours ago</td>
        <td>J. Doe</td>
        <td class="cv-cell-num">£12,480</td>
        <td class="cv-cell-actions">
          <button type="button" class="cv-btn cv-btn-ghost">View</button>
          <button type="button" class="cv-btn cv-btn-ghost">Edit</button>
        </td>
      </tr>
      <tr class="cv-row-selected">
        <td>Globex Ltd.</td>
        <td><span class="cv-badge cv-badge-warning">Pending</span></td>
        <td>1 day ago</td>
        <td>A. Smith</td>
        <td class="cv-cell-num">£8,120</td>
        <td class="cv-cell-actions">
          <button type="button" class="cv-btn cv-btn-ghost">View</button>
          <button type="button" class="cv-btn cv-btn-ghost">Edit</button>
        </td>
      </tr>
      <tr>
        <td>Initech</td>
        <td><span class="cv-badge cv-badge-error">Failed</span></td>
        <td>3 days ago</td>
        <td>M. Mole</td>
        <td class="cv-cell-num">£430</td>
        <td class="cv-cell-actions">
          <button type="button" class="cv-btn cv-btn-ghost">View</button>
          <button type="button" class="cv-btn cv-btn-ghost">Edit</button>
        </td>
      </tr>
      <tr>
        <td>Umbrella plc.</td>
        <td><span class="cv-badge cv-badge-info">Beta</span></td>
        <td>5 days ago</td>
        <td>R. Park</td>
        <td class="cv-cell-num">£24,900</td>
        <td class="cv-cell-actions">
          <button type="button" class="cv-btn cv-btn-ghost">View</button>
          <button type="button" class="cv-btn cv-btn-ghost">Edit</button>
        </td>
      </tr>
    </tbody>
    <tfoot>
      <tr>
        <td colspan="6">
          <div class="cv-table-footer">
            <span>Showing 1–4 of 240 records</span>
            <div class="cv-pagination" role="navigation" aria-label="Pagination">
              <button type="button" class="cv-btn cv-btn-ghost">‹ Back</button>
              <span>Page 1 of 12</span>
              <button type="button" class="cv-btn cv-btn-ghost">Next ›</button>
            </div>
            <label class="cv-pagesize">
              <span>Rows per page</span>
              <select aria-label="Rows per page">
                <option>5</option>
                <option>10</option>
                <option selected>20</option>
                <option>50</option>
              </select>
            </label>
          </div>
        </td>
      </tr>
    </tfoot>
  </table>
</div>
```

### States matrix

```html
<div class="cv-state-grid">
  <div class="cv-state-cell"><span class="cv-state-label">Header hover</span>
    <table class="cv-table"><thead><tr><th class="cv-force-hover">Name <span class="cv-sort-arrow">▲</span></th></tr></thead></table>
  </div>
  <div class="cv-state-cell"><span class="cv-state-label">Sort inactive</span>
    <table class="cv-table"><thead><tr><th>Owner <span class="cv-sort-arrow cv-sort-inactive">⇅</span></th></tr></thead></table>
  </div>
  <div class="cv-state-cell"><span class="cv-state-label">Row hover</span>
    <table class="cv-table"><tbody><tr class="cv-force-hover"><td>Hovered row</td></tr></tbody></table>
  </div>
  <div class="cv-state-cell"><span class="cv-state-label">Row selected</span>
    <table class="cv-table"><tbody><tr class="cv-force-selected"><td>Selected row</td></tr></tbody></table>
  </div>
  <div class="cv-state-cell"><span class="cv-state-label">Zebra row</span>
    <table class="cv-table"><tbody><tr><td>Odd row</td></tr><tr><td>Even row</td></tr></tbody></table>
  </div>
  <div class="cv-state-cell"><span class="cv-state-label">Empty</span>
    <div class="cv-table-state"><strong>No records yet</strong>Add your first customer to get started.</div>
  </div>
  <div class="cv-state-cell"><span class="cv-state-label">Loading</span>
    <div class="cv-table-state"><strong>Loading…</strong>Fetching records.</div>
  </div>
  <div class="cv-state-cell"><span class="cv-state-label">Error</span>
    <div class="cv-table-state"><strong>Couldn't load records</strong>Check your connection and try again.</div>
  </div>
</div>
```

---

## list

**Tokens consumed:** `colours.surface`, `colours.text`, `colours.text_muted`, `colours.primary`, `typography.body_family`, `effects.transition_base`, `effects.easing_standard`.

**Note:** every enabled row links to the live-demo row (`#cv-list-demo`), so clicking one keeps the control on screen. The selected row is marked `aria-current="true"`. The disabled row has no `href` (out of the tab order) and carries `role="link"` + `aria-disabled="true"`. The main line and the status line truncate independently; a truncated row carries its full main text in `title`. The status line is muted at rest and switches to the text colour on hover, pressed and selected rows, so it keeps 4.5:1 on every tint. The chevron is decorative (`aria-hidden`).

### Live demo

```html
<div class="cv-row" id="cv-list-demo">
  <ul class="cv-list" aria-label="Customers">
    <li><a class="cv-list-item" href="#cv-list-demo"><span class="cv-list-text"><span class="cv-list-label">Acme Corp.</span><span class="cv-list-meta">Active</span></span><svg class="cv-list-icon" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3.5 10.5 8 6 12.5"/></svg></a></li>
    <li><a class="cv-list-item" href="#cv-list-demo" aria-current="true"><span class="cv-list-text"><span class="cv-list-label">Globex Industries</span><span class="cv-list-meta">Onboarding</span></span><svg class="cv-list-icon" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3.5 10.5 8 6 12.5"/></svg></a></li>
    <li><a class="cv-list-item" href="#cv-list-demo"><span class="cv-list-text"><span class="cv-list-label">Initech</span><span class="cv-list-meta">On hold</span></span><svg class="cv-list-icon" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3.5 10.5 8 6 12.5"/></svg></a></li>
    <li><a class="cv-list-item" href="#cv-list-demo" title="Northwind Traders International Holdings and Logistics Group"><span class="cv-list-text"><span class="cv-list-label">Northwind Traders International Holdings and Logistics Group</span><span class="cv-list-meta">Overdue</span></span><svg class="cv-list-icon" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3.5 10.5 8 6 12.5"/></svg></a></li>
    <li><a class="cv-list-item" role="link" aria-disabled="true"><span class="cv-list-text"><span class="cv-list-label">Umbrella Ltd.</span><span class="cv-list-meta">Archived</span></span><svg class="cv-list-icon" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3.5 10.5 8 6 12.5"/></svg></a></li>
  </ul>
</div>
```

### States matrix

```html
<div class="cv-state-grid">
  <div class="cv-state-cell"><span class="cv-state-label">Default</span>
    <ul class="cv-list"><li><a class="cv-list-item" href="#cv-list-demo"><span class="cv-list-text"><span class="cv-list-label">Acme Corp.</span><span class="cv-list-meta">Active</span></span><svg class="cv-list-icon" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3.5 10.5 8 6 12.5"/></svg></a></li></ul></div>
  <div class="cv-state-cell"><span class="cv-state-label">Hover</span>
    <ul class="cv-list"><li><a class="cv-list-item cv-force-hover" href="#cv-list-demo"><span class="cv-list-text"><span class="cv-list-label">Acme Corp.</span><span class="cv-list-meta">Active</span></span><svg class="cv-list-icon" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3.5 10.5 8 6 12.5"/></svg></a></li></ul></div>
  <div class="cv-state-cell"><span class="cv-state-label">Pressed</span>
    <ul class="cv-list"><li><a class="cv-list-item cv-force-active" href="#cv-list-demo"><span class="cv-list-text"><span class="cv-list-label">Acme Corp.</span><span class="cv-list-meta">Active</span></span><svg class="cv-list-icon" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3.5 10.5 8 6 12.5"/></svg></a></li></ul></div>
  <div class="cv-state-cell"><span class="cv-state-label">Focus</span>
    <ul class="cv-list"><li><a class="cv-list-item cv-force-focus" href="#cv-list-demo"><span class="cv-list-text"><span class="cv-list-label">Acme Corp.</span><span class="cv-list-meta">Active</span></span><svg class="cv-list-icon" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3.5 10.5 8 6 12.5"/></svg></a></li></ul></div>
  <div class="cv-state-cell"><span class="cv-state-label">Selected</span>
    <ul class="cv-list"><li><a class="cv-list-item cv-force-selected" href="#cv-list-demo"><span class="cv-list-text"><span class="cv-list-label">Acme Corp.</span><span class="cv-list-meta">Active</span></span><svg class="cv-list-icon" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3.5 10.5 8 6 12.5"/></svg></a></li></ul></div>
  <div class="cv-state-cell"><span class="cv-state-label">Disabled</span>
    <ul class="cv-list"><li><a class="cv-list-item" role="link" aria-disabled="true"><span class="cv-list-text"><span class="cv-list-label">Acme Corp.</span><span class="cv-list-meta">Active</span></span><svg class="cv-list-icon" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3.5 10.5 8 6 12.5"/></svg></a></li></ul></div>
  <div class="cv-state-cell"><span class="cv-state-label">Truncated label</span>
    <ul class="cv-list" style="max-width: 200px"><li><a class="cv-list-item" href="#cv-list-demo" title="Northwind Traders International Holdings"><span class="cv-list-text"><span class="cv-list-label">Northwind Traders International Holdings</span><span class="cv-list-meta">Active</span></span><svg class="cv-list-icon" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3.5 10.5 8 6 12.5"/></svg></a></li></ul></div>
</div>
```

---

## breadcrumb

**Tokens consumed:** `colours.primary`, `colours.text`, `colours.text_muted`, `typography.body_family`, `effects.transition_base`, `effects.easing_standard`.

**Note:** every crumb links to the live-demo row (`#cv-breadcrumb-demo`), so clicking one keeps the control on screen; the current crumb is marked `aria-current="page"`; the `>` separator is drawn by CSS and hidden from screen readers; long labels truncate at 220px with the full label in `title`.

### Live demo

```html
<div class="cv-row cv-row-col" id="cv-breadcrumb-demo">
  <nav class="cv-breadcrumb" aria-label="Breadcrumb — short trail">
    <ol>
      <li><a class="cv-crumb" href="#cv-breadcrumb-demo">Customers</a></li>
      <li><a class="cv-crumb" href="#cv-breadcrumb-demo" aria-current="page">Acme Corp.</a></li>
    </ol>
  </nav>
  <nav class="cv-breadcrumb" aria-label="Breadcrumb — deep trail">
    <ol>
      <li><a class="cv-crumb" href="#cv-breadcrumb-demo">Home</a></li>
      <li><a class="cv-crumb" href="#cv-breadcrumb-demo">Customers</a></li>
      <li><a class="cv-crumb" href="#cv-breadcrumb-demo">Acme Corp.</a></li>
      <li><a class="cv-crumb" href="#cv-breadcrumb-demo">Orders</a></li>
      <li><a class="cv-crumb" href="#cv-breadcrumb-demo" aria-current="page">SO-10482</a></li>
    </ol>
  </nav>
  <nav class="cv-breadcrumb" aria-label="Breadcrumb — long label">
    <ol>
      <li><a class="cv-crumb" href="#cv-breadcrumb-demo">Home</a></li>
      <li><a class="cv-crumb" href="#cv-breadcrumb-demo">Projects</a></li>
      <li><a class="cv-crumb" href="#cv-breadcrumb-demo" title="Q4 Infrastructure Migration and Data Centre Consolidation Programme">Q4 Infrastructure Migration and Data Centre Consolidation Programme</a></li>
      <li><a class="cv-crumb" href="#cv-breadcrumb-demo">Workstreams</a></li>
      <li><a class="cv-crumb" href="#cv-breadcrumb-demo" aria-current="page">Network cut-over</a></li>
    </ol>
  </nav>
</div>
```

### States matrix

```html
<div class="cv-state-grid">
  <div class="cv-state-cell"><span class="cv-state-label">Link</span>
    <a class="cv-crumb" href="#cv-breadcrumb-demo">Customers</a>
  </div>
  <div class="cv-state-cell"><span class="cv-state-label">Hover</span>
    <a class="cv-crumb cv-force-hover" href="#cv-breadcrumb-demo">Customers</a>
  </div>
  <div class="cv-state-cell"><span class="cv-state-label">Focus</span>
    <a class="cv-crumb cv-force-focus" href="#cv-breadcrumb-demo">Customers</a>
  </div>
  <div class="cv-state-cell"><span class="cv-state-label">Current page</span>
    <a class="cv-crumb" href="#cv-breadcrumb-demo" aria-current="page">Acme Corp.</a>
  </div>
  <div class="cv-state-cell"><span class="cv-state-label">Truncated label</span>
    <a class="cv-crumb" href="#cv-breadcrumb-demo" style="max-width: 120px" title="Q4 Infrastructure Migration Programme">Q4 Infrastructure Migration Programme</a>
  </div>
</div>
```

---

## tabs

**Tokens consumed:** `colours.primary`, `colours.surface`, `colours.text`, `colours.text_muted`, `typography.body_family`, `effects.transition_base`, `effects.easing_standard`.

**Note:** each radio sits inside its label, and each panel directly follows its label. The CSS depends on that order (`label + panel`), so do not gather the labels into a wrapper of their own. A tab set needs one radio `name` of its own and nothing else: there are no ids and no numbered classes, so a page can hold any number of tab sets with any number of tabs each. The tabs are a radio group: Tab moves focus into the set, and the arrow keys change the tab. One radio of a set carries `checked`; with none checked no panel is open.

### Live demo

```html
<div class="cv-row cv-row-col">
  <div class="cv-tabs">
    <label class="cv-tab-label"><input type="radio" name="cv-tabs-demo" checked>Overview</label>
    <div class="cv-tab-panel">The overview panel. Click another tab — the panel switches without any JavaScript.</div>
    <label class="cv-tab-label"><input type="radio" name="cv-tabs-demo">Activity</label>
    <div class="cv-tab-panel">Recent activity for this record would appear here.</div>
    <label class="cv-tab-label"><input type="radio" name="cv-tabs-demo">Settings</label>
    <div class="cv-tab-panel">Per-record settings and permissions live in this panel.</div>
  </div>
</div>
```

### States matrix

```html
<div class="cv-state-grid">
  <div class="cv-state-cell"><span class="cv-state-label">Inactive tab</span>
    <div class="cv-tabs"><label class="cv-tab-label"><input type="radio" disabled>Overview</label></div>
  </div>
  <div class="cv-state-cell"><span class="cv-state-label">Hover</span>
    <div class="cv-tabs"><label class="cv-tab-label cv-force-hover"><input type="radio" disabled>Overview</label></div>
  </div>
  <div class="cv-state-cell"><span class="cv-state-label">Focus</span>
    <div class="cv-tabs"><label class="cv-tab-label cv-force-focus"><input type="radio" disabled>Overview</label></div>
  </div>
  <div class="cv-state-cell"><span class="cv-state-label">Active tab</span>
    <div class="cv-tabs"><label class="cv-tab-label"><input type="radio" checked disabled>Overview</label></div>
  </div>
</div>
```

---

## accordion

**Tokens consumed:** `colours.primary`, `colours.surface`, `colours.text`, `colours.text_muted`, `colours.warning` (badge), `typography.body_family`, `effects.transition_fast`, `effects.easing_standard`.

**Note:** the live demo shows both behaviours with one markup: a **single-open** group, where every `<details>` shares one `name` so the browser closes the open section when another opens, and a **multi-open** group with no `name`, where each section toggles on its own — browsers without `name` support fall back to multi-open, with no JavaScript either way.

### Live demo

```html
<div class="cv-row cv-row-col">
  <div class="cv-acc-variants">

    <div class="cv-acc-variant">
      <p class="cv-acc-caption"><strong>Single-open</strong> — opening a section closes the one already open. At most one section is open.</p>
      <div class="cv-accordion">
        <details class="cv-acc-item" name="cv-acc-single" open>
          <summary class="cv-acc-summary"><span class="cv-acc-title">Customer details</span></summary>
          <div class="cv-acc-panel">
            <dl class="cv-acc-fields">
              <dt>Name</dt><dd>Acme Corp.</dd>
              <dt>Account no.</dt><dd>AC-20418</dd>
              <dt>Region</dt><dd>EMEA</dd>
              <dt>Owner</dt><dd>J. Doe</dd>
            </dl>
          </div>
        </details>
        <details class="cv-acc-item" name="cv-acc-single">
          <summary class="cv-acc-summary"><span class="cv-acc-title">Billing</span></summary>
          <div class="cv-acc-panel">
            <dl class="cv-acc-fields">
              <dt>Terms</dt><dd>Net 30</dd>
              <dt>Currency</dt><dd>GBP</dd>
              <dt>Balance</dt><dd>£12,480</dd>
            </dl>
          </div>
        </details>
        <details class="cv-acc-item" name="cv-acc-single">
          <summary class="cv-acc-summary"><span class="cv-acc-title">Compliance checks</span><span class="cv-badge cv-badge-warning">2 open</span></summary>
          <div class="cv-acc-panel"><p>KYC review due 14 Dec. Sanctions screening pending re-run.</p></div>
        </details>
      </div>
    </div>

    <div class="cv-acc-variant">
      <p class="cv-acc-caption"><strong>Multi-open</strong> — each section opens and closes on its own. Any number can be open.</p>
      <div class="cv-accordion">
        <details class="cv-acc-item" open>
          <summary class="cv-acc-summary"><span class="cv-acc-title">Customer details</span></summary>
          <div class="cv-acc-panel">
            <dl class="cv-acc-fields">
              <dt>Name</dt><dd>Acme Corp.</dd>
              <dt>Account no.</dt><dd>AC-20418</dd>
              <dt>Region</dt><dd>EMEA</dd>
              <dt>Owner</dt><dd>J. Doe</dd>
            </dl>
          </div>
        </details>
        <details class="cv-acc-item" open>
          <summary class="cv-acc-summary"><span class="cv-acc-title">Billing</span></summary>
          <div class="cv-acc-panel">
            <dl class="cv-acc-fields">
              <dt>Terms</dt><dd>Net 30</dd>
              <dt>Currency</dt><dd>GBP</dd>
              <dt>Balance</dt><dd>£12,480</dd>
            </dl>
          </div>
        </details>
        <details class="cv-acc-item">
          <summary class="cv-acc-summary"><span class="cv-acc-title">Compliance checks</span><span class="cv-badge cv-badge-warning">2 open</span></summary>
          <div class="cv-acc-panel"><p>KYC review due 14 Dec. Sanctions screening pending re-run.</p></div>
        </details>
      </div>
    </div>

  </div>
</div>
```

### States matrix

```html
<div class="cv-state-grid">
  <div class="cv-state-cell"><span class="cv-state-label">Collapsed</span>
    <div class="cv-accordion"><details class="cv-acc-item"><summary class="cv-acc-summary"><span class="cv-acc-title">Billing</span></summary><div class="cv-acc-panel"><p>Billing fields.</p></div></details></div>
  </div>
  <div class="cv-state-cell"><span class="cv-state-label">Hover</span>
    <div class="cv-accordion"><details class="cv-acc-item"><summary class="cv-acc-summary cv-force-hover"><span class="cv-acc-title">Billing</span></summary><div class="cv-acc-panel"><p>Billing fields.</p></div></details></div>
  </div>
  <div class="cv-state-cell"><span class="cv-state-label">Pressed</span>
    <div class="cv-accordion"><details class="cv-acc-item"><summary class="cv-acc-summary cv-force-active"><span class="cv-acc-title">Billing</span></summary><div class="cv-acc-panel"><p>Billing fields.</p></div></details></div>
  </div>
  <div class="cv-state-cell"><span class="cv-state-label">Focus</span>
    <div class="cv-accordion"><details class="cv-acc-item"><summary class="cv-acc-summary cv-force-focus"><span class="cv-acc-title">Billing</span></summary><div class="cv-acc-panel"><p>Billing fields.</p></div></details></div>
  </div>
  <div class="cv-state-cell"><span class="cv-state-label">Expanded</span>
    <div class="cv-accordion"><details class="cv-acc-item" open><summary class="cv-acc-summary"><span class="cv-acc-title">Billing</span></summary><div class="cv-acc-panel"><p>Terms: Net 30</p></div></details></div>
  </div>
  <div class="cv-state-cell"><span class="cv-state-label">Single-open — one open</span>
    <div class="cv-accordion">
      <details class="cv-acc-item" name="cv-acc-states-single"><summary class="cv-acc-summary"><span class="cv-acc-title">Customer</span></summary><div class="cv-acc-panel"><p>Customer fields.</p></div></details>
      <details class="cv-acc-item" name="cv-acc-states-single" open><summary class="cv-acc-summary"><span class="cv-acc-title">Billing</span></summary><div class="cv-acc-panel"><p>Terms: Net 30</p></div></details>
      <details class="cv-acc-item" name="cv-acc-states-single"><summary class="cv-acc-summary"><span class="cv-acc-title">Compliance</span></summary><div class="cv-acc-panel"><p>Compliance fields.</p></div></details>
    </div>
  </div>
  <div class="cv-state-cell"><span class="cv-state-label">Multi-open — all open</span>
    <div class="cv-accordion">
      <details class="cv-acc-item" open><summary class="cv-acc-summary"><span class="cv-acc-title">Customer</span></summary><div class="cv-acc-panel"><p>Name: Acme Corp.</p></div></details>
      <details class="cv-acc-item" open><summary class="cv-acc-summary"><span class="cv-acc-title">Billing</span></summary><div class="cv-acc-panel"><p>Terms: Net 30</p></div></details>
      <details class="cv-acc-item" open><summary class="cv-acc-summary"><span class="cv-acc-title">Compliance</span></summary><div class="cv-acc-panel"><p>2 checks open</p></div></details>
    </div>
  </div>
</div>
```

---

## tooltip

**Tokens consumed:** `colours.surface`, `colours.text`, `colours.text_muted`, `colours.primary` (focus ring), `colours.success` / `colours.warning` (badges), `typography.body_family`, `typography.lh_base`, `effects.shadow_lg`, `effects.transition_fast`, `effects.easing_standard`.

**Note:** the bubble is a `popover="hint"` element placed by the family script, and its text wraps at `--cv-tip-measure` (43ch, about 50 characters in a typical sans face). A disabled button cannot take the pointer or focus, so a named `.cv-tip-host` wrapper (`role="group"`, `tabindex="0"`) carries its reason. Needs the popover API (Chrome/Edge 114+, Safari 17+, Firefox 125+); older browsers keep the accessible names and descriptions but show no bubble.

### Live demo

```html
<div class="cv-row cv-row-col">
  <div class="cv-tip-groups">

    <div>
      <p class="cv-tip-caption"><strong>Icon-only actions</strong> — the tooltip is the button's name. Short text stays on one line.</p>
      <div class="cv-tip-group">
        <button type="button" class="cv-btn cv-btn-ghost cv-btn-icon" data-cv-tip="cv-tip-export" aria-labelledby="cv-tip-export"><svg viewBox="0 0 16 16" aria-hidden="true" fill="currentColor"><path d="M7.5 1h1v8.3l2.6-2.6.7.7L8 11.2 4.2 7.4l.7-.7 2.6 2.6V1zM2 12h1v2h10v-2h1v3H2v-3z"/></svg></button>
        <span id="cv-tip-export" class="cv-tip" popover="hint" role="tooltip">Export to CSV</span>
        <button type="button" class="cv-btn cv-btn-ghost cv-btn-icon" data-cv-tip="cv-tip-refresh" aria-labelledby="cv-tip-refresh"><svg viewBox="0 0 16 16" aria-hidden="true" fill="currentColor"><path d="M13.6 2.4V6H10l1.4-1.4A4.5 4.5 0 1 0 12.5 8h1a5.5 5.5 0 1 1-1.4-3.7L13.6 2.4z"/></svg></button>
        <span id="cv-tip-refresh" class="cv-tip" popover="hint" role="tooltip">Refresh list</span>
        <button type="button" class="cv-btn cv-btn-ghost cv-btn-icon" data-cv-tip="cv-tip-filter" aria-labelledby="cv-tip-filter"><svg viewBox="0 0 16 16" aria-hidden="true" fill="currentColor"><path d="M1 2h14v1.2L9.5 8.7V14l-3-1.5V8.7L1 3.2V2z"/></svg></button>
        <span id="cv-tip-filter" class="cv-tip" popover="hint" role="tooltip">Filter records</span>
      </div>
    </div>

    <div>
      <p class="cv-tip-caption"><strong>Field help</strong> — long text wraps at the measure; tap the icon on touch screens.</p>
      <div class="cv-field">
        <span class="cv-tip-label-row">
          <label class="cv-field-label" for="cv-tip-demo-ref">Payment reference</label>
          <button type="button" class="cv-tip-trigger" data-cv-tip="cv-tip-ref" aria-label="About payment reference" aria-describedby="cv-tip-ref"><svg viewBox="0 0 16 16" aria-hidden="true" fill="currentColor"><path d="M8 1a7 7 0 1 1 0 14A7 7 0 0 1 8 1zm0 1a6 6 0 1 0 0 12A6 6 0 0 0 8 2zm-.6 5h1.2v5H7.4V7zM8 4.2a.8.8 0 1 1 0 1.6.8.8 0 0 1 0-1.6z"/></svg></button>
          <span id="cv-tip-ref" class="cv-tip" popover="hint" role="tooltip">The reference printed on the customer's remittance advice. Used to match incoming payments to open invoices automatically. Leave blank if the customer pays by direct debit.</span>
        </span>
        <input id="cv-tip-demo-ref" class="cv-input" type="text" value="INV-2026-00418">
      </div>
    </div>

    <div>
      <p class="cv-tip-caption"><strong>Structured detail</strong> — one fact per row, so the reader scans instead of parsing a sentence.</p>
      <div class="cv-tip-group">
        <span class="cv-badge cv-badge-success" tabindex="0" data-cv-tip="cv-tip-active" aria-describedby="cv-tip-active">Active</span>
        <span id="cv-tip-active" class="cv-tip" popover="hint" role="tooltip"><dl class="cv-tip-fields"><dt>Changed by</dt><dd>J. Doe</dd><dt>Changed on</dt><dd>14 Nov 2026, 09:42</dd><dt>Previous status</dt><dd>Pending review</dd></dl></span>
        <span class="cv-badge cv-badge-warning" tabindex="0" data-cv-tip="cv-tip-pending" aria-describedby="cv-tip-pending">Pending</span>
        <span id="cv-tip-pending" class="cv-tip" popover="hint" role="tooltip"><dl class="cv-tip-fields"><dt>Waiting on</dt><dd>Compliance sign-off (KYC review)</dd><dt>Due</dt><dd>14 Dec 2026</dd></dl></span>
      </div>
    </div>

    <div>
      <p class="cv-tip-caption"><strong>Defined term</strong> — a dotted underline marks a term with a definition.</p>
      <p class="cv-tip-caption">Onboarding is blocked until the <abbr class="cv-tip-term" tabindex="0" data-cv-tip="cv-tip-kyc" aria-describedby="cv-tip-kyc">KYC</abbr><span id="cv-tip-kyc" class="cv-tip" popover="hint" role="tooltip">Know Your Customer: the identity and ownership checks a regulated firm must complete before it can trade with a new customer.</span> review is complete.</p>
    </div>

    <div>
      <p class="cv-tip-caption"><strong>Disabled reason</strong> — a disabled button ignores the pointer and cannot take focus, so a wrapper carries the reason.</p>
      <div class="cv-tip-group">
        <span class="cv-tip-host" role="group" aria-label="Approve invoice" tabindex="0" data-cv-tip="cv-tip-approve" aria-describedby="cv-tip-approve"><button type="button" class="cv-btn cv-btn-primary" disabled>Approve invoice</button></span>
        <span id="cv-tip-approve" class="cv-tip" popover="hint" role="tooltip">Approval is unavailable: this invoice has 2 open compliance checks. Resolve them on the Compliance tab, then try again.</span>
      </div>
    </div>

    <div>
      <p class="cv-tip-caption"><strong>Truncated value</strong> — the tooltip carries the full cell value; a long path breaks after a separator.</p>
      <table class="cv-table" aria-label="Attachments">
        <thead><tr><th>File</th><th>Location</th></tr></thead>
        <tbody>
          <tr>
            <td>Remittance advice</td>
            <td class="cv-cell-truncate" tabindex="0" data-cv-tip="cv-tip-path" aria-describedby="cv-tip-path">\\finance-fs01\shared\accounts-receivable\2026\Q4\remittances\acme-corp\INV-2026-00418-remittance-advice.pdf</td>
          </tr>
          <tr>
            <td>Signed contract</td>
            <td class="cv-cell-truncate" tabindex="0" data-cv-tip="cv-tip-contract" aria-describedby="cv-tip-contract">Master services agreement between Acme Corp. and Globex Ltd., signed 3 March 2026, renewed annually unless terminated with 90 days' written notice.</td>
          </tr>
        </tbody>
      </table>
      <span id="cv-tip-path" class="cv-tip" popover="hint" role="tooltip">\\<wbr>finance-fs01\<wbr>shared\<wbr>accounts-receivable\<wbr>2026\<wbr>Q4\<wbr>remittances\<wbr>acme-corp\<wbr>INV-2026-00418-remittance-advice.pdf</span>
      <span id="cv-tip-contract" class="cv-tip" popover="hint" role="tooltip">Master services agreement between Acme Corp. and Globex Ltd., signed 3 March 2026, renewed annually unless terminated with 90 days' written notice.</span>
    </div>

  </div>
</div>
```

### States matrix

```html
<div class="cv-state-grid">
  <div class="cv-state-cell"><span class="cv-state-label">Trigger — default</span>
    <button type="button" class="cv-tip-trigger" aria-label="Help" tabindex="-1"><svg viewBox="0 0 16 16" aria-hidden="true" fill="currentColor"><path d="M8 1a7 7 0 1 1 0 14A7 7 0 0 1 8 1zm0 1a6 6 0 1 0 0 12A6 6 0 0 0 8 2zm-.6 5h1.2v5H7.4V7zM8 4.2a.8.8 0 1 1 0 1.6.8.8 0 0 1 0-1.6z"/></svg></button>
  </div>
  <div class="cv-state-cell"><span class="cv-state-label">Trigger — hover</span>
    <button type="button" class="cv-tip-trigger cv-force-hover" aria-label="Help" tabindex="-1"><svg viewBox="0 0 16 16" aria-hidden="true" fill="currentColor"><path d="M8 1a7 7 0 1 1 0 14A7 7 0 0 1 8 1zm0 1a6 6 0 1 0 0 12A6 6 0 0 0 8 2zm-.6 5h1.2v5H7.4V7zM8 4.2a.8.8 0 1 1 0 1.6.8.8 0 0 1 0-1.6z"/></svg></button>
  </div>
  <div class="cv-state-cell"><span class="cv-state-label">Trigger — focus</span>
    <button type="button" class="cv-tip-trigger cv-force-focus" aria-label="Help" tabindex="-1"><svg viewBox="0 0 16 16" aria-hidden="true" fill="currentColor"><path d="M8 1a7 7 0 1 1 0 14A7 7 0 0 1 8 1zm0 1a6 6 0 1 0 0 12A6 6 0 0 0 8 2zm-.6 5h1.2v5H7.4V7zM8 4.2a.8.8 0 1 1 0 1.6.8.8 0 0 1 0-1.6z"/></svg></button>
  </div>
  <div class="cv-state-cell"><span class="cv-state-label">Term — default</span>
    <span><abbr class="cv-tip-term">KYC</abbr> review</span>
  </div>
  <div class="cv-state-cell"><span class="cv-state-label">Term — focus</span>
    <span><abbr class="cv-tip-term cv-force-focus">KYC</abbr> review</span>
  </div>
</div>
<div class="cv-state-grid cv-tip-text-grid">
  <div class="cv-state-cell"><span class="cv-state-label">Open — short (one line)</span>
    <span class="cv-tip cv-force-open">Export to CSV</span>
  </div>
  <div class="cv-state-cell"><span class="cv-state-label">Open — long (wraps at the measure)</span>
    <span class="cv-tip cv-force-open">The reference printed on the customer's remittance advice. Used to match incoming payments to open invoices automatically. Leave blank if the customer pays by direct debit.</span>
  </div>
  <div class="cv-state-cell"><span class="cv-state-label">Open — disabled reason</span>
    <div class="cv-tip-pair">
      <span class="cv-tip cv-force-open">Approval is unavailable: this invoice has 2 open compliance checks. Resolve them on the Compliance tab, then try again.</span>
      <span class="cv-tip-host"><button type="button" class="cv-btn cv-btn-primary cv-force-disabled" tabindex="-1">Approve invoice</button></span>
    </div>
  </div>
  <div class="cv-state-cell"><span class="cv-state-label">Open — structured</span>
    <span class="cv-tip cv-force-open"><dl class="cv-tip-fields"><dt>Changed by</dt><dd>J. Doe</dd><dt>Changed on</dt><dd>14 Nov 2026, 09:42</dd><dt>Previous status</dt><dd>Pending review</dd></dl></span>
  </div>
</div>
```

### Script

```js
/* Tooltip family script. The popover API puts the bubble in the top layer; this
   script decides WHEN it shows and WHERE it sits:
   mouse  — show after a short delay on hover; stays open while the pointer
            is on the bubble, so it can be read and its text selected;
   keyboard — show on focus (keyboard focus only), hide on blur or Escape;
            follows its trigger on scroll;
   touch  — tap toggles; tapping elsewhere closes. */
(() => {
  if (!HTMLElement.prototype.showPopover) {   // no popover API: keep bubbles hidden; names and descriptions still work
    for (const tip of document.querySelectorAll('.cv-tip[popover]')) tip.hidden = true;
    return;
  }
  const GAP = 6, EDGE = 8, SHOW_DELAY = 300, HIDE_DELAY = 120;
  let openTip = null, openTrigger = null, showT = 0, hideT = 0, lastInput = 'mouse';
  const tipFor = (el) => document.getElementById(el.dataset.cvTip);

  function place(trigger, tip) {
    tip.style.left = '0px'; tip.style.top = '0px';
    const r = trigger.getBoundingClientRect();
    const w = tip.offsetWidth, h = tip.offsetHeight;
    let top = r.top - h - GAP;                       // above by default
    if (top < EDGE) top = r.bottom + GAP;            // flip below near the top edge
    let left = r.left + r.width / 2 - w / 2;         // centred on the trigger
    left = Math.max(EDGE, Math.min(left, innerWidth - w - EDGE));
    tip.style.left = left + 'px'; tip.style.top = top + 'px';
  }
  function show(trigger) {
    clearTimeout(showT); clearTimeout(hideT);
    const tip = tipFor(trigger);
    if (openTip && openTip !== tip) hideNow();
    if (!tip.matches(':popover-open')) tip.showPopover();
    place(trigger, tip);
    openTip = tip; openTrigger = trigger;
  }
  function hideNow() {
    clearTimeout(showT); clearTimeout(hideT);
    if (openTip && openTip.matches(':popover-open')) openTip.hidePopover();
    openTip = null; openTrigger = null;
  }
  const hideSoon = () => { clearTimeout(showT); hideT = setTimeout(hideNow, HIDE_DELAY); };

  document.addEventListener('pointerdown', (e) => {
    lastInput = e.pointerType || 'mouse';
    if (openTip && !openTip.contains(e.target) && !openTrigger.contains(e.target)) hideNow();
  }, true);
  document.addEventListener('keydown', (e) => {
    lastInput = 'keyboard';
    if (e.key === 'Escape') hideNow();
  }, true);
  addEventListener('scroll', () => {           // focus scrolls a trigger into view: re-place, don't close
    if (!openTip) return;
    const r = openTrigger.getBoundingClientRect();
    // A smooth focus scroll starts with the trigger off-screen, so only an
    // unfocused (hovered) trigger closes its bubble when it leaves the viewport.
    if (openTrigger !== document.activeElement && (r.bottom < 0 || r.top > innerHeight)) hideNow();
    else place(openTrigger, openTip);
  }, { passive: true, capture: true });
  addEventListener('resize', hideNow);

  for (const t of document.querySelectorAll('[data-cv-tip]')) {
    t.addEventListener('pointerenter', (e) => {
      if (e.pointerType !== 'mouse') return;
      clearTimeout(hideT);
      if (tipFor(t) !== openTip) showT = setTimeout(() => show(t), SHOW_DELAY);
    });
    t.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') hideSoon(); });
    t.addEventListener('focus', () => { if (lastInput === 'keyboard') show(t); });
    t.addEventListener('blur', hideSoon);
    t.addEventListener('click', () => {
      if (lastInput === 'touch' || lastInput === 'pen') (tipFor(t) === openTip ? hideNow() : show(t));
    });
  }
  for (const tip of document.querySelectorAll('.cv-tip[popover]')) {
    tip.addEventListener('pointerenter', () => clearTimeout(hideT));
    tip.addEventListener('pointerleave', hideSoon);
  }
})();
```

---

## modal

**Tokens consumed:** `colours.surface`, `colours.text`, `colours.text_muted`, `typography.heading_family`, `typography.body_family`, `typography.size_lg`, `effects.shadow_lg`.

### Live demo

```html
<div class="cv-row cv-row-col">
  <div>
    <button type="button" class="cv-btn cv-btn-destructive" data-cv-modal-open="cv-modal-demo">
      <svg class="cv-icon" viewBox="0 0 16 16" aria-hidden="true" fill="currentColor"><path d="M6 2h4v1h3v1H3V3h3V2zm-1 3h6l-.5 8.5a1.5 1.5 0 0 1-1.5 1.4H7a1.5 1.5 0 0 1-1.5-1.4L5 5zm2 1v7h1V6H7zm2 0v7h1V6H9z"/></svg>
      Delete invoice
    </button>
  </div>
  <dialog id="cv-modal-demo" class="cv-modal-window" aria-labelledby="cv-modal-title">
    <form method="dialog">
      <button class="cv-modal-close" aria-label="Close dialog">×</button>
      <div class="cv-modal-title" id="cv-modal-title">Delete invoice INV-1042?</div>
      <div class="cv-modal-body">Invoice <strong>INV-1042</strong> for Acme Corp. (£12,480) will be permanently removed. This action cannot be undone.</div>
      <div class="cv-modal-actions">
        <button class="cv-btn cv-btn-ghost" autofocus>Cancel</button>
        <button type="button" class="cv-btn cv-btn-destructive">
          <svg class="cv-icon" viewBox="0 0 16 16" aria-hidden="true" fill="currentColor"><path d="M6 2h4v1h3v1H3V3h3V2zm-1 3h6l-.5 8.5a1.5 1.5 0 0 1-1.5 1.4H7a1.5 1.5 0 0 1-1.5-1.4L5 5z"/></svg>
          Delete invoice
        </button>
      </div>
    </form>
  </dialog>
</div>
```

### States matrix

```html
<div class="cv-state-grid">
  <div class="cv-state-cell"><span class="cv-state-label">Closed</span>
    <span class="cv-btn cv-btn-destructive"><svg class="cv-icon" viewBox="0 0 16 16" aria-hidden="true" fill="currentColor"><path d="M6 2h4v1h3v1H3V3h3V2zm-1 3h6l-.5 8.5a1.5 1.5 0 0 1-1.5 1.4H7a1.5 1.5 0 0 1-1.5-1.4L5 5z"/></svg>Delete invoice</span>
  </div>
  <div class="cv-state-cell"><span class="cv-state-label">Open</span>
    <div class="cv-modal-window" role="dialog" aria-modal="true" aria-labelledby="cv-modal-title-static">
      <button type="button" class="cv-modal-close" aria-label="Close dialog">×</button>
      <div class="cv-modal-title" id="cv-modal-title-static">Delete invoice INV-1042?</div>
      <div class="cv-modal-body">Invoice <strong>INV-1042</strong> for Acme Corp. will be permanently removed.</div>
      <div class="cv-modal-actions">
        <button type="button" class="cv-btn cv-btn-ghost">Cancel</button>
        <button type="button" class="cv-btn cv-btn-destructive"><svg class="cv-icon" viewBox="0 0 16 16" aria-hidden="true" fill="currentColor"><path d="M6 2h4v1h3v1H3V3h3V2zm-1 3h6l-.5 8.5a1.5 1.5 0 0 1-1.5 1.4H7a1.5 1.5 0 0 1-1.5-1.4L5 5z"/></svg>Delete</button>
      </div>
    </div>
  </div>
</div>
```

### Script

```js
/* Modal family script. Opening is the only behaviour native HTML lacks: the
   trigger names its <dialog>, and showModal() puts it in the top layer with
   its backdrop. Closing needs no script (form method="dialog", Esc). */
(() => {
  for (const btn of document.querySelectorAll('[data-cv-modal-open]')) {
    const dlg = document.getElementById(btn.dataset.cvModalOpen);
    if (dlg && typeof dlg.showModal === 'function') btn.addEventListener('click', () => dlg.showModal());
  }
})();
```

---

## page-loading

**Tokens consumed:** `colours.background`, `colours.primary`, `colours.surface`.

**Note:** one classic animation — a ring spinner (primary arc, 800ms) over a veil of the page background at 75%. Icon only, announced as "Loading page…" by a live region outside the busy region. The overlay appears only after 300ms, so fast loads never flash; reduced motion slows the spin to 2.4s. The live demo loads the page region or the full window.

### Live demo

```html
<div class="cv-row cv-row-col">
  <div class="cv-pageload-actions">
    <button type="button" class="cv-btn cv-btn-primary" data-cv-pageload-trigger="region">Load page</button>
    <button type="button" class="cv-btn cv-btn-ghost" data-cv-pageload-trigger="window">Load (full window)</button>
  </div>
  <div class="cv-pageload-region" data-cv-pageload-region aria-busy="false">
    <div class="cv-pageload-box" data-cv-pageload-content></div>
    <div class="cv-pageload" data-cv-pageload-overlay="region" aria-hidden="true" hidden><span class="cv-spinner"></span></div>
  </div>
  <span class="cv-sr-only" role="status" data-cv-pageload-status></span>
  <div class="cv-pageload cv-pageload-fixed" data-cv-pageload-overlay="window" aria-hidden="true" hidden><span class="cv-spinner"></span></div>
</div>
```

### States matrix

```html
<div class="cv-state-grid">
  <div class="cv-state-cell"><span class="cv-state-label">Idle</span>
    <div class="cv-pageload-region">
      <div class="cv-pageload-box"></div>
    </div>
  </div>
  <div class="cv-state-cell"><span class="cv-state-label">Loading</span>
    <div class="cv-pageload-region" aria-busy="true">
      <div class="cv-pageload-box"></div>
      <div class="cv-pageload" aria-hidden="true"><span class="cv-spinner"></span></div>
    </div>
  </div>
  <div class="cv-state-cell"><span class="cv-state-label">Spinner alone</span>
    <span class="cv-spinner" aria-hidden="true" style="align-self: center; margin: 24px 0"></span>
  </div>
</div>
```

### Script

```js
(() => {
  const SHOW_DELAY = 300;   // a load faster than this never shows the overlay
  const LOAD_TIME = 2400;   // simulated load
  const region = document.querySelector('[data-cv-pageload-region]');
  const status = document.querySelector('[data-cv-pageload-status]');
  if (!region || !status) return;
  const content = region.querySelector('[data-cv-pageload-content]');
  // An open bubble sits in the top layer, above any z-index, and inert does not
  // close it (a hovered trigger gets no pointerleave): close it ourselves.
  const closeBubbles = () => {
    if (!HTMLElement.prototype.hidePopover) return;
    for (const p of document.querySelectorAll(':popover-open')) p.hidePopover();
  };
  let busy = false;
  for (const trigger of document.querySelectorAll('[data-cv-pageload-trigger]')) {
    trigger.addEventListener('click', () => {
      if (busy) return;
      const mode = trigger.dataset.cvPageloadTrigger;
      const overlay = document.querySelector('[data-cv-pageload-overlay="' + mode + '"]');
      busy = true;
      region.setAttribute('aria-busy', 'true');
      content.inert = true;
      // Full window: the veil stops the pointer; making everything but the
      // overlay and the live region inert stops the keyboard too.
      const returnFocus = document.activeElement;
      const blocked = [];
      if (mode === 'window') {
        for (let el = overlay; el !== document.body; el = el.parentElement) {
          for (const sib of el.parentElement.children) {
            if (sib !== el && !sib.contains(status) && !sib.inert) { sib.inert = true; blocked.push(sib); }
          }
        }
        closeBubbles();
      }
      const showT = setTimeout(() => {
        // Again as the veil shows: a hover delay already running may have opened one.
        if (mode === 'window') closeBubbles();
        overlay.hidden = false; status.textContent = 'Loading page…';
      }, SHOW_DELAY);
      setTimeout(() => {
        clearTimeout(showT);
        overlay.hidden = true;
        status.textContent = '';
        for (const sib of blocked) sib.inert = false;
        if (blocked.length && returnFocus) returnFocus.focus();
        content.inert = false;
        region.setAttribute('aria-busy', 'false');
        busy = false;
      }, LOAD_TIME);
    });
  }
})();
```

---

## brand

**Tokens consumed:** `colours.brand`, `colours.text_muted`, `typography.heading_family`, `typography.heading_weight`, `typography.body_family`.

**Note:** `brand` is the identity colour (the largest-area chromatic colour on the reference site, or the site's reserved action colour when it is in comparable use). It may sit in the red / orange / amber zone, because it never signals an action or a state. The specimens show the **permitted** uses only; the struck-through chip shows the forbidden one.

### Live demo

```html
<div class="cv-row cv-row-col">
  <div class="cv-brand-strip"><span class="cv-brand-mark" aria-hidden="true"></span>Case Manager</div>
</div>
```

### States matrix

```html
<div class="cv-state-grid">
  <div class="cv-state-cell"><span class="cv-state-label">Header strip</span>
    <div class="cv-brand-strip"><span class="cv-brand-mark" aria-hidden="true"></span>Case Manager</div>
  </div>
  <div class="cv-state-cell"><span class="cv-state-label">Brand mark</span>
    <span class="cv-brand-mark" aria-hidden="true"></span>
  </div>
  <div class="cv-state-cell"><span class="cv-state-label">Empty-state illustration</span>
    <div class="cv-brand-empty"><svg viewBox="0 0 48 48" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2"><rect x="8" y="12" width="32" height="26" rx="3"/><path d="M8 20h32M16 28h16"/></svg>No cases yet</div>
  </div>
  <div class="cv-state-cell"><span class="cv-state-label">Forbidden</span>
    <span class="cv-brand-forbidden">Not a button colour</span>
  </div>
</div>
```

### Script

Document chrome, not a specimen: shows the brand bar's Components menu while the mouse is over its link or panel, or while keyboard focus is inside it; hides it when the mouse leaves, when keyboard focus moves on past it, or on Escape (from anywhere on the page). Clicks never show or hide it — they only navigate, so a picked family leaves the menu open until the mouse leaves or focus moves on. Only a mouse hovers: a touch or pen tap on Components just jumps to `#components`. CSS `:hover` cannot do this, because the panel must sit in the top layer to escape the nav's `overflow-x` clip. Without anchor positioning the panel is pinned to the bar's left edge rather than under the link, so the whole bar carries the hover. Commenting out `brand` leaves Components as a plain link (no menu).

```js
(() => {
  const HIDE_DELAY = 150;   // grace to cross the seam between the link and the panel
  const menu = document.getElementById('brand-menu');
  const item = menu && menu.parentElement;
  const link = item && item.querySelector('.brand-bar-menu-btn');
  if (!link || !menu.showPopover) return;
  // Without anchor positioning the panel is not under the link: let the bar carry the hover.
  const zone = CSS.supports('position-area: bottom') ? item : item.closest('.brand-bar') || item;
  let timer = 0;
  let hovered = false;
  let keyboard = false;   // the last input was a key, not a pointer (as in the tooltip script)
  let held = false;       // Escape closed it: stay shut until the mouse comes back or focus moves on
  const isOpen = () => menu.matches(':popover-open');
  const show = () => {
    clearTimeout(timer);
    if (held || isOpen()) return;
    menu.showPopover();
    link.setAttribute('aria-expanded', 'true');
  };
  const hide = () => {
    clearTimeout(timer);
    if (isOpen()) menu.hidePopover();
    link.setAttribute('aria-expanded', 'false');
  };
  link.setAttribute('aria-expanded', 'false');
  document.addEventListener('pointerdown', () => { keyboard = false; }, true);
  document.addEventListener('keydown', (e) => {
    keyboard = true;
    if (e.key !== 'Escape' || !isOpen()) return;
    held = true;
    if (menu.contains(document.activeElement)) link.focus();
    hide();
  }, true);
  item.addEventListener('pointerenter', (e) => {
    if (e.pointerType !== 'mouse') return;
    hovered = true;
    held = false;
    show();
  });
  zone.addEventListener('pointerleave', (e) => {
    if (e.pointerType !== 'mouse') return;
    hovered = false;
    held = false;
    clearTimeout(timer);
    // A keyboard user working inside the menu keeps it; the mouse only passed by.
    if (keyboard && item.contains(document.activeElement)) return;
    timer = setTimeout(hide, HIDE_DELAY);
  });
  // Keyboard focus only: a click focuses the link too, and clicks must not toggle.
  // A jump to a family moves no focus anywhere, so Enter on a link leaves the menu open.
  document.addEventListener('focusin', (e) => {
    if (!keyboard) return;
    if (item.contains(e.target)) show();
    else if (!hovered) { held = false; hide(); }
  });
})();
```
