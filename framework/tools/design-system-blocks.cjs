#!/usr/bin/env node
/**
 * design-system-blocks.cjs — deterministic fixed-block rendering for /design-system
 *
 * Purpose: the Components section (catalogue CSS + every family's live demo and
 * states matrix) and the standards appendix are fixed content, ~68 KB per file.
 * Instead of the model copying them into every design-system output by hand,
 * step-06 leaves three placeholders in the file it writes and this tool
 * fills them from the canonical sources:
 *   {{COMPONENT_STYLES}}     — the catalogue's single `css` block
 *   {{COMPONENT_SPECIMENS}}  — every enabled family, wrapped, in render order,
 *                              then each family script
 *   {{STANDARDS_BLOCK}}      — framework/assets/design-system-standards.html verbatim
 * In the same pass it fills the brand bar's <!-- COMPONENT_MENU --> marker with
 * one link per enabled family (render order); each family wrapper carries
 * id="cv-family-<slug>" and ends with its own Back to top link.
 * Rendering order is the catalogue's: render order → wrap → ink rewrite on the raw
 * buffers (rgba(0,0,0, → rgba(var(--cv-ink),) → typography/effects token
 * substitution (colours are never substituted; shadow refs become
 * var(--e-shadow-*)) → family scripts appended, unrewritten and unsubstituted.
 * The output is mode-free: one copy serves every mode the page declares vars for.
 *
 * Callers: framework/tools/design-system-render.cjs (injectBlocks + checkInjected,
 * in-process, from step-06 §D / §F); the inject CLI stays for manual use.
 * Canonical rules: framework/agents/design-system-styler/data/component-catalogue.md.
 * Co-edit rule: the catalogue is canonical; this tool implements its procedure —
 * change both together.
 *
 * As a module, bad input throws an InputError.
 */
'use strict';

class InputError extends Error {}

