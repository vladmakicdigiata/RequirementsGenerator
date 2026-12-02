#!/usr/bin/env node
/**
 * design-system-render.cjs — deterministic page rendering for /design-system
 *
 * Purpose: renders one design-system.html (every mode in files_to_write; two
 * modes get an OS-default Light/Dark switch) from a model-written render-in.json, so the model never reads framework/assets/template-design-system.html
 * and never hand-writes the page. In one process it fills every template
 * placeholder, computes the on-colours and contrast pairs (colour-tokens.cjs),
 * asserts the step-06 §C input checks a script can make, fills the component
 * catalogue + standards (design-system-blocks.cjs injectBlocks/checkInjected),
 * and writes the file only if every check passes. font-embed.cjs inject runs
 * afterwards, unchanged.
 *
 * Callers: framework/agents/design-system-styler/steps/step-06-artifact-generation.md.
 * Canonical rules: the header comment of framework/assets/template-design-system.html.
 * Co-edit rule: the template header is canonical; this tool implements it —
 * change both together.
 *
 * As a module, bad input throws an InputError.
 */
'use strict';

class InputError extends Error {}

const DOCTYPE = '<!doctype html>';

// Every fixed sentence the tool emits, with {{slot}} markers. Each one appears
// verbatim (whitespace-normalised) in the template header's RENDER RULES —
// test_tool_sentences_in_template_header pins that, so change both together.
const SENTENCES = {
  attrBase: 'Brand colours{{and-fonts}} extracted from {{used-references}}.',
  attrHouse: 'Sizes, line heights, shadows, motion and the status colours are system-derived house defaults for internal data-management tools; any colour the references did not give is system-derived by the colour helper.',
  attrNoFont: 'Fonts are the interim fallback (Inter).',
  attrNotUsed: '<br>Not used: {{ref}} ({{status}})',
  attrHueSource: '<br><br>This is the <strong>{{mode}}</strong> variant, and it is the hue source for this run — its palette is the one grounded in the source above. Use the switch in the top bar to see the <strong>{{derived_mode}}</strong> variant, which is derived from these same brand hues.',
  attrDerived: '<br><br>This is the derived <strong>{{mode}}</strong> variant — the palette is derived from the same brand hues as the <strong>{{hue_source_mode}}</strong> variant, <strong>not separately extracted</strong>. Only 11 colour and 3 shadow tokens differ between the two variants; the <code>brand</code> identity colour, typography and motion are shared verbatim.',
  attrReminder: '<br><br>Every token below carries a provenance marker — <code>extracted</code> if the value was found in a brand reference (a page\'s CSS or a PDF brand guide), <code>system-derived</code> if a fixed rule produced it (house default, colour helper, or derivation from the other mode). Review before proceeding.',
  fontsEmbedded: 'brand fonts are embedded at the end of this file',
  fontLink: '<link rel="stylesheet" href="{{url}}">',
  noteEmbedded: '<p class="type-render-note">The brand families below are embedded in this file, so these samples show the real letterforms with or without a network connection — the token value is always the contract.</p>',
  noteLinked: '<p class="type-render-note">{{linked-families}} could not be embedded and load from Google Fonts; without a network connection those samples fall back to your system font.</p>',
  subSite: '{{brand}} is served by the site as {{loadable}} — rendering in {{loadable}}',
  subLicensed: '{{brand}} is licensed and not on Google Fonts — rendering in {{loadable}}',
  subUnverified: '{{brand}} could not be confirmed on Google Fonts — rendering in {{loadable}}',
  brandSuffix: ' — identity only (header / logo strip / brand mark / empty state; never a button, link, badge, focus ring or text)',
  tabOption1: '<input type="radio" name="palette" id="palette-neutral" checked><label for="palette-neutral">Option 1 — neutral (primary {{neutral_primary_hex}})</label>',
  tabOption2: '<input type="radio" name="palette" id="palette-site-colour"><label for="palette-site-colour">Option 2 — site colour (primary {{site_colour_primary_hex}})</label>',
  modeSwitch: '<label class="mode-switch"><input type="checkbox" id="mode-flip" aria-label="Switch colour mode" aria-describedby="mode-flip-state"><span class="mode-switch-track" aria-hidden="true"></span><span class="mode-switch-text" id="mode-flip-state"><span class="mode-light">Light</span><span class="mode-dark">Dark</span></span></label>',
  tabNote: '<p class="palette-note">Review file — the two options differ only in primary, secondary and accent. Pick one in the chat; the final file holds only the chosen palette.</p>',
};

function slot(sentence, vars) {
  return sentence.replace(/\{\{([a-z_-]+)\}\}/g, (m, k) => {
    if (!(k in vars)) throw new InputError(`no value for {{${k}}}`);
    return vars[k];
  });
}

// ---------- escaping ----------

function escText(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');
}