const ENABLED_LINE = /^\s*\d+\.\s+([a-z0-9-]+)\s*$/;
const NUMBERED_LINE = /^\s*\d+\./;
// Family fences are read line by line (familyFences): an opener is exactly
// ```html or ```js at column 0 and the closer is exactly ``` at column 0.
const FENCE_OPENERS = { '```html': 'html', '```js': 'js' };
const FENCE_LIKE_LINE = /^\s*(```|~~~)/;
// A family script is inline code shipped in every output: no token syntax, no
// colour constants (the ink rewrite never reaches it), nothing that closes the
// <script> early, and no network or script loading.
const REFUSED_SCRIPT_FORMS = [
  ['{{', /\{\{/],
  ['rgba(', /rgba\(/i],
  ['</script', /<\/script/i],
  ['fetch(', /fetch\(/i],
  ['import(', /import\(/i],
  ['XMLHttpRequest', /XMLHttpRequest/i],
  ['createElement(script)', /createElement\(\s*['"]script['"]/i],
  // `<!--` then `<script` inside a <script> switches the HTML parser into its
  // double-escaped state: the emitted </script> stops closing the element.
  ['<!--', /<!--/],
  ['<script', /<script/i],
];
const TOKEN_REF = /\{\{(typography|effects)\.([a-z0-9_]+)\.value\}\}/g;
const BLACK = 'rgba(0,0,0,';
const INK = 'rgba(var(--cv-ink),';
// Shadow tokens differ per mode, so they resolve through per-mode vars the
// render tool declares (--e-shadow-sm|md|lg) instead of a substituted value.
const SHADOW_VARS = { shadow_sm: 'var(--e-shadow-sm)', shadow_md: 'var(--e-shadow-md)', shadow_lg: 'var(--e-shadow-lg)' };
const NON_CANONICAL_BLACK = /rgba\(\s*0\s*,\s*0\s*,\s*0\s*,(?<!rgba\(0,0,0,)/;

function sectionAfter(md, heading) {
  const marker = `\n${heading}\n`;
  const start = md.indexOf(marker);
  if (start === -1) return null;
  const rest = md.slice(start + 1);
  const end = rest.indexOf('\n---');
  return end === -1 ? rest : rest.slice(0, end);
}

function renderOrder(md) {
  const body = sectionAfter(md, '## Render order');
  if (body === null) throw new InputError('catalogue has no "## Render order" section');
  const slugs = [];
  for (const line of body.split('\n').slice(1)) {
    const trimmed = line.trimStart();
    if (trimmed.startsWith('<!--') || trimmed.startsWith('#')) continue;
    const m = ENABLED_LINE.exec(line);
    if (m) slugs.push(m[1]);
    else if (NUMBERED_LINE.test(line)) throw new InputError(`render order line is not a family slug: "${line.trim()}"`);
  }
  return slugs;
}

function componentCss(md) {
  const body = sectionAfter(md, '## Component CSS');
  if (body === null) throw new InputError('catalogue has no "## Component CSS" section');
  const m = /```css\n([\s\S]*?)```/.exec(body);
  if (!m) throw new InputError('catalogue "## Component CSS" section has no css block');
  return m[1];
}

function parseCatalogue(md) {
  if (typeof md !== 'string') throw new InputError('catalogue must be a string');
  const css = componentCss(md);
  const families = renderOrder(md).map((slug) => {
    const body = sectionAfter(md, `## ${slug}`);
    if (body === null) throw new InputError(`render order names "${slug}" but the catalogue has no "## ${slug}" section`);
    const fences = familyFences(slug, body);
    const htmls = fences.filter((f) => f.label === 'html').map((f) => f.text);
    const scripts = fences.filter((f) => f.label === 'js').map((f) => f.text);
    if (htmls.length !== 2) {
      throw new InputError(`family "${slug}" must have exactly two html blocks (live demo, states matrix); found ${htmls.length}`);
    }
    if (htmls.some((h) => /<script/i.test(h))) {
      throw new InputError(`family "${slug}" has a <script> in an html block; a family script goes in its own js fence`);
    }
    if (scripts.length > 1) throw new InputError(`family "${slug}" must have at most one js block (family script); found ${scripts.length}`);
    if (scripts.length === 1 && fences[fences.length - 1].label !== 'js') {
      throw new InputError(`family "${slug}" has its js fence before its states matrix; the family script comes last`);
    }
    return { slug, title: titleOf(slug), demo: htmls[0], states: htmls[1], script: familyScript(slug, scripts) };
  });
  return { css, families };
}

// Fail closed rather than drop or truncate a block: outside a fence, any line
// that looks like a fence (bare ```, ~~~, another label, indented, CRLF) is
// refused; inside one, only an exact ``` line closes it, so backticks within a
// line stay content; a fence still open when the section ends is refused.
function familyFences(slug, body) {
  const fences = [];
  let open = null;
  for (const line of body.split('\n')) {
    if (open) {
      if (line === '```') {
        fences.push({ label: open.label, text: open.lines.map((l) => `${l}\n`).join('') });
        open = null;
      } else {
        open.lines.push(line);
      }
    } else if (Object.hasOwn(FENCE_OPENERS, line)) {
      open = { label: FENCE_OPENERS[line], lines: [] };
    } else if (FENCE_LIKE_LINE.test(line)) {
      throw new InputError(`family "${slug}" has fence line ${JSON.stringify(line)}; a family's fences open with \`\`\`html or \`\`\`js at the start of the line`);
    }
  }
  if (open) {
    throw new InputError(`family "${slug}" has an unclosed ${open.label} fence; no \`\`\` line closes it before the section ends (a line starting with --- ends the section)`);
  }
  return fences;
}

function familyScript(slug, scripts) {
  if (scripts.length === 0) return null;
  for (const [form, re] of REFUSED_SCRIPT_FORMS) {
    if (re.test(scripts[0])) throw new InputError(`family "${slug}" script contains refused form ${form}`);
  }
  return scripts[0];
}

function titleOf(slug) {
  return slug.split('-').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
}

const BACK_TO_TOP = '<p class="back-to-top"><a href="#top">Back to top ↑</a></p>';