function escAttr(s) {
  return escText(s).replace(/"/g, '&quot;');
}

// ---------- template ----------

function chromeBlock(header, mode) {
  const m = header.match(new RegExp(`\\n {4}${mode}:\\n((?: {6}\\S[^\\n]*\\n)+)`));
  if (!m) throw new InputError(`template DOC CHROME block for ${mode} not found`);
  const lines = m[1].replace(/\n$/, '').split('\n').map((l) => '      ' + l.trim());
  if (lines[0] !== `      color-scheme: ${mode};`) throw new InputError(`template DOC CHROME ${mode} block must start with color-scheme`);
  if (lines.length !== 16) throw new InputError(`template DOC CHROME ${mode} block must have 16 declarations, found ${lines.length}`);
  return lines.join('\n');
}

function parseTemplate(templateHtml) {
  if (typeof templateHtml !== 'string') throw new InputError('template must be a string');
  const at = templateHtml.indexOf(DOCTYPE);
  if (at === -1) throw new InputError(`template has no ${DOCTYPE}`);
  const header = templateHtml.slice(0, at);
  return { page: templateHtml.slice(at), chrome: { light: chromeBlock(header, 'light'), dark: chromeBlock(header, 'dark') } };
}

// ---------- scalars ----------

const isUsed = (r) => r && r.status === 'used';
const pdfBase = (ref) => String(ref).split(/[\\/]/).pop();

function brandLabel(references) {
  const first = (references || []).find(isUsed);
  if (!first) throw new InputError('no used reference for BRAND_LABEL');
  if (first.kind === 'pdf') return escText(pdfBase(first.ref).replace(/\.pdf$/i, ''));
  let host;
  try { host = new URL(first.ref).host; } catch { throw new InputError(`reference is not a URL: ${first.ref}`); }
  return escText(host.replace(/^www\./, ''));
}

function fontLinks(brandFonts) {
  const links = (brandFonts && brandFonts.links) || [];
  if (!links.length) return `  <!-- ${SENTENCES.fontsEmbedded} -->`;
  return links.map((u) => `  ${slot(SENTENCES.fontLink, { url: u })}`).join('\n');
}

// ---------- attribution (template header: RENDER RULES) ----------

function referenceHtml(r) {
  if (r.kind === 'pdf') return `<code>${escText(pdfBase(r.ref))}</code> (brand guide)`;
  return `<a href="${escAttr(r.ref)}">${escText(r.ref)}</a>`;
}

function attribution(tokens, { mode, hueSourceMode, filesToWrite }) {
  const refs = tokens.meta.references || [];
  const used = refs.filter(isUsed);
  const ty = tokens.typography;
  const fontsExtracted = ty.heading_family.prov === 'extracted' || ty.body_family.prov === 'extracted';
  let s = slot(SENTENCES.attrBase, { 'and-fonts': fontsExtracted ? ' and fonts' : '', 'used-references': used.map(referenceHtml).join(', ') });
  s += ` ${SENTENCES.attrHouse}`;
  if (!fontsExtracted) s += ` ${SENTENCES.attrNoFont}`;
  const notUsed = refs.filter((r) => !isUsed(r));
  if (notUsed.length) {
    // One "<br>Not used: " prefix, then each entry joined with ", ".
    const [first, ...more] = notUsed.map((r) => ({ ref: escText(r.ref), status: escText(r.status) }));
    s += slot(SENTENCES.attrNotUsed, first) + more.map((v) => `, ${v.ref} (${v.status})`).join('');
  }
  const other = mode === 'light' ? 'dark' : 'light';
  if (mode === hueSourceMode) {
    if (filesToWrite.includes(other)) s += slot(SENTENCES.attrHueSource, { mode, derived_mode: other });
  } else {
    s += slot(SENTENCES.attrDerived, { mode, hue_source_mode: hueSourceMode });
  }
  return s + SENTENCES.attrReminder;
}

// ---------- palette, on-colours, contrast (pinned decision 3) ----------

const COLOUR_KEYS = ['primary', 'secondary', 'accent', 'background', 'surface', 'text', 'text_muted', 'brand', 'success', 'warning', 'error', 'info'];
const FILL_KEYS = ['primary', 'secondary', 'accent', 'brand', 'success', 'warning', 'error', 'info'];
const CONTRAST_PAIRS = [
  ['text_on_background', 'text', 'background', 'text on background'],
  ['text_on_surface', 'text', 'surface', 'text on surface'],
  ['text_muted_on_background', 'text_muted', 'background', 'text-muted on background'],
  ['text_muted_on_surface', 'text_muted', 'surface', 'text-muted on surface'],
];
const slug = (k) => k.replace(/_/g, '-');

function hexMap(colours) {
  const out = {};
  for (const k of COLOUR_KEYS) out[k] = colours[k].hex;
  return out;
}

function computeOnColours(colours) {
  const { onColours } = require('./colour-tokens.cjs');
  const on = onColours(hexMap(colours));
  const out = {};
  for (const k of FILL_KEYS) out[k] = on[k].toUpperCase();
  return out;
}

// ratio = raw rounded to 2 decimals; status is decided on the RAW ratio, as the
// helper's adjustment lines and step-05b's cv_pass_count decide it.
function contrastEntry(raw) {
  return { ratio: Math.round(raw * 100) / 100, status: raw >= 4.5 ? 'Pass' : 'Fail' };
}

function adjustmentsLine(lines) {
  return lines.length ? lines.map(escText).join('; ') : 'none';
}

function computeContrast(colours, adjustments) {
  const { contrast } = require('./colour-tokens.cjs');
  const out = {};
  for (const [key, fg, bg] of CONTRAST_PAIRS) out[key] = contrastEntry(contrast(colours[fg].hex, colours[bg].hex));
  out.adjustments = adjustments.length ? adjustments.join('; ') : 'none';
  return out;
}

function paletteDecls(colours, onColours) {
  return COLOUR_KEYS.map((k) => `--c-${slug(k)}: ${colours[k].hex};`)
    .concat(FILL_KEYS.map((k) => `--on-${k}: ${onColours[k]};`));
}

function paletteVars(colours, onColours, selector = ':root') {
  return `    ${selector} { ${paletteDecls(colours, onColours).join(' ')} }`;
}

// ---------- modes (template header: MODES) ----------

// The effective mode: the OS preference (no preference = light), flipped when
// the #mode-flip checkbox is checked. `whenDark` wraps a rule so it applies only
// while the effective mode is dark; `whenLight` is its mirror. `not all and (…)`
// is Media Queries Level 3 grammar: Safari 15.4–16.3 support :has() but drop a
// bare `not (…)`.
function whenDark(base, rest, body) {
  return [
    `@media (prefers-color-scheme: dark) { ${base}:not(:has(#mode-flip:checked))${rest} { ${body} } }`,
    `@media not all and (prefers-color-scheme: dark) { ${base}:has(#mode-flip:checked)${rest} { ${body} } }`,
  ].join('\n');
}

function whenLight(base, rest, body) {
  return [
    `@media (prefers-color-scheme: dark) { ${base}:has(#mode-flip:checked)${rest} { ${body} } }`,
    `@media not all and (prefers-color-scheme: dark) { ${base}:not(:has(#mode-flip:checked))${rest} { ${body} } }`,
  ].join('\n');
}

// One mode's custom properties: the 16 chrome lines (color-scheme first), the
// palette, the mode's shadows (the component CSS reads var(--e-shadow-*)) and
// the catalogue neutral ink (the component CSS reads rgba(var(--cv-ink),…)).
function themeDecls(mode, tokens, chrome) {
  const chromeLines = (typeof chrome === 'string' ? chrome : chrome[mode]).split('\n').map((l) => l.trim());
  return [
    ...chromeLines,
    ...paletteDecls(tokens.colours, computeOnColours(tokens.colours)),
    ...SHADOW_KEYS.map((k) => `--e-${slug(k)}: ${tokens.effects[k].value};`),
    `--cv-ink: ${mode === 'dark' ? '255,255,255' : '0,0,0'};`,
  ];
}

// perMode: { light?: decls, dark?: decls }. One mode: one block. Two modes: the
// light block, then the dark declarations under the effective-dark rule.
function themeVars(perMode, base = ':root') {
  const modes = ['light', 'dark'].filter((m) => perMode[m]);
  if (!modes.length) throw new InputError('themeVars needs at least one mode');
  const block = `    ${base} {\n${perMode[modes[0]].map((d) => `      ${d}`).join('\n')}\n    }`;
  if (modes.length === 1) return block;
  return `${block}\n${whenDark(base, '', perMode.dark.join(' ')).split('\n').map((l) => `    ${l}`).join('\n')}`;
}

// The switch sits in the brand bar, so it is drawn in on-brand only. Each mode's
// variant of the mode-varying HTML is hidden while the other mode is effective.
const MODE_SWITCH_CSS = [
  '.mode-switch { display: inline-flex; align-items: center; gap: 10px; flex: 0 0 auto; margin-left: auto; color: var(--on-brand); font-size: 15px; font-weight: 600; white-space: nowrap; cursor: pointer; }',
  '.mode-switch input { position: absolute; opacity: 0; width: 1px; height: 1px; margin: 0; }',
  '.mode-switch-track { position: relative; width: 44px; height: 24px; border-radius: 12px; box-shadow: inset 0 0 0 2px var(--on-brand); }',
  '.mode-switch-track::after { content: ""; position: absolute; top: 4px; left: 4px; width: 16px; height: 16px; border-radius: 50%; background: var(--on-brand); transition: transform 150ms; }',
  '#mode-flip:focus-visible + .mode-switch-track { outline: 2px solid var(--on-brand); outline-offset: 2px; }',
  '@media (max-width: 760px) { .brand-bar-nav { order: 1; } }',
  ...whenLight(':root', ' .mode-dark', 'display: none;').split('\n'),
  ...whenDark(':root', ' .mode-light', 'display: none;').split('\n'),
  ...whenDark(':root', ' .mode-switch-track::after', 'transform: translateX(20px);').split('\n'),
];

// Truncated (not rounded) to one decimal: a failing pair never shows 4.5. The
// inner round strips float noise (4.5 * 10 = 44.99999…) without rounding up.
function ratioLabel(ratio) {
  const tenths = Math.floor(Math.round(ratio * 1e6) / 1e5);
  return `${Math.floor(tenths / 10)}.${tenths % 10}`;
}

// ---------- section renderers (template header: ROW SCHEMAS) ----------
// Each returns the placeholder's block; the first line carries no indent
// because the template supplies it.

const PANGRAM = 'The quick brown fox jumps over the lazy dog 1234567890';
const prov = (p) => `<span class="prov prov-${p}">${p}</span>`;
const indentBlock = (lines, n) => lines.map((l, i) => (i === 0 ? l : ' '.repeat(n) + l)).join('\n');

// `cls` (optional) is appended to each row's / card's outer class: a two-mode
// page renders the mode-varying sections once per mode, tagged mode-<m>.
const withCls = (base, cls) => (cls ? `${base} ${cls}` : base);

function swatches(tokens, dualHex = null, cls = null) {
  const rows = [];
  for (const k of COLOUR_KEYS) {
    const c = tokens.colours[k];
    const hex = dualHex && dualHex[k]
      ? `<span class="pal-neutral">${dualHex[k][0]}</span><span class="pal-site-colour">${dualHex[k][1]}</span>`
      : c.hex;
    const source = escText(c.source) + (k === 'brand' ? SENTENCES.brandSuffix : '');
    rows.push(
      `<li class="${withCls(`swatch-row swatch-${slug(k)}`, cls)}">`,
      `  <div class="swatch" style="background:var(--c-${slug(k)})" aria-hidden="true"></div>`,
      '  <div class="swatch-meta">',
      `    <strong class="swatch-token">${slug(k)}</strong>`,
      `    <code class="swatch-hex">${hex}</code>`,
      `    <span class="swatch-source">${source}</span>`,
      `    ${prov(c.prov)}`,
      '  </div>',
      '</li>',
    );
  }
  return indentBlock(rows, 6);
}

function substitutionLine(f) {
  if (!f || f.status === 'google-native') return null;
  const vars = { brand: escText(f.brand), loadable: escText(f.loadable) };
  if (f.status === 'substituted' && String(f.evidence).startsWith('site @font-face')) return slot(SENTENCES.subSite, vars);
  if (f.status === 'substituted') return slot(SENTENCES.subLicensed, vars);
  return slot(SENTENCES.subUnverified, vars);
}

function renderNote(brandFonts) {
  const linked = [...new Set(brandFonts.families.filter((f) => f.delivery === 'link').map((f) => f.loadable))];
  if (!linked.length) return SENTENCES.noteEmbedded;
  return slot(SENTENCES.noteLinked, { 'linked-families': linked.map(escText).join(' and ') });
}

function typeFamilies(tokens) {
  const ty = tokens.typography;
  const lines = [renderNote(tokens.meta.brand_fonts)];
  for (const role of ['heading', 'body']) {
    const fam = ty[`${role}_family`];
    const weight = ty[`${role}_weight`].value;
    const record = tokens.meta.brand_fonts.families.find((f) => f.role === role);
    const sub = substitutionLine(record);
    lines.push(
      '<div class="type-specimen">',
      '  <div class="type-meta">',
      `    <span class="token-name">${role}-family</span>`,
      `    <span class="token-value">${fam.value}</span>`,
      `    <span class="token-value">${role}-weight: ${weight}</span>`,
      `    <span class="type-source">${escText(fam.source)}</span>`,
      ...(sub ? [`    <span class="type-source">${sub}</span>`] : []),
      `    ${prov(fam.prov)}`,
      '  </div>',
      `  <div class="type-sample" style="font-family: ${fam.value}; font-weight: ${weight};">`,
      `    ${PANGRAM}`,
      '  </div>',
      '</div>',
    );
  }
  return indentBlock(lines, 4);
}

function specimenRows(tokens, keys, name, style, sample) {
  const lines = [];
  for (const k of keys) {
    const t = tokens.typography[k];
    lines.push(
      '<div class="type-specimen">',
      '  <div class="type-meta">',
      `    <span class="token-name">${name(k)}</span>`,
      `    <span class="token-value">${t.value}</span>`,
      `    <span class="type-source">${escText(t.source)}</span>`,
      `    ${prov(t.prov)}`,
      '  </div>',
      `  <div class="type-sample" style="${style(t.value)}">`,
      `    ${sample}`,
      '  </div>',
      '</div>',
    );
  }
  return indentBlock(lines, 4);
}

const SIZE_KEYS = ['size_xs', 'size_sm', 'size_base', 'size_lg', 'size_xl', 'size_2xl', 'size_3xl', 'size_4xl'];
const LH_KEYS = ['lh_tight', 'lh_base', 'lh_loose'];

function typeSizes(tokens) {
  return specimenRows(tokens, SIZE_KEYS, (k) => `text-${k.slice(5)}`, (v) => `font-size: ${v};`, PANGRAM);
}

function typeLineHeights(tokens) {
  return specimenRows(tokens, LH_KEYS, (k) => `line-height-${k.slice(3)}`, (v) => `line-height: ${v};`, `${PANGRAM} ${PANGRAM}`);
}

function shadows(tokens, cls = null) {
  const lines = [];
  for (const k of ['shadow_sm', 'shadow_md', 'shadow_lg']) {
    const t = tokens.effects[k];
    lines.push(
      `<div class="${withCls('shadow-card', cls)}" style="box-shadow: ${t.value};">`,
      `  <div class="token-name">${slug(k)}</div>`,
      `  <code class="token-value">${t.value}</code>`,
      `  <div class="type-source">${escText(t.source)}</div>`,
      `  ${prov(t.prov)}`,
      '</div>',
    );
  }
  return indentBlock(lines, 6);
}

function motion(tokens) {
  const e = tokens.effects;
  const ease = e.easing_standard.value;
  const lines = [];
  for (const k of ['transition_fast', 'transition_base', 'transition_slow', 'easing_standard']) {
    const t = e[k];
    const style = k === 'easing_standard'
      ? `animation-duration: 2s; animation-timing-function: ${t.value};`
      : `animation-duration: ${t.value}; animation-timing-function: ${ease};`;
    lines.push(
      '<div class="motion-row">',
      '  <div class="type-meta">',
      `    <span class="token-name">${slug(k)}</span>`,
      `    <span class="token-value">${t.value}</span>`,
      `    ${prov(t.prov)}`,
      '  </div>',
      '  <div class="motion-track" aria-hidden="true">',
      `    <div class="motion-dot" style="${style}"></div>`,
      '  </div>',
      `  <div class="type-source">${escText(t.source)}</div>`,
      '</div>',
    );
  }
  return indentBlock(lines, 4);
}

function contrastPairs(tokens, cls = null) {
  const { contrast } = require('./colour-tokens.cjs');
  const lines = [];
  for (const [key, fg, bg, label] of CONTRAST_PAIRS) {
    const p = tokens.contrast[key];
    // The display truncates the raw ratio, so it agrees with the status in every case.
    const raw = contrast(tokens.colours[fg].hex, tokens.colours[bg].hex);
    lines.push(
      `<div class="${withCls('contrast-card', cls)}" style="background: ${tokens.colours[bg].hex}; color: ${tokens.colours[fg].hex};">`,
      '  <p class="sample">',
      `    ${label}: The quick brown fox jumps over the lazy dog`,
      '  </p>',
      '  <div class="contrast-meta">',
      `    <span class="contrast-ratio">${ratioLabel(raw)}:1</span>`,
      `    <span class="status-${p.status === 'Pass' ? 'pass' : 'fail'}">${p.status}</span>`,
      '  </div>',
      '</div>',
    );
  }
  return indentBlock(lines, 6);
}

// ---------- input validation (step-06 §C, the script-checkable part) ----------

const backticked = (s) => [...s.matchAll(/`([^`]+)`/g)].map((m) => m[1]);

// font-rules.md §1 groups (a)/(b)/(c) and font-availability-rules.md §4.1/§4.2.
function parseFontLists(fontRulesMd, availabilityMd) {
  // The md sources are CRLF on a Windows checkout (core.autocrlf).
  fontRulesMd = String(fontRulesMd).replace(/\r\n/g, '\n');
  availabilityMd = String(availabilityMd).replace(/\r\n/g, '\n');
  const group = (letter) => {
    const line = fontRulesMd.split('\n').find((l) => l.startsWith(`**(${letter})`));
    return new Set(line ? backticked(line.replace(/^\*\*[^*]*\*\*/, '')) : []);
  };
  const section = (md, from, to) => {
    const a = md.indexOf(from);
    if (a === -1) return '';
    const b = md.indexOf(to, a + from.length);
    return md.slice(a, b === -1 ? undefined : b);
  };
  const verified = new Set();
  for (const l of section(availabilityMd, '### 4.1', '### 4.2').split('\n')) {
    // The "Also Google-hosted, but see §4.2 — legal as an *extracted* family…:**" label contains `*`.
    const m = l.match(/^\*\*.+?:\*\*\s*(.+)$/);
    if (m) for (const n of m[1].replace(/\.\s*$/, '').split(',')) if (n.trim()) verified.add(n.trim());
  }
  const neverSubstitute = new Set();
  for (const l of section(availabilityMd, '### 4.2', '\n## ').split('\n')) {
    const m = l.match(/^- \*\*.*?:\*\*\s*(.*)$/);
    if (m) for (const n of backticked(m[1].split(/\.(?:\s|$)/)[0])) neverSubstitute.add(n);
  }
  const generic = group('a');
  const lists = { nonBrand: new Set([...generic, ...group('b')]), generic, positionDependent: group('c'), verified, neverSubstitute };
  for (const [k, v] of Object.entries(lists)) if (!v.size) throw new InputError(`font list ${k} is empty — font-rules.md / font-availability-rules.md changed shape`);
  return lists;
}

// co-edit: font-rules.md §1(d) — defined by patterns, not a list.
function isUnusableAlias(name) {
  return name.startsWith('__') || name.includes('_Fallback') || name.includes('var(--') || name.length === 1 || /^\d+$/.test(name);
}

const TYPOGRAPHY_KEYS = ['heading_family', 'heading_weight', 'body_family', 'body_weight', ...SIZE_KEYS, ...LH_KEYS];
const EFFECT_KEYS = ['shadow_sm', 'shadow_md', 'shadow_lg', 'transition_fast', 'transition_base', 'transition_slow', 'easing_standard'];
const MOTION_KEYS = EFFECT_KEYS.slice(3);
const SHADOW_KEYS = EFFECT_KEYS.slice(0, 3);
const STATUS_KEYS = ['success', 'warning', 'error', 'info'];
const PROVS = ['extracted', 'system-derived'];
const ENUMS = {
  mode_choice: ['light-only', 'dark-only', 'both'],
  hue_source: ['extracted-light', 'extracted-dark', 'extracted-both', 'declared-light'],
  extraction_status: ['success', 'not_applicable', 'fetch_failed', 'no_css', 'css_fetch_failed', 'insufficient_data', 'workspace_read_failed', 'playwright_unavailable'],
};
const PALETTE_OPTION = { default: null, neutral: 'neutral', site_colour: 'site-colour' };
const FONT_STATUSES = ['google-native', 'substituted', 'unverified'];
const DATA_URI = /data:[a-z]+\/[a-z0-9.+-]+[;,]/i;
const sameKeys = (o, keys) => o && typeof o === 'object' && Object.keys(o).length === keys.length && keys.every((k) => k in o);
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const linkFor = (param) => `https://fonts.googleapis.com/css2?family=${param}:wght@400;500;600;700&display=swap`;

function parseStack(value) {
  return String(value).split(',').map((s) => s.trim()).map((s) => {
    const m = s.match(/^'([^']+)'$/);
    return m ? { name: m[1], quoted: true } : { name: s, quoted: false };
  });
}