// The brand bar's Components menu: one link per enabled family, in render
// order — the same list and ids the wrappers get, so every link resolves.
function buildMenu(families) {
  const items = families.map((f) => `<li><a href="#cv-family-${f.slug}">${titleOf(f.slug)}</a></li>`).join('');
  return `<a class="brand-menu-all" href="#components">All components</a><hr><ul>${items}</ul>`;
}

// The buffers are mode-free: one copy serves both modes. Every catalogue black
// neutral becomes rgba(var(--cv-ink),…); the render tool declares --cv-ink per
// mode (0,0,0 light, 255,255,255 dark), so the neutral flips with the mode.
function buildBuffers(catalogue) {
  let css = catalogue.css;
  let specimens = catalogue.families
    .map((f) => `<div class="cv-family" id="cv-family-${f.slug}"><h3>${f.title}</h3><p class="cv-note">Live demo</p>${f.demo}<p class="cv-note">States matrix</p>${f.states}${BACK_TO_TOP}</div>`)
    .join('');
  // The rewrite matches the exact form only; a spaced black would silently stay
  // black on dark, so refuse it.
  for (const buf of [css, specimens]) {
    const spacedBlack = buf.match(NON_CANONICAL_BLACK);
    if (spacedBlack) throw new InputError(`catalogue black constant "${spacedBlack[0]}" must be written ${BLACK}<alpha>) so the ink rewrite reaches it`);
  }
  // On the RAW buffers, before token substitution.
  css = css.split(BLACK).join(INK);
  specimens = specimens.split(BLACK).join(INK);
  if (css.includes(BLACK) || specimens.includes(BLACK)) throw new InputError(`ink rewrite incomplete: ${BLACK} survives`);
  // Family scripts follow every family, so any script reaches every specimen;
  // they never pass through the ink rewrite or token substitution.
  const scripts = catalogue.families
    .filter((f) => f.script !== null && f.script !== undefined)
    .map((f) => `<script>/* cv-family script: ${f.slug} */\n${f.script}</script>`)
    .join('');
  return { css, specimens, scripts };
}

function substituteTokens(text, tokens) {
  return text.replace(TOKEN_REF, (all, group, name) => {
    if (group === 'effects' && Object.hasOwn(SHADOW_VARS, name)) return SHADOW_VARS[name];
    const entry = tokens && tokens[group] && Object.hasOwn(tokens[group], name) ? tokens[group][name] : undefined;
    const value = entry && entry.value;
    if (typeof value !== 'string' && typeof value !== 'number') {
      throw new InputError(`unknown token reference ${all}`);
    }
    return String(value);
  });
}

// ---------- inject ----------

const PLACEHOLDERS = ['{{COMPONENT_STYLES}}', '{{COMPONENT_SPECIMENS}}', '{{STANDARDS_BLOCK}}'];
const TOKENS_BLOCKS = /<script type="application\/json" id="design-tokens-(light|dark)">([\s\S]*?)<\/script>/g;
const MENU_MARKER = '<!-- COMPONENT_MENU -->';
const FONT_FACES_MARKER = '<style id="brand-font-faces">/* BRAND_FONT_FACES */</style>';
const STANDARDS_OPEN = '<section id="standards"';

function countOf(haystack, needle) {
  return haystack.split(needle).length - 1;
}

// One or two token blocks, one per mode, each id-suffixed with its own
// meta.mode. `tokens` is the first block's set: the typography and motion the
// component CSS substitutes are mode-invariant.
function readTokens(html) {
  const blocks = [...html.matchAll(TOKENS_BLOCKS)];
  if (blocks.length === 0) throw new InputError('no <script type="application/json" id="design-tokens-<light|dark>"> block');
  if (blocks.length > 2) throw new InputError(`at most two design-tokens blocks, found ${blocks.length}`);
  const sets = blocks.map(([, suffix, text]) => {
    let tokens;
    try {
      tokens = JSON.parse(text);
    } catch (e) {
      throw new InputError(`design-tokens-${suffix} block is not valid JSON (${e.message})`);
    }
    const mode = tokens && tokens.meta && tokens.meta.mode;
    if (mode !== suffix) throw new InputError(`design-tokens-${suffix} meta.mode must be "${suffix}", got ${JSON.stringify(mode)}`);
    return tokens;
  });
  const modes = sets.map((t) => t.meta.mode);
  if (new Set(modes).size !== modes.length) throw new InputError(`design-tokens blocks must have distinct modes, found ${modes.join(', ')}`);
  return { tokens: sets[0], modes };
}