function checkBrandFonts(t, where, lists, fail) {
  const bf = t.meta.brand_fonts;
  if (!bf || !('families' in bf) || !('links' in bf) || !('embedded_bytes' in bf)) {
    fail(`${where}: meta.brand_fonts needs families, links and embedded_bytes`);
    return;
  }
  const fams = bf.families;
  if (!Array.isArray(fams) || fams.length !== 2 || fams[0].role !== 'heading' || fams[1].role !== 'body') {
    fail(`${where}: meta.brand_fonts.families must be exactly heading, body`);
    return;
  }
  for (const f of fams) {
    const at = `${where}: brand_fonts ${f.role}`;
    const missing = ['brand', 'loadable', 'param'].filter((k) => typeof f[k] !== 'string' || !f[k].trim());
    if (missing.length) {
      fail(`${at} needs non-empty ${missing.join(', ')}`);
      continue;
    }
    // font-availability-rules.md §6.2: param is loadable with spaces as +; no other escaping exists.
    if (!/^[A-Za-z0-9+]+$/.test(f.param) || f.param !== f.loadable.replace(/ /g, '+')) {
      fail(`${at} param ${JSON.stringify(f.param)} must be loadable with spaces written as + (letters, digits, + only)`);
    }
    if (!FONT_STATUSES.includes(f.status)) fail(`${at} status ${JSON.stringify(f.status)} outside ${FONT_STATUSES.join('|')}`);
    if (!['embedded', 'link'].includes(f.delivery)) fail(`${at} delivery ${JSON.stringify(f.delivery)} outside embedded|link`);
    const isSub = f.status === 'substituted' || f.status === 'unverified';
    if (isSub && !lists.verified.has(String(f.param).replace(/\+/g, ' ')) && !String(f.evidence).startsWith('site @font-face')) {
      fail(`${at} substitute param ${f.param} is not in §4.1`);
    }
    if (isSub && lists.neverSubstitute.has(f.loadable)) fail(`${at} loadable ${f.loadable} is never usable as a substitute (§4.2)`);
    if (f.status === 'google-native' && f.loadable !== f.brand) fail(`${at} google-native requires loadable == brand`);
    // Stack checks on the token value.
    const value = t.typography[`${f.role}_family`] && t.typography[`${f.role}_family`].value;
    const entries = parseStack(value);
    const named = entries.filter((e) => e.quoted).map((e) => e.name);
    for (const [i, n] of named.entries()) {
      if (lists.nonBrand.has(n) || isUnusableAlias(n)) fail(`${at} family stack names non-brand family ${n}`);
      if (i > 0 && lists.positionDependent.has(n)) fail(`${at} family stack has ${n} in position ${i + 1} (only first position is a brand choice)`);
    }
    const last = entries[entries.length - 1];
    const terminalOk = last && !last.quoted && lists.generic.has(last.name) && entries.slice(0, -1).every((e) => e.quoted);
    const wantNames = isSub ? [f.brand, f.loadable] : [f.loadable];
    const shapeOk = terminalOk && same(named, wantNames);
    if (!shapeOk) fail(`${at} stack shape ${JSON.stringify(value)} is not ${isSub ? `'${f.brand}', '${f.loadable}'` : `'${f.loadable}'`}, <generic>`);
  }
  const params = [...new Set(fams.filter((f) => f.delivery === 'link').map((f) => f.param))];
  if (!same(bf.links, params.map(linkFor))) fail(`${where}: brand_fonts.links must be one css2 link per distinct link-delivery param, got ${JSON.stringify(bf.links)}`);
}