function injectBlocks(html, { catalogueMd, standardsHtml }) {
  if (typeof html !== 'string') throw new InputError('html must be a string');
  if (typeof standardsHtml !== 'string') throw new InputError('standards must be a string');
  for (const p of PLACEHOLDERS) {
    const n = countOf(html, p);
    if (n !== 1) throw new InputError(`placeholder ${p} must occur exactly once, found ${n}`);
  }
  const menuCount = countOf(html, MENU_MARKER);
  if (menuCount !== 1) throw new InputError(`marker ${MENU_MARKER} must occur exactly once, found ${menuCount}`);
  const { tokens, modes } = readTokens(html);
  const catalogue = parseCatalogue(catalogueMd);
  const buffers = buildBuffers(catalogue);
  const fills = {
    '{{COMPONENT_STYLES}}': substituteTokens(buffers.css, tokens),
    '{{COMPONENT_SPECIMENS}}': substituteTokens(buffers.specimens, tokens) + buffers.scripts,
    '{{STANDARDS_BLOCK}}': standardsHtml,
    [MENU_MARKER]: buildMenu(catalogue.families),
  };
  // One pass with a function replacer: inserted text is never rescanned, and
  // `$&` / `$1` inside CSS or HTML stay literal. The pattern is built from the
  // fill keys, so renaming a placeholder or the marker cannot desync it.
  const pattern = new RegExp(Object.keys(fills).map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), 'g');
  const out = html.replace(pattern, (p) => fills[p]);
  return { html: out, modes, families: catalogue.families.map((f) => f.slug) };
}

// ---------- post-inject checks (moved here from step-06 §C) ----------

function styleText(html) {
  return [...html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/g)].map((m) => m[1]).join('\n');
}

function cssRules(css) {
  const noComments = css.replace(/\/\*[\s\S]*?\*\//g, '');
  return [...noComments.matchAll(/([^{}]*)\{([^{}]*)\}/g)].map((m) => ({
    selectors: m[1].split(',').map((s) => s.trim()).filter(Boolean),
    body: m[2],
  }));
}

function setsProperty(body, names) {
  return new RegExp(`(?:^|[;\\s])(?:${names.join('|')})\\s*:`).test(body);
}

function isBrandBarLinkSelector(sel) {
  if (!sel.includes('.brand-bar')) return false;
  const last = sel.split(/[\s>+~]+/).filter(Boolean).pop();
  return /^a(?:$|[:.[])/.test(last);
}

function checkInjected(html) {
  const failures = [];

  const leftover = html.match(/\{\{[^{}]*\}\}/);
  if (leftover) failures.push(`unsubstituted placeholder ${leftover[0]}`);

  const standards = countOf(html, STANDARDS_OPEN);
  if (standards !== 1) failures.push(`${STANDARDS_OPEN}> must occur exactly once, found ${standards}`);

  const markers = countOf(html, FONT_FACES_MARKER);
  if (markers !== 1) failures.push(`brand-font-faces marker block must occur exactly once, found ${markers}`);
  else if (html.indexOf(FONT_FACES_MARKER) < html.indexOf(STANDARDS_OPEN)) {
    failures.push('brand-font-faces marker block must come after <section id="standards">');
  }

  if (!html.includes('class="cv-btn')) failures.push('no class="cv-btn — the component specimens did not land');

  const declared = new Set([...html.matchAll(/(--(?:(?:c|on|e)-[a-z0-9-]+|cv-ink))\s*:/g)].map((m) => m[1]));
  const used = new Set([...html.matchAll(/var\(\s*(--(?:(?:c|on|e)-[a-z0-9-]+|cv-ink))/g)].map((m) => m[1]));
  const undeclared = [...used].filter((n) => !declared.has(n)).sort();
  if (undeclared.length) failures.push(`palette vars used but not declared: ${undeclared.join(', ')}`);

  const rules = cssRules(styleText(html));
  const picker = rules.filter((r) => r.selectors.some((s) => s.includes('::-webkit-calendar-picker-indicator'))
    && setsProperty(r.body, ['color', 'fill', 'filter']));
  if (picker.length) failures.push('a ::-webkit-calendar-picker-indicator rule sets color, fill or filter');
  if (html.includes('cv-input-icon') || html.includes('cv-input-wrap')) failures.push('cv-input-icon / cv-input-wrap must not appear');

  const brandBar = rules.filter((r) => r.selectors.includes('.brand-bar'));
  if (!brandBar.some((r) => /(?:^|[;\s])background\s*:\s*var\(--c-brand\)/.test(r.body))) {
    failures.push('.brand-bar rule must set background: var(--c-brand)');
  }
  const brandRules = rules.filter((r) => r.selectors.some((s) => s.includes('.brand-bar')));
  if (brandRules.some((r) => r.body.includes('--c-primary'))) failures.push('a .brand-bar rule uses --c-primary');
  if (brandRules.some((r) => r.selectors.some(isBrandBarLinkSelector) && r.body.includes('var(--c-brand)'))) {
    failures.push('a .brand-bar … a rule uses var(--c-brand)');
  }

  // 8. Every tooltip trigger names exactly one popover element.
  const tipTargets = new Set([...html.matchAll(/\sdata-cv-tip="([^"]*)"/g)].map((m) => m[1]));
  const startTags = tipTargets.size ? html.match(/<[a-zA-Z][^>]*>/g) : [];
  for (const id of tipTargets) {
    const idAttr = new RegExp(`\\sid="${id.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}"`);
    const tags = startTags.filter((tag) => idAttr.test(tag));
    if (tags.length !== 1 || !/\spopover[\s=>/]/.test(tags[0])) {
      failures.push(`tooltip target "${id}" missing or not a popover`);
    }
  }

  return failures;
}

// ---------- CLI ----------

const USAGE = 'usage: design-system-blocks.cjs inject --html <path> [--catalogue <path>] [--standards <path>]';

function inject(argv) {
  const fs = require('node:fs');
  const path = require('node:path');
  const crypto = require('node:crypto');
  const arg = (name) => {
    const i = argv.indexOf(name);
    return i !== -1 && i + 1 < argv.length ? argv[i + 1] : undefined;
  };
  const file = arg('--html');
  if (!file) throw new InputError('inject needs --html');
  const repo = path.resolve(__dirname, '..', '..');
  const cataloguePath = arg('--catalogue') || path.join(repo, 'framework/agents/design-system-styler/data/component-catalogue.md');
  const standardsPath = arg('--standards') || path.join(repo, 'framework/assets/design-system-standards.html');
  const injected = injectBlocks(fs.readFileSync(file, 'utf8'), {
    catalogueMd: fs.readFileSync(cataloguePath, 'utf8'),
    standardsHtml: fs.readFileSync(standardsPath, 'utf8'),
  });
  const failures = checkInjected(injected.html);
  if (failures.length) throw new InputError(failures.join('; '));
  fs.writeFileSync(file, injected.html);
  const disk = fs.readFileSync(file);
  return { sha256: crypto.createHash('sha256').update(disk).digest('hex'), bytes: disk.length, modes: injected.modes, families: injected.families };
}

function main(argv) {
  const [op, ...rest] = argv;
  if (op !== 'inject') {
    process.stderr.write(USAGE + '\n');
    return 2;
  }
  try {
    process.stdout.write(JSON.stringify(inject(rest), null, 2) + '\n');
    return 0;
  } catch (e) {
    process.stderr.write(`design-system-blocks inject: ${String(e && e.message ? e.message : e).split('\n')[0]}\n`);
    return 2;
  }
}

module.exports = { InputError, parseCatalogue, titleOf, buildMenu, buildBuffers, substituteTokens, readTokens, injectBlocks, checkInjected };

if (require.main === module) process.exitCode = main(process.argv.slice(2));