function checkTokens(t, adjustments, ctx, lists, fail) {
  const { mode, hueSourceMode, key, where } = ctx;
  if (!Array.isArray(adjustments) || adjustments.some((a) => typeof a !== 'string')) fail(`${where}: adjustments must be an array of strings`);
  if (!t || typeof t !== 'object' || !t.meta || !t.colours || !t.typography || !t.effects) {
    fail(`${where}: tokens need meta, colours, typography and effects`);
    return;
  }
  const m = t.meta;
  if (!sameKeys(t.colours, COLOUR_KEYS)) fail(`${where}: colours must have exactly the 12 keys ${COLOUR_KEYS.join(', ')}`);
  if (!sameKeys(t.typography, TYPOGRAPHY_KEYS)) fail(`${where}: typography must have exactly the 15 keys`);
  if (!sameKeys(t.effects, EFFECT_KEYS)) fail(`${where}: effects must have exactly the 7 keys`);
  const hueSource = m.hue_source;
  const derived = mode !== hueSourceMode && hueSource !== 'extracted-both';
  const derivedPrefix = `derived: ${mode} variant of`;
  for (const [group, entries] of [['colours', t.colours], ['typography', t.typography], ['effects', t.effects]]) {
    for (const [k, e] of Object.entries(entries || {})) {
      const at = `${where}: ${group}.${k}`;
      if (!e || typeof e !== 'object') { fail(`${at} must be an object`); continue; }
      if (!PROVS.includes(e.prov)) fail(`${at}.prov ${JSON.stringify(e.prov)} outside extracted|system-derived`);
      if (typeof e.source !== 'string') fail(`${at}.source must be a string`);
      if (group === 'colours') {
        if (!/^#[0-9A-F]{6}$/.test(e.hex)) fail(`${at}.hex ${JSON.stringify(e.hex)} is not #RRGGBB uppercase`);
      } else if (typeof e.value !== 'string' && typeof e.value !== 'number') {
        fail(`${at}.value must be a string`);
      } else if (/["<>;{}]/.test(String(e.value))) {
        fail(`${at}.value contains one of " < > ; { }`);
      }
    }
  }
  for (const k of STATUS_KEYS) {
    const c = t.colours[k];
    if (!c) continue;
    if (c.prov !== 'system-derived') fail(`${where}: colours.${k} is a status colour and must be system-derived`);
    if (!derived && c.source !== 'HOUSE_STATUS') fail(`${where}: colours.${k} source must be HOUSE_STATUS on a non-derived file`);
  }
  if (derived) {
    const keys = [...COLOUR_KEYS.filter((k) => k !== 'brand').map((k) => ['colours', k]), ...SHADOW_KEYS.map((k) => ['effects', k])];
    for (const [g, k] of keys) {
      const e = t[g][k];
      if (e && !String(e.source).startsWith(derivedPrefix)) fail(`${where}: ${g}.${k} source must start "${derivedPrefix}" on the derived file`);
    }
  }
  if (m.mode !== mode) fail(`${where}: meta.mode ${JSON.stringify(m.mode)} must be ${mode}`);
  if (typeof m.primary !== 'boolean' || m.primary !== (mode === hueSourceMode)) fail(`${where}: meta.primary must be the boolean ${mode === hueSourceMode}`);
  for (const [k, vals] of Object.entries(ENUMS)) if (!vals.includes(m[k])) fail(`${where}: meta.${k} ${JSON.stringify(m[k])} outside ${vals.join('|')}`);
  if ((hueSource === 'extracted-light' && hueSourceMode !== 'light') || (hueSource === 'extracted-dark' && hueSourceMode !== 'dark')) {
    fail(`${where}: meta.hue_source ${hueSource} disagrees with hue_source_mode ${hueSourceMode}`);
  }
  if (m.palette_option !== PALETTE_OPTION[key]) fail(`${where}: meta.palette_option ${JSON.stringify(m.palette_option)} must be ${JSON.stringify(PALETTE_OPTION[key])} for palette ${key}`);
  if ('domain' in m || 'domain_provenance' in m) fail(`${where}: meta.domain / domain_provenance must not be present`);
  const refs = m.references;
  if (!Array.isArray(refs) || !refs.length || refs.some((r) => !r || !['url', 'pdf'].includes(r.kind) || !r.ref || !r.status)) {
    fail(`${where}: meta.references must be non-empty, each with kind url|pdf, ref and status`);
  } else if (!refs.some(isUsed)) {
    fail(`${where}: meta.references has no used entry`);
  }
  if (DATA_URI.test(JSON.stringify(t))) fail(`${where}: the tokens contain a data: URI`);
  checkBrandFonts(t, where, lists, fail);
}

function checkInput(input, { review, outPath, fontLists }) {
  const failures = [];
  const fail = (s) => failures.push(s);
  if (!input || typeof input !== 'object') return ['input must be an object'];
  if (input.version !== 1) fail(`version must be 1, got ${JSON.stringify(input.version)}`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(input.generated_at))) fail(`generated_at must be YYYY-MM-DD, got ${JSON.stringify(input.generated_at)}`);
  const files = input.files_to_write;
  if (!Array.isArray(files) || !files.length || files.some((f) => f !== 'light' && f !== 'dark') || new Set(files).size !== files.length) {
    fail('files_to_write must be a non-empty list of light|dark');
    return failures;
  }
  if (!files.includes(input.hue_source_mode)) fail(`hue_source_mode ${JSON.stringify(input.hue_source_mode)} not in files_to_write`);
  const outName = review ? 'review.html' : 'design-system.html';
  if (String(outPath).replace(/\\/g, '/').split('/').pop() !== outName) fail(`--out basename must be ${outName}`);
  const palettes = input.palettes || {};
  const keys = Object.keys(palettes);
  if (review) {
    if (keys.length !== 2 || !keys.includes('neutral') || !keys.includes('site_colour')) fail('a review render needs exactly the palettes neutral and site_colour');
  } else if (keys.length !== 1 || !(keys[0] in PALETTE_OPTION)) {
    fail('a final render needs exactly one palette (default, neutral or site_colour)');
  }
  for (const key of keys) {
    for (const f of files) {
      const p = palettes[key] && palettes[key][f];
      if (!p) { fail(`palette ${key} missing mode ${f}`); continue; }
      checkTokens(p.tokens, p.adjustments, { mode: f, hueSourceMode: input.hue_source_mode, key, where: `${key}.${f}` }, fontLists, fail);
    }
    const l = palettes[key] && palettes[key].light && palettes[key].light.tokens;
    const d = palettes[key] && palettes[key].dark && palettes[key].dark.tokens;
    if (l && d && l.meta && d.meta && l.typography && d.typography && l.effects && d.effects && l.colours && d.colours) {
      if (!same(l.meta.brand_fonts, d.meta.brand_fonts)) fail(`${key}: meta.brand_fonts differs between light and dark`);
      for (const k of TYPOGRAPHY_KEYS) if (!same(l.typography[k], d.typography[k])) fail(`${key}: typography.${k} differs between light and dark`);
      for (const k of MOTION_KEYS) if (!same(l.effects[k], d.effects[k])) fail(`${key}: effects.${k} differs between light and dark`);
      if (!same(l.colours.brand, d.colours.brand)) fail(`${key}: colours.brand differs between light and dark`);
    }
  }
  if (review && palettes.neutral && palettes.site_colour) {
    for (const f of files) {
      const n = palettes.neutral[f] && palettes.neutral[f].tokens;
      const s = palettes.site_colour[f] && palettes.site_colour[f].tokens;
      if (n && s && n.colours && s.colours && n.meta && s.meta && !same(rolesOnly(n), rolesOnly(s))) {
        fail(`${f}: review palettes differ outside primary/secondary/accent`);
      }
    }
  }
  return failures;
}

// ---------- review render (step-06 §F) ----------

const REVIEW_ROLES = ['primary', 'secondary', 'accent'];
const REVIEW_TAB_CSS = [
  '.palette-tabs { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; margin-top: 12px; }',
  '.palette-tabs input { position: absolute; opacity: 0; pointer-events: none; }',
  '.palette-tabs label { padding: 6px 12px; border: 1px solid var(--border-strong); border-radius: 6px; cursor: pointer; }',
  '.palette-tabs input:checked + label { background: var(--fg); color: var(--bg); border-color: var(--fg); }',
  '.palette-tabs input:focus-visible + label { outline: 2px solid var(--fg); outline-offset: 2px; }',
  '.palette-tabs .palette-note { flex-basis: 100%; margin: 4px 0 0; color: var(--muted); font-size: 12px; }',
  ':root:has(#palette-neutral:checked) .pal-site-colour, :root:has(#palette-site-colour:checked) .pal-neutral { display: none; }',
];

function reviewTabs(neutralPrimary, sitePrimary) {
  return [
    '    <div class="palette-tabs" role="radiogroup" aria-label="Palette option">',
    `      ${slot(SENTENCES.tabOption1, { neutral_primary_hex: neutralPrimary })}`,
    `      ${slot(SENTENCES.tabOption2, { site_colour_primary_hex: sitePrimary })}`,
    `      ${SENTENCES.tabNote}`,
    '    </div>',
  ].join('\n');
}

// A review's two palettes may differ only in the three role colours and palette_option.
function rolesOnly(tokens) {
  const { contrast: _c, ...t } = JSON.parse(JSON.stringify(tokens));
  for (const k of REVIEW_ROLES) delete t.colours[k];
  delete t.meta.palette_option;
  return t;
}

// ---------- page assembly ----------

// Left for design-system-blocks.cjs injectBlocks, in the same process.
const TOOL_PLACEHOLDERS = new Set(['COMPONENT_STYLES', 'COMPONENT_SPECIMENS', 'STANDARDS_BLOCK']);

// The tokens as emitted: input tokens (any input contrast is replaced) + the computed contrast block.
function emittedTokens(p) {
  const { contrast: _ignored, ...rest } = p.tokens;
  return { ...JSON.parse(JSON.stringify(rest)), contrast: computeContrast(p.tokens.colours, p.adjustments) };
}

function fill(page, subs) {
  for (const name of Object.keys(subs)) {
    if (!page.includes(`{{${name}}}`)) throw new InputError(`template has no {{${name}}} placeholder`);
  }
  // One pass: substituted text is never re-scanned for placeholders.
  return page.replace(/\{\{([A-Z_]+)\}\}/g, (m, name) => {
    if (name in subs) return subs[name];
    if (TOOL_PLACEHOLDERS.has(name)) return m;
    throw new InputError(`template placeholder {{${name}}} has no renderer`);
  });
}

// The page's modes, hue source first (the order the CLI prints).
function runModes(input) {
  return [input.hue_source_mode, ...input.files_to_write.filter((m) => m !== input.hue_source_mode)];
}

const PALETTE_BASES = { neutral: ':root:has(#palette-neutral:checked)', site_colour: ':root:has(#palette-site-colour:checked)' };
const cap = (m) => m.charAt(0).toUpperCase() + m.slice(1);

function renderPage(input, { review, outPath, sources }) {
  const { injectBlocks, checkInjected } = require('./design-system-blocks.cjs');
  const lists = parseFontLists(sources.fontRulesMd, sources.availabilityMd);
  const failures = checkInput(input, { review, outPath, fontLists: lists });
  if (failures.length) throw new InputError(failures.join('; '));

  const modes = runModes(input);
  // Light first on the page whenever both exist: the light block is the :root
  // default, and the token blocks follow the same order.
  const pageModes = ['light', 'dark'].filter((m) => modes.includes(m));
  const two = pageModes.length === 2;
  const key = review ? 'neutral' : Object.keys(input.palettes)[0];
  const { page, chrome } = parseTemplate(sources.templateHtml.replace(/\r\n/g, '\n'));

  const per = {};
  for (const m of pageModes) {
    const p = input.palettes[key][m];
    const entry = { tokens: emittedTokens(p), site: null, dualHex: null, adjustments: adjustmentsLine(p.adjustments) };
    if (review) {
      // step-06 §F: both palettes, the tab bar, dual hex labels; the JSON is the neutral set with palette_option null.
      entry.site = emittedTokens(input.palettes.site_colour[m]);
      entry.tokens.meta.palette_option = null;
      entry.dualHex = {};
      for (const k of REVIEW_ROLES) entry.dualHex[k] = [entry.tokens.colours[k].hex, entry.site.colours[k].hex];
      const siteAdjustments = adjustmentsLine(input.palettes.site_colour[m].adjustments);
      if (siteAdjustments !== entry.adjustments) {
        entry.adjustments = `<span class="pal-neutral">${entry.adjustments}</span><span class="pal-site-colour">${siteAdjustments}</span>`;
      }
    }
    per[m] = entry;
  }
  // Typography, motion, fonts and the brand label are mode-invariant (checkInput enforces it).
  const shared = per[modes[0]].tokens;

  const themeFor = (pick) => {
    const decls = {};
    for (const m of pageModes) decls[m] = themeDecls(m, pick(per[m]), chrome);
    return decls;
  };
  const css = review
    ? [
      themeVars(themeFor((e) => e.tokens), PALETTE_BASES.neutral),
      themeVars(themeFor((e) => e.site), PALETTE_BASES.site_colour),
      ...REVIEW_TAB_CSS.map((l) => `    ${l}`),
    ]
    : [themeVars(themeFor((e) => e.tokens))];
  if (two) css.push(...MODE_SWITCH_CSS.map((l) => `    ${l}`));

  // Mode-varying sections: once per mode, tagged, on a two-mode page.
  const rows = (fn, indent) => (two
    ? pageModes.map((m) => fn(per[m], `mode-${m}`)).join(`\n${' '.repeat(indent)}`)
    : fn(per[pageModes[0]], null));
  const wrapped = (fn) => (two
    ? pageModes.map((m) => `<span class="mode-${m}">${fn(m)}</span>`).join('')
    : fn(pageModes[0]));
  // A review tab names its option's primary hex; when the modes' hexes differ,
  // each is wrapped so the label names the effective mode's.
  const primaryLabel = (pick) => {
    const hexes = pageModes.map((m) => pick(m).colours.primary.hex);
    return new Set(hexes).size === 1 ? hexes[0] : pageModes.map((m, i) => `<span class="mode-${m}">${hexes[i]}</span>`).join('');
  };
  const tokensScript = (m) => `<script type="application/json" id="design-tokens-${m}">\n${JSON.stringify(per[m].tokens, null, 2).replace(/</g, '\\u003c')}\n</script>`;

  const subs = {
    MODE_TITLE: two ? 'Light + Dark' : cap(pageModes[0]),
    MODE_LABEL: two ? '<span class="mode-light">Light</span><span class="mode-dark">Dark</span>' : cap(pageModes[0]),
    MODE_SWITCH: two ? SENTENCES.modeSwitch : '',
    BRAND_LABEL: brandLabel(shared.meta.references),
    GENERATED_AT: input.generated_at,
    BRAND_FONT_LINKS: fontLinks(shared.meta.brand_fonts),
    THEME_VARS: css.join('\n'),
    PALETTE_TABS: review ? reviewTabs(primaryLabel((m) => per[m].tokens), primaryLabel((m) => per[m].site)) : '',
    ATTRIBUTION_PARAGRAPH: wrapped((m) => attribution(per[m].tokens, { mode: m, hueSourceMode: input.hue_source_mode, filesToWrite: input.files_to_write })),
    TOKENS_JSON_BLOCKS: pageModes.map(tokensScript).join('\n'),
    COLOUR_SWATCHES: rows((e, cls) => swatches(e.tokens, e.dualHex, cls), 6),
    TYPE_FAMILY_SPECIMENS: typeFamilies(shared),
    TYPE_SIZE_SPECIMENS: typeSizes(shared),
    TYPE_LH_SPECIMENS: typeLineHeights(shared),
    SHADOW_SPECIMENS: rows((e, cls) => shadows(e.tokens, cls), 6),
    MOTION_SPECIMENS: motion(shared),
    CONTRAST_PAIRS: rows((e, cls) => contrastPairs(e.tokens, cls), 6),
    CONTRAST_ADJUSTMENTS: wrapped((m) => per[m].adjustments),
  };
  const injected = injectBlocks(fill(page, subs), { catalogueMd: sources.catalogueMd, standardsHtml: sources.standardsHtml });
  const after = checkInjected(injected.html);
  if (after.length) throw new InputError(after.join('; '));
  const html = injected.html;
  const external = externalResources(html, shared.meta.brand_fonts.links);
  if (external.length) throw new InputError(`external resource other than the brand font links: ${external.join(', ')}`);
  if (!same([...injected.modes].sort(), [...modes].sort())) throw new InputError(`blocks inject read modes ${injected.modes.join(', ')}, expected ${modes.join(', ')}`);
  if (!html.startsWith(DOCTYPE)) throw new InputError('render does not start with <!doctype html>');
  if (!html.endsWith('</body>\n</html>\n')) throw new InputError('render does not end with </body></html>');
  if (html.includes('\r')) throw new InputError('render contains \\r');
  if (html.includes('{{')) throw new InputError('render contains {{');
  // The one availability rule the tool cannot judge (step-06 §C): google-native params
  // not in §4.1 need first-hand evidence, and that evidence is free text.
  const unlisted = shared.meta.brand_fonts.families
    .filter((f) => f.status === 'google-native' && !lists.verified.has(f.param.replace(/\+/g, ' ')))
    .map((f) => f.param);
  return { html, modes, families: injected.families, unlisted_google_native: [...new Set(unlisted)] };
}

// The template's one CDN exception is the brand font <link>s (template header: BRAND FONTS).
function externalResources(html, links) {
  const found = [];
  for (const re of [/<script[^>]*\ssrc\s*=/gi, /<img[^>]*\ssrc\s*=/gi, /url\(\s*['"]?https?:/gi, /@import/gi]) {
    for (const m of html.matchAll(re)) found.push(m[0].slice(0, 40));
  }
  for (const m of html.matchAll(/<link\b[^>]*>/gi)) {
    const href = (m[0].match(/\shref="([^"]*)"/) || [])[1];
    if (!/\srel="stylesheet"/.test(m[0]) || !links.includes(href)) found.push(m[0].slice(0, 60));
  }
  return found;
}

// ---------- CLI ----------

const USAGE = 'usage: design-system-render.cjs render --in <render-in.json> --out <path.html> [--review]';

function render(argv) {
  const fs = require('node:fs');
  const path = require('node:path');
  const crypto = require('node:crypto');
  const arg = (name) => {
    const i = argv.indexOf(name);
    return i !== -1 && i + 1 < argv.length ? argv[i + 1] : undefined;
  };
  const inPath = arg('--in');
  const out = arg('--out');
  if (!inPath || !out) throw new InputError('render needs --in and --out');
  const repo = path.resolve(__dirname, '..', '..');
  const read = (flag, rel) => fs.readFileSync(arg(flag) || path.join(repo, rel), 'utf8');
  const sources = {
    templateHtml: read('--template', 'framework/assets/template-design-system.html'),
    catalogueMd: read('--catalogue', 'framework/agents/design-system-styler/data/component-catalogue.md'),
    standardsHtml: read('--standards', 'framework/assets/design-system-standards.html'),
    fontRulesMd: read('--font-rules', 'framework/agents/design-system-styler/data/font-rules.md'),
    availabilityMd: read('--font-availability', 'framework/agents/design-system-styler/data/font-availability-rules.md'),
  };
  let input;
  try { input = JSON.parse(fs.readFileSync(inPath, 'utf8')); } catch (e) { throw new InputError(`cannot read --in as JSON (${e.message})`); }
  const result = renderPage(input, { review: argv.includes('--review'), outPath: out, sources });
  // Write to a sibling temp file, then rename: a failed write never leaves a partial file at --out.
  const tmpPath = `${out}.tmp-${process.pid}`;
  try {
    fs.writeFileSync(tmpPath, result.html);
    fs.renameSync(tmpPath, out);
  } finally {
    if (fs.existsSync(tmpPath)) fs.rmSync(tmpPath);
  }
  const disk = fs.readFileSync(out);
  return {
    sha256: crypto.createHash('sha256').update(disk).digest('hex'), bytes: disk.length,
    modes: result.modes, families: result.families, unlisted_google_native: result.unlisted_google_native,
  };
}

function main(argv) {
  const [op, ...rest] = argv;
  // --mode is gone: one render writes every mode, so passing it is a usage error.
  if (op !== 'render' || rest.includes('--mode')) {
    process.stderr.write(USAGE + '\n');
    return 2;
  }
  try {
    process.stdout.write(JSON.stringify(render(rest), null, 2) + '\n');
    return 0;
  } catch (e) {
    process.stderr.write(`design-system-render render: ${String(e && e.message ? e.message : e).split('\n')[0]}\n`);
    return 2;
  }
}

// The sentences test_tool_sentences_in_template_header looks for in the template header.
const EMITTED_SENTENCES = [...Object.values(SENTENCES).map((s) => s.trim()), ...REVIEW_TAB_CSS, ...MODE_SWITCH_CSS];

module.exports = {
  EMITTED_SENTENCES, SENTENCES, MODE_SWITCH_CSS, renderPage, main,
  whenDark, themeDecls, themeVars,
  parseFontLists, isUnusableAlias, checkInput,
  InputError, escText, escAttr, parseTemplate, brandLabel, fontLinks, attribution,
  hexMap, computeOnColours, contrastEntry, computeContrast, paletteVars, ratioLabel, adjustmentsLine,
  swatches, typeFamilies, typeSizes, typeLineHeights, shadows, motion, contrastPairs,
};

if (require.main === module) process.exitCode = main(process.argv.slice(2));
