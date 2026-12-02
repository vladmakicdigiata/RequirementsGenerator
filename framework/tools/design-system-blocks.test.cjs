'use strict';
// Unit tests for design-system-blocks.cjs. Run: node --test framework/tools/design-system-blocks.test.cjs
const test = require('node:test');
const assert = require('node:assert/strict');

const fs = require('node:fs');
const path = require('node:path');

const blocks = require('./design-system-blocks.cjs');
const { InputError, parseCatalogue, titleOf, buildBuffers, substituteTokens } = blocks;

const REPO = path.resolve(__dirname, '..', '..');
const CATALOGUE_PATH = path.join(REPO, 'framework/agents/design-system-styler/data/component-catalogue.md');
const CATALOGUE_MD = fs.readFileSync(CATALOGUE_PATH, 'utf8');

const FENCE = '```';

// A minimal catalogue in the real file's shape. `order` is the Render order
// body; `families` maps slug → array of html fence bodies, or
// `{ html: [...], js: [...] }` to add js fences after the html ones.
function syntheticCatalogue(order, families) {
  const parts = [
    '# Component Catalogue\n\n## Render order\n\n',
    order.join('\n'),
    '\n\n---\n\n## Component CSS\n\n',
    `${FENCE}css\n.cv-a { color: rgba(0,0,0,0.1); }\n${FENCE}\n`,
  ];
  for (const [slug, entry] of Object.entries(families)) {
    const { html, js = [] } = Array.isArray(entry) ? { html: entry } : entry;
    parts.push(`\n---\n\n## ${slug}\n\n`);
    for (const h of html) parts.push(`### Block\n\n${FENCE}html\n${h}\n${FENCE}\n\n`);
    for (const j of js) parts.push(`### Script\n\n${FENCE}js\n${j}\n${FENCE}\n\n`);
  }
  parts.push('\n---\n');
  return parts.join('');
}

function tokensWith(overrides = {}) {
  const typography = {};
  for (const k of ['heading_family', 'heading_weight', 'body_family', 'body_weight', 'size_xs', 'size_sm',
    'size_base', 'size_lg', 'size_xl', 'size_2xl', 'size_3xl', 'size_4xl', 'lh_tight', 'lh_base', 'lh_loose']) {
    typography[k] = { value: `T-${k}` };
  }
  const effects = {};
  for (const k of ['shadow_sm', 'shadow_md', 'shadow_lg', 'transition_fast', 'transition_base',
    'transition_slow', 'easing_standard']) {
    effects[k] = { value: `E-${k}` };
  }
  const t = { typography, effects };
  for (const [p, v] of Object.entries(overrides)) {
    const [group, name] = p.split('.');
    t[group][name] = { value: v };
  }
  return t;
}

// Top-level CSS rules as { selectors, decls }. A multi-line rule closes at a
// `}` that starts a line, so `{{…}}` token references in its body never cut it
// short; a one-line rule closes at the `}` that ends its line. Indented rules
// (inside @media) are skipped. `decls` holds each `prop: value` without its `;`,
// so `color: x` never matches inside `border-color: x`.
function cssRules(css) {
  const re = /^([^{}\s@][^{}]*?)\s*\{(?:([^\n]*)\}[ \t]*$|([\s\S]*?)\n\})/gm;
  return [...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(re)].map((m) => ({
    selectors: m[1].split(',').map((s) => s.trim()),
    decls: (m[2] ?? m[3]).split(';').map((d) => d.trim()).filter(Boolean),
  }));
}

// Declarations of the one rule whose selector list holds every given selector.
function ruleDecls(css, ...selectors) {
  const found = cssRules(css).filter((r) => selectors.every((s) => r.selectors.includes(s)));
  assert.equal(found.length, 1, `rules grouping ${selectors.join(' + ')}`);
  return found[0].decls;
}

test('test_css_rules_helper_shapes', () => {
  const css = '\n/* a { b } */\n.a { color: red; }\n.b,\n.c {\n  border-color: blue;\n  font: {{t.v}};\n}\n'
    + '@media (x) {\n  .d { color: red; }\n}\n.e { content: "}"; }\n';
  assert.deepEqual(ruleDecls(css, '.a'), ['color: red']);
  assert.deepEqual(ruleDecls(css, '.c', '.b'), ['border-color: blue', 'font: {{t.v}}']);
  assert.ok(!ruleDecls(css, '.b').includes('color: blue'));
  assert.equal(cssRules(css).filter((r) => r.selectors.includes('.d')).length, 0);
  assert.deepEqual(ruleDecls(css, '.e'), ['content: "}"']);
});

test('test_parse_real_catalogue_families_in_render_order', () => {
  const cat = parseCatalogue(CATALOGUE_MD);
  assert.deepEqual(cat.families.map((f) => f.slug),
    ['buttons', 'form-inputs', 'alerts', 'toasts', 'badges', 'cards', 'data-table', 'list', 'breadcrumb', 'tabs', 'accordion', 'tooltip', 'modal', 'page-loading', 'brand']);
  for (const f of cat.families) {
    assert.ok(f.demo.length > 0, `${f.slug} demo empty`);
    assert.ok(f.states.length > 0, `${f.slug} states empty`);
  }
  assert.ok(cat.css.includes('.cv-btn'));
  assert.ok(!cat.css.includes(FENCE));
});

test('test_accordion_single_open_group_shares_one_name', () => {
  const acc = parseCatalogue(CATALOGUE_MD).families.find((f) => f.slug === 'accordion');
  assert.ok(acc, 'accordion family missing');
  assert.equal(acc.demo.split('name="cv-acc-single"').length - 1, 3);
  // The demo holds two accordions: single-open first, multi-open second.
  const accordions = acc.demo.split('<div class="cv-accordion">').slice(1);
  assert.equal(accordions.length, 2);
  assert.ok(!accordions[1].includes('name='), 'multi-open accordion must not use name=');
});

function tooltipFamily() {
  const cat = parseCatalogue(CATALOGUE_MD);
  const tip = cat.families.find((f) => f.slug === 'tooltip');
  assert.ok(tip, 'tooltip family missing');
  return { css: cat.css, tip };
}

test('test_tooltip_measure_is_43ch', () => {
  const { css } = tooltipFamily();
  assert.ok(css.includes('--cv-tip-measure: 43ch;'));
  assert.ok(css.includes('max-inline-size: min(var(--cv-tip-measure), calc(100vw - 16px));'));
});

test('test_tooltip_every_trigger_is_focusable_and_resolves', () => {
  const { tip } = tooltipFamily();
  const triggers = [...tip.demo.matchAll(/<[a-z]+\b[^>]*\sdata-cv-tip="([^"]+)"[^>]*>/g)];
  assert.ok(triggers.length >= 6, `only ${triggers.length} triggers`);
  for (const [tag, id] of triggers) {
    assert.ok(tag.startsWith('<button') || tag.includes('tabindex="0"'), `not focusable: ${tag}`);
    const targets = tip.demo.match(new RegExp(`<[a-z]+\\b[^>]*\\sid="${id}"[^>]*>`, 'g')) || [];
    assert.equal(targets.length, 1, `id ${id}`);
    assert.ok(targets[0].includes('popover="hint"') && targets[0].includes('role="tooltip"'), targets[0]);
  }
});

test('test_tooltip_disabled_reason_uses_host', () => {
  const { css, tip } = tooltipFamily();
  assert.match(tip.demo,
    /<span class="cv-tip-host" role="group" aria-label="[^"]+" tabindex="0" data-cv-tip="[^"]+"[^>]*><button[^>]*disabled>/);
  assert.ok(css.includes('.cv-tip-host'));
});

test('test_tooltip_script_guards_and_follows_scroll', () => {
  const { tip } = tooltipFamily();
  assert.ok(tip.script.includes('HTMLElement.prototype.showPopover'));
  assert.ok(tip.script.includes('place(openTrigger, openTip)'));
  assert.ok(!tip.script.includes("'scroll', hideNow"));
  // The template scrolls smoothly, so a trigger that focus scrolls into view
  // starts off-screen: its bubble must survive the scroll, not close on it.
  assert.ok(tip.script.includes('openTrigger !== document.activeElement'));
});

test('test_tooltip_demo_groups_fill_the_row', () => {
  // .cv-row wraps, so a wrapping column line takes its width from the nowrap
  // table's min-content and overflows a 375px page unless the width is definite.
  const { css } = tooltipFamily();
  assert.ok(ruleDecls(css, '.cv-tip-groups').includes('width: 100%'));
});

test('test_tooltip_bubble_uses_shadow_lg', () => {
  const { css } = tooltipFamily();
  assert.ok(ruleDecls(css, '.cv-tip').some((d) => d.includes('{{effects.shadow_lg.value}}')));
  assert.ok(!css.includes('cv-tip-balance'));
});

test('test_families_with_script', () => {
  assert.deepEqual(parseCatalogue(CATALOGUE_MD).families.filter((f) => f.script).map((f) => f.slug), ['form-inputs', 'tooltip', 'modal', 'page-loading', 'brand']);
});

test('test_brand_menu_css_contract', () => {
  const { css } = parseCatalogue(CATALOGUE_MD);
  const menu = ruleDecls(css, '.brand-menu');
  for (const d of ['position-anchor: --brand-menu', 'position-area: bottom span-right', 'position-try-fallbacks: flip-inline',
    'background: var(--c-surface)', 'border: 1px solid rgba(0,0,0,0.12)']) assert.ok(menu.includes(d), d);
  assert.ok(ruleDecls(css, '.brand-bar-menu-btn').includes('anchor-name: --brand-menu'));
  const sels = cssRules(css).flatMap((r) => r.selectors);
  for (const s of ['.brand-bar-nav ul', '.brand-bar-nav a', '.brand-bar-nav a:hover', '.brand-bar-nav a:active']) {
    assert.ok(!sels.includes(s), `${s} must be child-scoped`);
  }
  assert.ok(sels.includes('.brand-bar-nav > ul'));
  assert.ok(menu.includes('max-height: calc(100vh - 116px)'));
  assert.ok(/@supports not \(position-area: bottom\)[\s\S]*?max-width: 760px[\s\S]*?top: 93px/.test(css), 'two-row fallback');
  assert.ok(ruleDecls(css, '.cv-family > .back-to-top').includes('border-top: 0'));
  assert.ok(css.indexOf('.brand-menu a {') > css.indexOf('.brand-bar a {'), 'panel link rule must follow .brand-bar a');
});

test('test_brand_script_contract', () => {
  const brand = parseCatalogue(CATALOGUE_MD).families.find((f) => f.slug === 'brand');
  for (const s of ["getElementById('brand-menu')", 'showPopover()', 'hidePopover()', "'pointerenter'", "'pointerleave'",
    "'focusin'", "'Escape'", "pointerType !== 'mouse'", "CSS.supports('position-area: bottom')"]) assert.ok(brand.script.includes(s), s);
  assert.ok(!/'click'|getBoundingClientRect|style\./.test(brand.script), 'clicks only navigate; placement is CSS-only');
});

function pageLoadingFamily() {
  const cat = parseCatalogue(CATALOGUE_MD);
  const pl = cat.families.find((f) => f.slug === 'page-loading');
  assert.ok(pl, 'page-loading family missing');
  return { css: cat.css, demo: pl.demo, states: pl.states, script: pl.script };
}

const count = (s, sub) => s.split(sub).length - 1;

function formInputsFamily() {
  const cat = parseCatalogue(CATALOGUE_MD);
  const fi = cat.families.find((f) => f.slug === 'form-inputs');
  assert.ok(fi, 'form-inputs family missing');
  return { css: cat.css, demo: fi.demo, states: fi.states, script: fi.script };
}

const SLIDER_LABELS = ['Slider', 'Slider hover', 'Slider dragging', 'Slider focus', 'Slider disabled', 'Slider min', 'Slider max'];

test('test_slider_css_contract', () => {
  const { css } = formInputsFamily();
  // --pos is set inline on .cv-range-wrap only; a CSS default on the input
  // would override the inherited value (the prototype's bug).
  for (const r of cssRules(css)) {
    if (r.selectors.some((s) => s.includes('.cv-range'))) {
      assert.ok(!r.decls.some((d) => d.startsWith('--pos:')), `--pos declared on ${r.selectors.join(', ')}`);
    }
  }
  // `* { box-sizing }` does not reach pseudo-elements; both thumbs size themselves.
  for (const thumb of ['.cv-range::-webkit-slider-thumb', '.cv-range::-moz-range-thumb']) {
    const decls = ruleDecls(css, thumb);
    for (const d of ['box-sizing: border-box', 'width: 18px', 'height: 18px']) assert.ok(decls.includes(d), `${thumb}: ${d}`);
  }
  for (const [pseudo, force] of [[':hover:not(:disabled)', '.cv-force-hover'], [':active', '.cv-force-active'], [':focus-visible', '.cv-force-focus']]) {
    for (const thumb of ['::-webkit-slider-thumb', '::-moz-range-thumb']) {
      ruleDecls(css, `.cv-range${pseudo}${thumb}`, `.cv-range${force}${thumb}`);
    }
  }
  // :hover still matches a disabled input; a halo there is a false affordance.
  // Scans the raw text, not cssRules(), so a hover rule nested in @media is caught too.
  const bareHover = [...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/\.cv-range(?![\w-])[^{},;]*:hover(?!:not\(:disabled\))/g)];
  assert.deepEqual(bareHover.map((m) => m[0]), [], 'hover halo on a disabled slider');
  assert.deepEqual(ruleDecls(css, '.cv-range-wrap:has(> .cv-range:disabled)', '.cv-range-wrap.cv-force-disabled'), ['opacity: 0.5']);
  assert.ok(ruleDecls(css, '.cv-range-bubble').includes('color: var(--on-primary)'));
});

test('test_slider_engine_pseudos_never_share_a_rule', () => {
  // A selector list holding one unknown pseudo-element is dropped whole.
  const { css } = formInputsFamily();
  const rules = cssRules(css);
  assert.ok(rules.filter((r) => r.selectors.some((s) => s.includes('::-moz-range-'))).length >= 6, 'Firefox slider rules missing');
  for (const r of rules) {
    const webkit = r.selectors.some((s) => s.includes('::-webkit-'));
    const moz = r.selectors.some((s) => s.includes('::-moz-'));
    assert.ok(!(webkit && moz), `mixed engine pseudos: ${r.selectors.join(', ')}`);
  }
});

test('test_slider_demo_markup', () => {
  const { demo } = formInputsFamily();
  assert.equal(count(demo, 'type="range"'), 1);
  const tag = demo.match(/<input[^>]*type="range"[^>]*>/)[0];
  for (const a of ['id="cv-demo-range"', 'min="1"', 'max="10"', 'step="1"', 'value="6"', 'aria-describedby="cv-demo-range-hint"']) {
    assert.ok(tag.includes(a), a);
  }
  assert.equal(count(demo, 'for="cv-demo-range"'), 1);
  assert.equal(count(demo, 'id="cv-demo-range-hint"'), 1);
  const at = demo.indexOf('type="range"');
  assert.ok(at > demo.indexOf('id="cv-demo-select"'), 'slider before Country');
  assert.ok(at < demo.indexOf('class="cv-check-row"'), 'slider after the first check row');
  assert.ok(demo.includes('<span class="cv-range-bubble" aria-hidden="true">6</span>'));
  assert.ok(!demo.includes('<output'), 'an <output> would announce every change twice');
});

test('test_slider_static_specimens_are_consistent', () => {
  const { demo, states } = formInputsFamily();
  const pieces = (demo + states).split('<div class="cv-range-wrap').slice(1);
  assert.equal(pieces.length, 8);
  for (const p of pieces) {
    const v = Number(p.match(/value="(\d+)"/)[1]);
    const expected = String(Number(((v - 1) / 9).toFixed(4)));
    assert.equal(p.match(/--pos: ([\d.]+)/)[1], expected, `--pos for value ${v}`);
    assert.equal(Number(p.match(/<span class="cv-range-bubble" aria-hidden="true">(\d+)<\/span>/)[1]), v, `bubble for value ${v}`);
    const scale = p.match(/<div class="cv-range-scale"[^>]*>([\s\S]*?)<\/div>/)[1];
    const spans = [...scale.matchAll(/<span( class="cv-current")?>(\d+)<\/span>/g)];
    assert.deepEqual(spans.map((s) => Number(s[2])), [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    assert.deepEqual(spans.filter((s) => s[1]).map((s) => Number(s[2])), [v], `cv-current for value ${v}`);
  }
  for (const label of SLIDER_LABELS) assert.ok(states.includes(`<span class="cv-state-label">${label}</span>`), label);
  assert.equal(count(states, 'type="range"'), 7);
  const cells = states.split('<div class="cv-state-cell">').filter((c) => c.includes('cv-range'));
  assert.equal(cells.length, 7);
  for (const c of cells) assert.ok(!c.includes('id='), `slider cell carries an id: ${c.slice(0, 80)}`);
});

test('test_slider_script_contract', () => {
  const { script } = formInputsFamily();
  assert.ok(script, 'form-inputs script missing');
  assert.ok(script.trim().startsWith('(() => {'));
  for (const s of ["querySelectorAll('.cv-range')", "setProperty('--pos'", '(v - min) / (max - min)', "'cv-current'", "addEventListener('input'"]) {
    assert.ok(script.includes(s), s);
  }
});

const PASSWORD_LABELS = ['Password', 'Password shown', 'Password focus', 'Eye hover', 'Eye focus', 'Password error', 'Password disabled'];

test('test_password_css_contract', () => {
  const { css } = formInputsFamily();
  // A selector list holding one unknown pseudo-element is dropped whole, so
  // Edge's reveal eye is switched off by a rule of its own.
  const ms = cssRules(css).filter((r) => r.selectors.some((s) => s.includes('::-ms-')));
  assert.equal(ms.length, 1, '::-ms- rules');
  assert.deepEqual(ms[0].selectors, ['.cv-input[type="password"]::-ms-reveal']);
  assert.deepEqual(ms[0].decls, ['display: none']);
  const focus = ruleDecls(css, '.cv-password:focus-within', '.cv-password:has(.cv-force-focus)');
  for (const d of ['border-color: var(--c-primary)', 'box-shadow: 0 0 0 3px rgba(0,0,0,0.04)']) assert.ok(focus.includes(d), d);
  assert.deepEqual(ruleDecls(css, '.cv-password:has(> .cv-input.cv-error)', '.cv-password:has(> .cv-input.cv-force-error)'),
    ['border-color: var(--c-error)']);
  assert.ok(ruleDecls(css, '.cv-password:has(> .cv-input:disabled)', '.cv-password:has(> .cv-input.cv-force-disabled)').includes('opacity: 0.5'));
  // The wrapper draws the border: the inner input's own border, halo and dimming are off.
  const inner = ruleDecls(css, '.cv-password > .cv-input', '.cv-password > .cv-input:focus', '.cv-password > .cv-input:disabled',
    '.cv-password > .cv-input.cv-force-focus', '.cv-password > .cv-input.cv-force-disabled');
  for (const d of ['border: 0', 'box-shadow: none', 'opacity: 1']) assert.ok(inner.includes(d), d);
  for (const [live, force] of [[':hover:not(:disabled)', '.cv-force-hover'], [':active:not(:disabled)', '.cv-force-active'], [':focus-visible', '.cv-force-focus']]) {
    ruleDecls(css, `.cv-password-toggle${live}`, `.cv-password-toggle${force}`);
  }
  // No hover / press affordance on a disabled eye.
  assert.doesNotMatch(css.replace(/\/\*[\s\S]*?\*\//g, ''), /\.cv-password-toggle:(hover|active)(?!:not\(:disabled\))/);
});

test('test_password_demo_markup', () => {
  const { demo } = formInputsFamily();
  assert.equal(count(demo, 'type="password"'), 1);
  const input = demo.match(/<input[^>]*type="password"[^>]*>/)[0];
  for (const a of ['id="cv-demo-password"', 'class="cv-input"', 'autocomplete="new-password"', 'aria-describedby="cv-demo-password-hint"']) {
    assert.ok(input.includes(a), a);
  }
  const button = demo.match(/<button[^>]*class="cv-password-toggle"[^>]*>/)[0];
  for (const a of ['type="button"', 'aria-controls="cv-demo-password"', 'aria-pressed="false"', 'aria-label="Show password"']) {
    assert.ok(button.includes(a), a);
  }
  assert.equal(count(demo, 'for="cv-demo-password"'), 1);
  assert.equal(count(demo, 'id="cv-demo-password-hint"'), 1);
  const at = demo.indexOf('type="password"');
  assert.ok(at > demo.indexOf('id="cv-demo-email"'), 'password before Work email');
  assert.ok(at < demo.indexOf('id="cv-demo-date"'), 'password after Start date');
  assert.equal(count(demo, 'class="cv-password-eye"'), 1);
  assert.equal(count(demo, 'class="cv-password-eye-off"'), 1);
  assert.ok(!demo.includes('<form'), 'a form would make Enter submit');
});

test('test_password_state_cells', () => {
  const { states } = formInputsFamily();
  const pieces = states.split('<div class="cv-state-cell">').filter((c) => c.includes('cv-password'));
  assert.equal(pieces.length, PASSWORD_LABELS.length);
  pieces.forEach((p, i) => {
    const label = PASSWORD_LABELS[i];
    assert.ok(p.includes(`<span class="cv-state-label">${label}</span>`), label);
    assert.ok(p.includes('class="cv-password-eye"') && p.includes('class="cv-password-eye-off"'), `${label}: both icons`);
    // \sid= so aria-invalid="true" on the error cell does not count as an id.
    assert.ok(!/\sid=/.test(p) && !p.includes('aria-controls'), `${label}: id / aria-controls`);
    if (label === 'Password shown') {
      assert.ok(p.includes('type="text"') && p.includes('aria-pressed="true"'), label);
    } else {
      assert.ok(p.includes('type="password"') && p.includes('aria-pressed="false"'), label);
    }
  });
  const disabled = pieces[PASSWORD_LABELS.indexOf('Password disabled')];
  assert.match(disabled.match(/<input[^>]*>/)[0], /\sdisabled[\s>]/);
  assert.match(disabled.match(/<button[^>]*>/)[0], /\sdisabled[\s>]/);
  const error = pieces[PASSWORD_LABELS.indexOf('Password error')];
  assert.ok(error.includes('aria-invalid="true"') && error.includes('Use at least 12 characters'));
  assert.ok(states.indexOf(pieces[0]) > states.indexOf('Slider max'), 'password cells after Slider max');
});

test('test_password_script_contract', () => {
  const { script } = formInputsFamily();
  for (const s of ["querySelectorAll('.cv-password-toggle')", "closest('.cv-password')", "setAttribute('aria-pressed'", "input.type === 'password'"]) {
    assert.ok(script.includes(s), s);
  }
  assert.ok(script.indexOf("querySelectorAll('.cv-range')") < script.indexOf("querySelectorAll('.cv-password-toggle')"), 'slider loop first');
  assert.ok(script.trim().endsWith('})();'));
  assert.equal(count(script, '(() => {'), 1, 'one IIFE');
});

const SEARCH_LABELS = ['Search empty', 'Search filled', 'Search focus', 'Clear hover', 'Clear focus', 'Search disabled'];

test('test_search_css_contract', () => {
  const { css } = formInputsFamily();
  // A selector list holding one unknown pseudo-element is dropped whole, so the
  // browser's own clear button is switched off by a rule of its own.
  const wk = cssRules(css).filter((r) => r.selectors.some((s) => s.includes('::-webkit-search-')));
  assert.equal(wk.length, 2, '::-webkit-search- rules');
  const cancel = wk.find((r) => r.selectors.some((s) => s.includes('cancel-button')));
  assert.ok(cancel, 'cancel-button rule');
  assert.deepEqual(cancel.selectors, ['.cv-search > .cv-input::-webkit-search-cancel-button']);
  assert.ok(cancel.decls.includes('display: none'));
  const deco = wk.find((r) => r !== cancel);
  assert.deepEqual(deco.selectors, ['.cv-search > .cv-input::-webkit-search-decoration']);
  const focus = ruleDecls(css, '.cv-search:focus-within', '.cv-search:has(.cv-force-focus)');
  for (const d of ['border-color: var(--c-primary)', 'box-shadow: 0 0 0 3px rgba(0,0,0,0.04)']) assert.ok(focus.includes(d), d);
  assert.ok(ruleDecls(css, '.cv-search:has(> .cv-input:disabled)', '.cv-search:has(> .cv-input.cv-force-disabled)').includes('opacity: 0.5'));
  // The wrapper draws the border: the inner input's own border, halo and dimming are off.
  const inner = ruleDecls(css, '.cv-search > .cv-input', '.cv-search > .cv-input:focus', '.cv-search > .cv-input:disabled',
    '.cv-search > .cv-input.cv-force-focus', '.cv-search > .cv-input.cv-force-disabled');
  for (const d of ['border: 0', 'box-shadow: none', 'opacity: 1']) assert.ok(inner.includes(d), d);
  for (const [live, force] of [[':hover', '.cv-force-hover'], [':active', '.cv-force-active'], [':focus-visible', '.cv-force-focus']]) {
    ruleDecls(css, `.cv-search-clear${live}`, `.cv-search-clear${force}`);
  }
  // The × shows only while the field has content (no script needed).
  assert.deepEqual(ruleDecls(css, '.cv-search:has(> .cv-input:placeholder-shown) > .cv-search-clear',
    '.cv-search:has(> .cv-input:disabled) > .cv-search-clear'), ['display: none']);
});

test('test_search_demo_markup', () => {
  const { demo } = formInputsFamily();
  assert.equal(count(demo, 'type="search"'), 1);
  const input = demo.match(/<input[^>]*type="search"[^>]*>/)[0];
  for (const a of ['id="cv-demo-search"', 'class="cv-input"', 'placeholder="Name, reference or email"', 'autocomplete="off"',
    'aria-describedby="cv-demo-search-hint"']) {
    assert.ok(input.includes(a), a);
  }
  const button = demo.match(/<button[^>]*class="cv-search-clear"[^>]*>/)[0];
  for (const a of ['type="button"', 'aria-controls="cv-demo-search"', 'aria-label="Clear search"']) assert.ok(button.includes(a), a);
  assert.equal(count(demo, 'for="cv-demo-search"'), 1);
  assert.equal(count(demo, 'id="cv-demo-search-hint"'), 1);
  const at = demo.indexOf('type="search"');
  assert.ok(at > demo.indexOf('id="cv-demo-select"'), 'searchbox after Country');
  assert.ok(at < demo.indexOf('type="range"'), 'searchbox directly above the slider');
  assert.equal(count(demo, 'class="cv-search-icon"'), 1);
  assert.ok(!demo.includes('<form'), 'a form would make Enter submit');
});

test('test_search_state_cells', () => {
  const { states } = formInputsFamily();
  const pieces = states.split('<div class="cv-state-cell">').filter((c) => c.includes('cv-search'));
  assert.equal(pieces.length, SEARCH_LABELS.length);
  pieces.forEach((p, i) => {
    const label = SEARCH_LABELS[i];
    assert.ok(p.includes(`<span class="cv-state-label">${label}</span>`), label);
    for (const s of ['type="search"', 'placeholder="', 'class="cv-search-icon"', 'class="cv-search-clear']) assert.ok(p.includes(s), `${label}: ${s}`);
    assert.ok(!/\sid=/.test(p) && !p.includes('aria-controls'), `${label}: id / aria-controls`);
    if (label === 'Search empty') assert.ok(!p.includes('value='), label);
    else assert.ok(p.includes('value="Acme Ltd"'), label);
  });
  const disabled = pieces[SEARCH_LABELS.indexOf('Search disabled')];
  assert.match(disabled.match(/<input[^>]*>/)[0], /\sdisabled[\s>]/);
  assert.match(disabled.match(/<button[^>]*>/)[0], /\sdisabled[\s>]/);
  assert.ok(states.indexOf(pieces[0]) > states.indexOf('Password disabled'), 'search cells after Password disabled');
});

test('test_search_every_searchbox_has_a_placeholder', () => {
  // :placeholder-shown hides the ×; without a placeholder it shows on an empty field.
  const { demo, states } = formInputsFamily();
  const tags = (demo + states).match(/<input[^>]*type="search"[^>]*>/g) || [];
  assert.ok(tags.length > 0, 'no searchbox');
  for (const t of tags) assert.ok(t.includes('placeholder="'), t);
});

test('test_search_script_contract', () => {
  const { script } = formInputsFamily();
  for (const s of ["querySelectorAll('.cv-search-clear')", "closest('.cv-search')", "dispatchEvent(new Event('input'",
    "e.key === 'Escape' && input.value", 'input.focus()']) {
    assert.ok(script.includes(s), s);
  }
  assert.ok(script.indexOf("querySelectorAll('.cv-password-toggle')") < script.indexOf("querySelectorAll('.cv-search-clear')"), 'password loop first');
  assert.ok(script.trim().endsWith('})();'));
  assert.equal(count(script, '(() => {'), 1, 'one IIFE');
});

test('test_page_loading_spinner_is_ring_with_primary_arc', () => {
  const { css } = pageLoadingFamily();
  const decls = ruleDecls(css, '.cv-spinner');
  for (const d of ['width: 40px', 'height: 40px', 'border-radius: 50%', 'border: 4px solid rgba(0,0,0,0.12)',
    'border-top-color: var(--c-primary)', 'animation: cv-spin 800ms linear infinite']) {
    assert.ok(decls.includes(d), d);
  }
  // Reused, not redefined (comments stripped: the block's own comment names it).
  assert.equal(count(css.replace(/\/\*[\s\S]*?\*\//g, ''), '@keyframes cv-spin'), 1);
});

test('test_page_loading_veil_follows_background', () => {
  const { css } = pageLoadingFamily();
  const veil = ruleDecls(css, '.cv-pageload');
  for (const d of ['position: absolute', 'inset: 0',
    'background: color-mix(in srgb, var(--c-background) 75%, transparent)', 'cursor: progress']) {
    assert.ok(veil.includes(d), d);
  }
  assert.ok(ruleDecls(css, '.cv-pageload[hidden]').includes('display: none'));
  const fixed = ruleDecls(css, '.cv-pageload.cv-pageload-fixed');
  assert.ok(fixed.includes('position: fixed'));
  assert.ok(fixed.includes('z-index: 1000'));
});

test('test_page_loading_reduced_motion_slows_not_stops', () => {
  const { css } = pageLoadingFamily();
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{\s*\.cv-spinner \{ animation-duration: 2400ms; \}\s*\}/);
  // Indented @media rules included: no .cv-spinner rule anywhere stops the spin.
  assert.doesNotMatch(css, /\.cv-spinner[^{}]*\{[^}]*animation:\s*none/);
});

test('test_page_loading_demo_wiring', () => {
  const { demo } = pageLoadingFamily();
  const tags = (attr) => demo.match(new RegExp(`<[a-z]+\\b[^>]*\\s${attr}[^>]*>`, 'g')) || [];
  const regionTriggers = tags('data-cv-pageload-trigger="region"');
  const windowTriggers = tags('data-cv-pageload-trigger="window"');
  assert.equal(regionTriggers.length, 1);
  assert.equal(windowTriggers.length, 1);
  for (const t of [...regionTriggers, ...windowTriggers]) assert.ok(t.startsWith('<button type="button"'), t);
  const regionOverlays = tags('data-cv-pageload-overlay="region"');
  const windowOverlays = tags('data-cv-pageload-overlay="window"');
  assert.equal(regionOverlays.length, 1);
  assert.equal(windowOverlays.length, 1);
  for (const t of [...regionOverlays, ...windowOverlays]) {
    assert.ok(t.includes('aria-hidden="true"'), t);
    assert.match(t, /\shidden[\s>]/);
  }
  assert.ok(windowOverlays[0].includes('class="cv-pageload cv-pageload-fixed"'), windowOverlays[0]);
  assert.equal(count(demo, 'role="status"'), 1);
  const statusTags = tags('data-cv-pageload-status');
  assert.equal(statusTags.length, 1);
  assert.ok(statusTags[0].includes('role="status"'), statusTags[0]);
  // The status sits outside the busy region: the region's <div> is closed before it.
  const regionAt = demo.lastIndexOf('<div', demo.indexOf('data-cv-pageload-region'));
  const statusAt = demo.indexOf(statusTags[0]);
  assert.ok(regionAt >= 0 && statusAt > regionAt);
  const between = demo.slice(regionAt, statusAt);
  assert.equal(count(between, '<div'), count(between, '</div>'));
  // The triggers sit outside the region, before it.
  assert.ok(demo.indexOf(regionTriggers[0]) < regionAt);
  assert.ok(demo.indexOf(windowTriggers[0]) < regionAt);
  // The content the load blocks is one empty box, inside the region.
  const contentTags = tags('data-cv-pageload-content');
  assert.equal(contentTags.length, 1);
  assert.ok(contentTags[0].startsWith('<div class="cv-pageload-box"'), contentTags[0]);
  const contentAt = demo.indexOf(contentTags[0]);
  assert.ok(contentAt > regionAt && contentAt < statusAt);
  assert.ok(!demo.includes('<!--'));
});

test('test_page_loading_shows_an_empty_bordered_box_not_a_table', () => {
  const { css, demo, states } = pageLoadingFamily();
  for (const html of [demo, states]) assert.ok(!html.includes('<table'), 'no table in page-loading');
  assert.ok(demo.includes('<div class="cv-pageload-box" data-cv-pageload-content></div>'));
  assert.equal(count(states, '<div class="cv-pageload-box"></div>'), 2);
  const box = ruleDecls(css, '.cv-pageload-box');
  for (const d of ['box-sizing: border-box', 'height: 157px', 'background: var(--c-surface)',
    'border: 1px solid rgba(0,0,0,0.08)', 'border-radius: 6px']) assert.ok(box.includes(d), d);
  // The veil's corners follow the box; an empty box has no width of its own,
  // so the region stretches across a state cell (align-items: flex-start).
  const region = ruleDecls(css, '.cv-pageload-region');
  for (const d of ['position: relative', 'align-self: stretch', 'border-radius: 6px', 'overflow: hidden']) {
    assert.ok(region.includes(d), d);
  }
});

test('test_data_table_has_full_border_and_tfoot_footer', () => {
  const cat = parseCatalogue(CATALOGUE_MD);
  const dt = cat.families.find((f) => f.slug === 'data-table');
  assert.ok(ruleDecls(cat.css, '.cv-table').includes('border: 1px solid rgba(0,0,0,0.08)'));
  // The footer is the table's own <tfoot>, so the table border encloses it.
  const tableAt = dt.demo.indexOf('<table class="cv-table"');
  const tbodyEnd = dt.demo.indexOf('</tbody>', tableAt);
  const tfootAt = dt.demo.indexOf('<tfoot>', tableAt);
  const tfootEnd = dt.demo.indexOf('</tfoot>', tfootAt);
  const tableEnd = dt.demo.indexOf('</table>', tableAt);
  assert.ok(tableAt >= 0 && tbodyEnd < tfootAt && tfootAt < tfootEnd && tfootEnd < tableEnd, 'tfoot after tbody, inside the table');
  const tfoot = dt.demo.slice(tfootAt, tfootEnd);
  assert.equal(count(tfoot, '<tr>'), 1);
  assert.equal(count(tfoot, '<td'), 1);
  // One cell spanning every column.
  const cols = (dt.demo.slice(tableAt, dt.demo.indexOf('</thead>', tableAt)).match(/<th[\s>]/g) || []).length;
  assert.ok(tfoot.includes(`<td colspan="${cols}">`), `colspan ${cols}`);
  assert.ok(tfoot.includes('<div class="cv-table-footer">'));
  for (const s of ['cv-pagination', 'cv-pagesize']) assert.ok(tfoot.includes(s), s);
  assert.ok(!dt.demo.includes('cv-table-frame') && !cat.css.includes('cv-table-frame'), 'no wrapper');
  // The divider sits on the tfoot cell; the inner flex box carries no border.
  const cell = ruleDecls(cat.css, '.cv-table tfoot td');
  assert.ok(cell.includes('border-top: 1px solid rgba(0,0,0,0.08)'));
  assert.ok(cell.includes('border-bottom: 0'));
  const footer = ruleDecls(cat.css, '.cv-table-footer');
  assert.ok(footer.includes('display: flex'));
  assert.ok(!footer.some((d) => /^(border|margin)/.test(d)), footer.join('; '));
});

test('test_page_loading_states_are_static', () => {
  const { states } = pageLoadingFamily();
  for (const s of ['>Idle<', '>Loading<', '>Spinner alone<', 'aria-busy="true"']) assert.ok(states.includes(s), s);
  assert.equal(count(states, 'class="cv-pageload"'), 1);
  for (const s of ['data-cv-pageload', ' hidden', 'id=', 'role="status"']) assert.ok(!states.includes(s), s);
});

test('test_page_loading_script_contract', () => {
  const { script } = pageLoadingFamily();
  assert.ok(script, 'page-loading script missing');
  for (const s of ['SHOW_DELAY = 300', 'LOAD_TIME = 2400', '[data-cv-pageload-trigger]', '.inert = true',
    '.inert = false', "'aria-busy', 'true'", "'aria-busy', 'false'", "'Loading page…'", 'clearTimeout(showT)',
    'if (busy) return;']) {
    assert.ok(script.includes(s), s);
  }
  assert.ok(script.trim().startsWith('(() => {'));
});

test('test_page_loading_window_load_blocks_keyboard', () => {
  // Full window: the veil blocks the pointer; inert must block the keyboard too,
  // or Tab reaches tooltip triggers whose top-layer bubbles paint above the veil.
  const { script } = pageLoadingFamily();
  for (const s of ["mode === 'window'", 'el !== document.body', '!sib.contains(status)', 'blocked.push(sib)',
    'for (const sib of blocked) sib.inert = false;', 'returnFocus.focus()']) {
    assert.ok(script.includes(s), s);
  }
  // Focus is captured before anything goes inert (inert blurs the trigger).
  assert.ok(script.indexOf('const returnFocus = document.activeElement') < script.indexOf('blocked.push(sib)'));
});

test('test_page_loading_window_load_closes_open_bubbles', () => {
  // Inert does not close a bubble already open in the top layer (a hovered
  // trigger gets no pointerleave), so the window load closes it at the start
  // and again as the veil shows, guarded for browsers without the popover API.
  const { script } = pageLoadingFamily();
  for (const s of ['if (!HTMLElement.prototype.hidePopover) return;', "document.querySelectorAll(':popover-open')",
    'p.hidePopover()', "if (mode === 'window') closeBubbles();"]) {
    assert.ok(script.includes(s), s);
  }
  assert.equal(count(script, 'closeBubbles()'), 2);
});

function breadcrumbFamily() {
  const cat = parseCatalogue(CATALOGUE_MD);
  const bc = cat.families.find((f) => f.slug === 'breadcrumb');
  assert.ok(bc, 'breadcrumb family missing');
  return { css: cat.css, demo: bc.demo, states: bc.states };
}

const anchorTags = (html) => html.match(/<a\s[^>]*>/g) || [];

test('test_breadcrumb_trails_are_ordered_lists_with_last_crumb_current', () => {
  const { demo } = breadcrumbFamily();
  const trails = demo.split('<nav class="cv-breadcrumb"').slice(1);
  assert.equal(trails.length, 3);
  for (const trail of trails) {
    assert.ok(trail.includes('<ol>'), 'trail without <ol>');
    const tags = anchorTags(trail);
    for (const tag of tags) {
      assert.ok(tag.includes('class="cv-crumb"'), tag);
      assert.ok(tag.includes('href="#cv-breadcrumb-demo"'), tag);
    }
    const current = tags.filter((t) => t.includes('aria-current="page"'));
    assert.equal(current.length, 1);
    assert.equal(tags[tags.length - 1], current[0]);
  }
});

test('test_breadcrumb_links_target_the_demo_row', () => {
  const { demo, states } = breadcrumbFamily();
  assert.equal(demo.split('id="cv-breadcrumb-demo"').length - 1, 1);
  assert.ok(/^<div[^>]*id="cv-breadcrumb-demo"/.test(demo.trim()), 'id not on the first <div');
  assert.ok(!states.includes('id='), 'states must not carry ids');
  for (const tag of [...anchorTags(demo), ...anchorTags(states)]) {
    assert.ok(tag.includes('href="#cv-breadcrumb-demo"'), tag);
    assert.ok(!tag.includes('href="#"'), tag);
  }
});

test('test_breadcrumb_trail_labels_are_unique', () => {
  const { demo } = breadcrumbFamily();
  const labels = [...demo.matchAll(/<nav\b[^>]*\saria-label="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(labels.length, 3);
  assert.equal(new Set(labels).size, 3);
});

test('test_breadcrumb_separator_is_css_only', () => {
  const { css, demo, states } = breadcrumbFamily();
  const sep = ruleDecls(css, '.cv-breadcrumb li + li::before');
  const plain = sep.indexOf('content: ">"');
  assert.ok(plain >= 0, 'plain content declaration missing');
  assert.ok(sep.indexOf('content: ">" / ""') > plain, 'alt-text content declaration missing');
  for (const html of [demo, states]) {
    assert.ok(!html.includes('&gt;') && !html.includes('›'));
    assert.ok(!html.replace(/<[^>]*>/g, '').includes('>'), 'literal text separator');
  }
});

test('test_breadcrumb_long_label_truncates_with_title', () => {
  const { css, demo, states } = breadcrumbFamily();
  // An inline <a> ignores max-width and overflow, so inline-block is load-bearing.
  const decls = ruleDecls(css, '.cv-crumb');
  for (const decl of ['display: inline-block', 'max-width: 220px', 'overflow: hidden', 'white-space: nowrap',
    'text-overflow: ellipsis', 'padding-block: 2px']) {
    assert.ok(decls.includes(decl), decl);
  }
  for (const html of [demo, states]) {
    const titled = [...html.matchAll(/<a\s[^>]*\stitle="([^"]*)"[^>]*>([\s\S]*?)<\/a>/g)];
    assert.equal(titled.length, 1);
    for (const [, title, inner] of titled) assert.equal(inner, title);
  }
});

test('test_breadcrumb_states_cover_five_states', () => {
  const { states } = breadcrumbFamily();
  for (const label of ['>Link<', '>Hover<', '>Focus<', '>Current page<', '>Truncated label<']) {
    assert.ok(states.includes(label), label);
  }
  for (const frag of ['cv-crumb cv-force-hover', 'cv-crumb cv-force-focus', 'aria-current="page"']) {
    assert.ok(states.includes(frag), frag);
  }
  assert.ok(!states.includes('<nav'));
});

test('test_breadcrumb_current_crumb_keeps_text_colour_on_hover', () => {
  const { css } = breadcrumbFamily();
  const decls = ruleDecls(css, '.cv-crumb[aria-current="page"]',
    '.cv-crumb[aria-current="page"]:hover', '.cv-crumb[aria-current="page"].cv-force-hover');
  assert.ok(decls.includes('color: var(--c-text)'), 'current crumb must keep --c-text on hover');
  assert.ok(decls.includes('font-weight: 600'), 'current crumb weight');
  // It still underlines on hover: the generic hover rule's underline is not overridden.
  assert.ok(!decls.some((d) => d.startsWith('text-decoration')), 'current crumb must not override the hover underline');
  assert.ok(ruleDecls(css, '.cv-crumb:hover', '.cv-crumb.cv-force-hover').includes('text-decoration: underline'));
});

test('test_breadcrumb_focus_ring_is_catalogue_standard', () => {
  const { css } = breadcrumbFamily();
  const decls = ruleDecls(css, '.cv-crumb:focus-visible', '.cv-crumb.cv-force-focus');
  assert.ok(decls.includes('outline: 2px solid var(--c-primary)'), 'outline');
  assert.ok(decls.includes('outline-offset: 2px'), 'outline-offset');
});

function listFamily() {
  const cat = parseCatalogue(CATALOGUE_MD);
  const list = cat.families.find((f) => f.slug === 'list');
  assert.ok(list, 'list family missing');
  return { css: cat.css, demo: list.demo, states: list.states };
}

const listItemTags = (html) => html.match(/<a\s[^>]*class="cv-list-item[^"]*"[^>]*>/g) || [];

const LIST_CELLS = ['Default', 'Hover', 'Pressed', 'Focus', 'Selected', 'Disabled', 'Truncated label'];

test('test_list_css_contract', () => {
  const { css } = listFamily();
  for (const [live, force] of [[':hover', '.cv-force-hover'], [':active', '.cv-force-active'],
    [':focus-visible', '.cv-force-focus']]) {
    ruleDecls(css, '.cv-list-item' + live, '.cv-list-item' + force);
  }
  const focus = ruleDecls(css, '.cv-list-item:focus-visible', '.cv-list-item.cv-force-focus');
  assert.ok(focus.includes('outline: 2px solid var(--c-primary)'), 'outline');
  assert.ok(focus.includes('outline-offset: -2px'), 'inset outline-offset');
  const selected = ruleDecls(css, '.cv-list-item[aria-current="true"]', '.cv-list-item.cv-force-selected');
  for (const decl of ['background: color-mix(in srgb, var(--c-primary) 10%, transparent)',
    'box-shadow: inset 3px 0 0 var(--c-primary)', 'font-weight: 600']) {
    assert.ok(selected.includes(decl), decl);
  }
  // Same specificity: the selected rule must follow the hover rule so a hovered selected row keeps its tint.
  assert.ok(css.indexOf('.cv-list-item[aria-current="true"],') > css.indexOf('.cv-list-item.cv-force-hover {'),
    'selected rule must follow the hover rule');
  const meta = cssRules(css).filter((r) => r.selectors.join() === '.cv-list-meta');
  assert.equal(meta.length, 1, 'standalone .cv-list-meta rule');
  assert.ok(meta[0].decls.includes('font-weight: 400'), 'status line stays regular weight');
  assert.ok(meta[0].decls.includes('color: var(--c-text-muted)'), 'status line muted');
  // On a tinted row a muted colour at the 4.5:1 floor drops below it, so the status line switches to --c-text.
  assert.ok(ruleDecls(css, '.cv-list-item:hover .cv-list-meta', '.cv-list-item.cv-force-hover .cv-list-meta',
    '.cv-list-item:active .cv-list-meta', '.cv-list-item.cv-force-active .cv-list-meta',
    '.cv-list-item[aria-current="true"] .cv-list-meta', '.cv-list-item.cv-force-selected .cv-list-meta')
    .includes('color: var(--c-text)'), 'status line uses --c-text on tinted rows');
  assert.ok(ruleDecls(css, '.cv-list-text').includes('min-width: 0'), 'text block may shrink');
  assert.ok(ruleDecls(css, '.cv-list-icon').includes('flex: 0 0 auto'), 'chevron never shrinks');
  const lines = ruleDecls(css, '.cv-list-label', '.cv-list-meta');
  assert.ok(lines.includes('text-overflow: ellipsis'), 'ellipsis');
  assert.ok(lines.includes('white-space: nowrap'), 'nowrap');
  assert.ok(ruleDecls(css, '.cv-list-item[aria-disabled="true"]').includes('pointer-events: none'), 'disabled inert');
  const list = ruleDecls(css, '.cv-list');
  assert.ok(list.includes('overflow: hidden'), 'list clips rows');
  assert.ok(list.includes('border: 1px solid rgba(0,0,0,0.12)'), 'list border constant');
});

test('test_list_demo_markup', () => {
  const { demo } = listFamily();
  assert.ok(/^<div[^>]*id="cv-list-demo"/.test(demo.trim()), 'id not on the first <div');
  assert.equal(count(demo, 'id="cv-list-demo"'), 1);
  assert.equal(count(demo, '<ul class="cv-list" aria-label="Customers">'), 1);
  assert.equal(count(demo, '<li>'), 5);
  const tags = listItemTags(demo);
  assert.equal(tags.length, 5);
  const current = tags.filter((t) => t.includes('aria-current="true"'));
  assert.equal(current.length, 1);
  assert.equal(current[0], tags[1]);
  const disabled = tags.filter((t) => t.includes('aria-disabled="true"'));
  assert.equal(disabled.length, 1);
  assert.equal(disabled[0], tags[4]);
  assert.ok(disabled[0].includes('role="link"'), 'disabled row keeps the link role');
  assert.ok(!disabled[0].includes('href'), 'disabled row has no href');
  for (const tag of tags.slice(0, 4)) assert.ok(tag.includes('href="#cv-list-demo"'), tag);
  for (const sub of ['class="cv-list-label"', 'class="cv-list-meta"', '<svg class="cv-list-icon"', 'aria-hidden="true"']) {
    assert.equal(count(demo, sub), 5, sub);
  }
  const labels = [...demo.matchAll(/<span class="cv-list-label">([^<]*)<\/span>/g)].map((m) => m[1]);
  assert.deepEqual(labels, ['Acme Corp.', 'Globex Industries', 'Initech',
    'Northwind Traders International Holdings and Logistics Group', 'Umbrella Ltd.']);
  const statuses = [...demo.matchAll(/<span class="cv-list-meta">([^<]*)<\/span>/g)].map((m) => m[1]);
  assert.deepEqual(statuses, ['Active', 'Onboarding', 'On hold', 'Overdue', 'Archived']);
  assert.ok(tags[3].includes('title="Northwind Traders International Holdings and Logistics Group"'), 'Northwind title');
});

test('test_list_state_cells', () => {
  const { states } = listFamily();
  const pieces = states.split('<div class="cv-state-cell">').slice(1);
  assert.equal(pieces.length, LIST_CELLS.length);
  const tagOf = {};
  pieces.forEach((piece, i) => {
    const cell = LIST_CELLS[i];
    assert.ok(piece.includes(`<span class="cv-state-label">${cell}</span>`), cell);
    const tags = listItemTags(piece);
    assert.equal(tags.length, 1, `${cell} tag count`);
    for (const sub of ['class="cv-list-label"', 'class="cv-list-meta"', '<svg class="cv-list-icon"']) {
      assert.equal(count(piece, sub), 1, `${cell} ${sub}`);
    }
    assert.ok(!piece.includes('id='), `${cell} carries an id`);
    assert.ok(!piece.includes('aria-current'), `${cell} carries aria-current`);
    tagOf[cell] = tags[0];
  });
  for (const [cell, cls] of [['Hover', 'cv-force-hover'], ['Pressed', 'cv-force-active'],
    ['Focus', 'cv-force-focus'], ['Selected', 'cv-force-selected']]) {
    assert.ok(tagOf[cell].includes(cls), `${cell} lacks ${cls}`);
  }
  assert.ok(tagOf.Default.includes('class="cv-list-item"'), 'Default class is exactly cv-list-item');
  assert.ok(tagOf.Disabled.includes('role="link"') && tagOf.Disabled.includes('aria-disabled="true"'), 'Disabled attrs');
  assert.ok(!tagOf.Disabled.includes('href'), 'Disabled has no href');
  assert.ok(pieces[6].includes('style="max-width: 200px"'), 'truncated cell narrows its list');
  assert.ok(tagOf['Truncated label'].includes('title="Northwind Traders International Holdings"'), 'truncated title');
});

// ---------- tabs ----------

function tabsFamily() {
  const cat = parseCatalogue(CATALOGUE_MD);
  const tabs = cat.families.find((f) => f.slug === 'tabs');
  assert.ok(tabs, 'tabs family missing');
  return { css: cat.css, demo: tabs.demo, states: tabs.states, script: tabs.script };
}

const TAB_LABEL = '.cv-tabs .cv-tab-label';
const TAB_SELECTED = `${TAB_LABEL}:has(input:checked)`;
const TAB_CELLS = ['Inactive tab', 'Hover', 'Focus', 'Active tab'];

test('test_tabs_css_contract', () => {
  const { css, script } = tabsFamily();
  assert.equal(script, null, 'tabs stay pure CSS: no family script');
  // Every tabs rule is scoped under .cv-tabs, and none is keyed on an id, an
  // attribute or a numbered class: any number of tabs, any number of tab sets.
  const selectors = cssRules(css).flatMap((r) => r.selectors).filter((s) => s.startsWith('.cv-tabs'));
  assert.equal(selectors.length, 11, selectors.join(' | '));
  for (const s of selectors) assert.ok(!/[#[\d]/.test(s), `selector keyed on an id, attribute or number: ${s}`);
  for (const gone of ['cv-tab-strip', 'cv-tab-panels', 'cv-tab-panel-']) assert.ok(!css.includes(gone), gone);

  const tabs = ruleDecls(css, '.cv-tabs');
  for (const d of ['display: flex', 'flex-wrap: wrap', 'isolation: isolate', 'width: 100%', 'max-width: 520px']) {
    assert.ok(tabs.includes(d), d);
  }
  // The rule is its own flex line between the labels and the panels.
  assert.deepEqual(ruleDecls(css, '.cv-tabs::before'),
    ['content: ""', 'order: 1', 'flex: 0 0 100%', 'border-bottom: 1px solid rgba(0,0,0,0.12)']);
  assert.deepEqual(ruleDecls(css, `${TAB_LABEL} input`), ['position: absolute', 'opacity: 0', 'pointer-events: none']);

  const label = ruleDecls(css, TAB_LABEL);
  // position relative: the label contains its hidden radio, so a scrolling pane
  // scrolls a keyboard-focused tab into view.
  for (const d of ['position: relative', 'z-index: 1', 'padding: 8px 14px', 'font-size: 13px', 'font-weight: 500',
    'color: var(--c-text-muted)', 'cursor: pointer', 'border-bottom: 2px solid transparent', 'margin-bottom: -1px']) {
    assert.ok(label.includes(d), d);
  }
  assert.deepEqual(ruleDecls(css, `${TAB_LABEL}:hover`, `${TAB_LABEL}.cv-force-hover`), ['color: var(--c-text)']);
  // The ring is inset: tabs abut, so an outset ring would be cut by the neighbour.
  assert.deepEqual(ruleDecls(css, `${TAB_LABEL}:has(input:focus-visible)`, `${TAB_LABEL}.cv-force-focus`),
    ['outline: 2px solid var(--c-primary)', 'outline-offset: -2px']);
  assert.deepEqual(ruleDecls(css, TAB_SELECTED),
    ['color: var(--c-primary)', 'border-bottom-color: var(--c-primary)', 'font-weight: 600']);
  // The selected rule follows the hover rule, so a hovered selected tab keeps the primary colour.
  assert.ok(css.indexOf(`${TAB_SELECTED} {`) > css.indexOf(`${TAB_LABEL}.cv-force-hover {`), 'selected rule must follow the hover rule');

  const panel = ruleDecls(css, '.cv-tabs .cv-tab-panel');
  // flex-shrink 1: the panel fills the line under border-box and content-box sizing alike.
  // min-width 0: wide content (a scrolling table) never stretches the panel past .cv-tabs.
  for (const d of ['z-index: 1', 'order: 2', 'flex: 0 1 100%', 'min-width: 0', 'display: none', 'padding: 16px',
    'background: var(--c-surface)', 'border-radius: 0 0 6px 6px']) {
    assert.ok(panel.includes(d), d);
  }
  assert.deepEqual(ruleDecls(css, `${TAB_SELECTED} + .cv-tab-panel`), ['display: block']);
});

test('test_tabs_demo_markup', () => {
  const { demo } = tabsFamily();
  assert.equal((demo.match(/<div class="cv-tabs"[^>]*>/g) || []).length, 1, 'one tab set');
  for (const gone of [' id=', ' for=', 'cv-tab-strip', 'cv-tab-panels', 'cv-tab-panel-']) assert.ok(!demo.includes(gone), gone);
  // Each radio sits inside its label, and each panel directly follows its label.
  const pairs = [...demo.matchAll(/<label class="cv-tab-label"><input type="radio" name="([^"]+)"( checked)?>([^<]+)<\/label>\s*<div class="cv-tab-panel">[^<]+<\/div>/g)];
  assert.deepEqual(pairs.map((m) => m[3]), ['Overview', 'Activity', 'Settings']);
  assert.deepEqual(pairs.map((m) => m[1]), ['cv-tabs-demo', 'cv-tabs-demo', 'cv-tabs-demo'], 'one name per tab set');
  assert.deepEqual(pairs.map((m) => Boolean(m[2])), [true, false, false], 'the first tab is the selected one');
  assert.equal(count(demo, '<label'), 3);
  assert.equal(count(demo, '<input'), 3);
  assert.equal(count(demo, 'class="cv-tab-panel"'), 3);
});

test('test_tabs_state_cells', () => {
  const { states } = tabsFamily();
  const pieces = states.split('<div class="cv-state-cell">').slice(1);
  assert.equal(pieces.length, TAB_CELLS.length);
  const labelOf = {};
  pieces.forEach((piece, i) => {
    const cell = TAB_CELLS[i];
    assert.ok(piece.includes(`<span class="cv-state-label">${cell}</span>`), cell);
    // A real label inside its own .cv-tabs: every tabs rule is scoped under .cv-tabs.
    const m = piece.match(/<div class="cv-tabs">(<label class="cv-tab-label[^"]*"><input type="radio"[^>]*>Overview<\/label>)<\/div>/);
    assert.ok(m, `${cell} is not one label inside .cv-tabs`);
    for (const gone of [' id=', ' name=', ' style=', 'cv-tab-panel']) assert.ok(!piece.includes(gone), `${cell} carries${gone}`);
    assert.ok(m[1].includes(' disabled>'), `${cell} radio must be disabled, so the cell is inert`);
    labelOf[cell] = m[1];
  });
  assert.ok(labelOf['Inactive tab'].startsWith('<label class="cv-tab-label"><input type="radio" disabled>'), 'Inactive is the bare label');
  assert.ok(labelOf.Hover.startsWith('<label class="cv-tab-label cv-force-hover">'), 'Hover lacks cv-force-hover');
  assert.ok(labelOf.Focus.startsWith('<label class="cv-tab-label cv-force-focus">'), 'Focus lacks cv-force-focus');
  // :checked uses the genuine attribute (State-forcing convention): no forced class, no inline style.
  assert.ok(labelOf['Active tab'].startsWith('<label class="cv-tab-label"><input type="radio" checked disabled>'), 'Active uses a checked radio');
  assert.equal(count(states, ' checked'), 1, 'only the Active cell is checked');
});

test('test_title_of_slug', () => {
  assert.equal(titleOf('form-inputs'), 'Form Inputs');
  assert.equal(titleOf('data-table'), 'Data Table');
  assert.equal(titleOf('tabs'), 'Tabs');
});

test('test_render_order_skips_commented_lines', () => {
  const md = syntheticCatalogue(
    ['1. alpha', '<!-- 2. beta -->', '# 3. gamma'],
    { alpha: ['<p>a1</p>', '<p>a2</p>'], beta: ['<p>b1</p>', '<p>b2</p>'], gamma: ['<p>g1</p>', '<p>g2</p>'] },
  );
  const cat = parseCatalogue(md);
  assert.deepEqual(cat.families.map((f) => f.slug), ['alpha']);
  assert.equal(cat.families[0].demo, '<p>a1</p>\n');
  assert.equal(cat.families[0].states, '<p>a2</p>\n');
});

test('test_family_without_two_html_blocks_throws', () => {
  const md = syntheticCatalogue(['1. alpha'], { alpha: ['<p>only one</p>'] });
  assert.throws(() => parseCatalogue(md), (e) => e instanceof InputError && /alpha/.test(e.message));
});

test('test_render_order_slug_without_section_throws', () => {
  const md = syntheticCatalogue(['1. alpha', '2. missing'], { alpha: ['<p>a1</p>', '<p>a2</p>'] });
  assert.throws(() => parseCatalogue(md), (e) => e instanceof InputError && /missing/.test(e.message));
});

test('test_render_order_malformed_numbered_line_throws', () => {
  const md = syntheticCatalogue(['1. alpha', '2. Beta Family'], { alpha: ['<p>a1</p>', '<p>a2</p>'] });
  assert.throws(() => parseCatalogue(md), (e) => e instanceof InputError && /Beta Family/.test(e.message));
});

test('test_component_css_block_outside_its_section_throws', () => {
  const md = syntheticCatalogue(['1. alpha'], { alpha: ['<p>a1</p>', '<p>a2</p>'] })
    .replace(`${FENCE}css\n.cv-a { color: rgba(0,0,0,0.1); }\n${FENCE}\n`, () => 'CSS block removed.\n')
    .concat(`\n## Notes\n\n${FENCE}css\n.stray { color: red; }\n${FENCE}\n`);
  assert.throws(() => parseCatalogue(md), (e) => e instanceof InputError && /no css block/.test(e.message));
});

test('test_buffers_mode_free', () => {
  const b = buildBuffers(parseCatalogue(CATALOGUE_MD));
  assert.ok(b.css.includes('rgba(var(--cv-ink),0.08)'));
  assert.ok(!b.css.includes('rgba(0,0,0,'));
  assert.ok(!b.specimens.includes('rgba(0,0,0,'));
});

test('test_non_canonical_black_rgba_throws', () => {
  const md = syntheticCatalogue(['1. alpha'], { alpha: ['<p style="border-color: rgba(0, 0, 0, 0.2)">a1</p>', '<p>a2</p>'] });
  assert.throws(() => buildBuffers(parseCatalogue(md)),
    (e) => e instanceof InputError && e.message.includes('"rgba(0, 0, 0,"'));
});

test('test_shadow_refs_become_vars', () => {
  const t = tokensWith({ 'effects.transition_base': '200ms' });
  assert.equal(substituteTokens('{{effects.shadow_sm.value}}', t), 'var(--e-shadow-sm)');
  assert.equal(substituteTokens('{{effects.shadow_md.value}}', t), 'var(--e-shadow-md)');
  assert.equal(substituteTokens('{{effects.shadow_lg.value}}', t), 'var(--e-shadow-lg)');
  assert.equal(substituteTokens('{{effects.transition_base.value}}', t), '200ms');
});

test('test_substitute_unknown_token_throws', () => {
  assert.throws(() => substituteTokens('{{effects.nope.value}}', tokensWith()),
    (e) => e instanceof InputError && /unknown token reference/.test(e.message));
});

test('test_substitute_leaves_dollar_sequences_literal', () => {
  const tokens = tokensWith({ 'typography.body_family': "'A$&B', sans-serif" });
  const out = substituteTokens('font-family: {{typography.body_family.value}};', tokens);
  assert.ok(out.includes("'A$&B'"));
});

test('test_wrapper_shape', () => {
  const cat = parseCatalogue(CATALOGUE_MD);
  const b = buildBuffers(cat);
  assert.ok(b.specimens.startsWith('<div class="cv-family" id="cv-family-buttons"><h3>Buttons</h3><p class="cv-note">Live demo</p>'));
  assert.equal(count(b.specimens, '<p class="back-to-top"><a href="#top">Back to top ↑</a></p></div>'), cat.families.length);
});

test('test_build_menu_lists_enabled_families_in_order', () => {
  const fams = parseCatalogue(CATALOGUE_MD).families;
  const menu = blocks.buildMenu(fams);
  assert.ok(menu.startsWith('<a class="brand-menu-all" href="#components">All components</a><hr><ul>'));
  assert.ok(menu.endsWith('</ul>'));
  assert.deepEqual([...menu.matchAll(/<li><a href="#cv-family-([a-z0-9-]+)">([^<]+)<\/a><\/li>/g)].map((m) => [m[1], m[2]]),
    fams.map((f) => [f.slug, titleOf(f.slug)]));
});

// ---------- family scripts (optional js fence) ----------

const TWO_HTML = ['<p>x1</p>', '<p>x2</p>'];

// The catalogue's "## Family scripts" list is the one canonical record of
// which families carry a script; it must name exactly the sections with a js fence.
test('test_family_scripts_list_matches_js_fences', () => {
  const start = CATALOGUE_MD.indexOf('\n## Family scripts\n');
  assert.notEqual(start, -1, 'no "## Family scripts" section');
  const section = CATALOGUE_MD.slice(start, CATALOGUE_MD.indexOf('\n---', start));
  const listed = [...section.matchAll(/^- `([a-z0-9-]+)`/gm)].map((m) => m[1]);
  const withJs = CATALOGUE_MD.split('\n## ').slice(1)
    .filter((s) => s.split('\n---')[0].includes(`\n${FENCE}js\n`))
    .map((s) => s.slice(0, s.indexOf('\n')));
  assert.ok(listed.length > 0, 'Family scripts list is empty');
  assert.deepEqual([...listed].sort(), [...withJs].sort());
});

test('test_family_script_parsed_when_js_fence_present', () => {
  const md = syntheticCatalogue(['1. alpha', '2. beta'], { alpha: { html: TWO_HTML, js: ['run();'] }, beta: TWO_HTML });
  const [alpha, beta] = parseCatalogue(md).families;
  assert.equal(alpha.script, 'run();\n');
  assert.equal(beta.script, null);
});

test('test_family_with_two_js_fences_throws', () => {
  const md = syntheticCatalogue(['1. alpha'], { alpha: { html: TWO_HTML, js: ['a();', 'b();'] } });
  assert.throws(() => parseCatalogue(md), (e) => e instanceof InputError && /alpha/.test(e.message));
});

test('test_script_tag_in_html_fence_throws', () => {
  const md = syntheticCatalogue(['1. alpha'], { alpha: ['<p>a</p><script>x()</script>', '<p>a2</p>'] });
  assert.throws(() => parseCatalogue(md),
    (e) => e instanceof InputError && /alpha/.test(e.message) && /js fence/.test(e.message));
});

test('test_family_script_rejects_unsafe_forms', () => {
  for (const js of ['f("{{x}}")', 'c = "rgba(0,0,0,0.1)"', 's = "</SCRIPT>"', 'fetch("/x")', 'import("./m.js")',
    'new XMLHttpRequest()', 'document.createElement("script")']) {
    const md = syntheticCatalogue(['1. alpha'], { alpha: { html: TWO_HTML, js: [js] } });
    assert.throws(() => parseCatalogue(md), (e) => e instanceof InputError && /alpha/.test(e.message), js);
  }
});

// Insert raw text just before alpha's closing separator in a one-family catalogue.
function alphaWithTail(tail) {
  const base = syntheticCatalogue(['1. alpha'], { alpha: TWO_HTML });
  const end = base.lastIndexOf('\n---\n'); // alpha's closing separator
  return `${base.slice(0, end)}${tail}${base.slice(end)}`;
}

test('test_unrecognised_fence_opener_in_family_throws', () => {
  // A mislabelled, unlabelled, tilde, indented or CRLF script fence must fail,
  // not silently ship a family with no script.
  for (const opener of [`${FENCE}javascript`, `${FENCE}JS`, `${FENCE}js `, FENCE, '~~~js', `  ${FENCE}js`, `${FENCE}js\r`]) {
    const md = alphaWithTail(`### Script\n\n${opener}\nrun();\n${FENCE}\n`);
    assert.throws(() => parseCatalogue(md),
      (e) => e instanceof InputError && /alpha/.test(e.message) && /fence line/.test(e.message), JSON.stringify(opener));
  }
});

test('test_backticks_inside_a_script_line_stay_content', () => {
  // Only an exact ``` line closes a fence; inline backticks must not truncate the script.
  const js = `const s = "${FENCE}"; run();`;
  const md = syntheticCatalogue(['1. alpha'], { alpha: { html: TWO_HTML, js: [js] } });
  assert.equal(parseCatalogue(md).families[0].script, `${js}\n`);
});

test('test_unclosed_js_fence_throws', () => {
  // A script line starting with --- ends the family section, leaving the fence unclosed.
  const md = syntheticCatalogue(['1. alpha'], { alpha: { html: TWO_HTML, js: ['a();\n--- b();'] } });
  assert.throws(() => parseCatalogue(md),
    (e) => e instanceof InputError && /alpha/.test(e.message) && /unclosed js fence/.test(e.message) && /---/.test(e.message));
});

test('test_js_fence_before_states_matrix_throws', () => {
  const md = syntheticCatalogue(['1. alpha'], { alpha: TWO_HTML })
    .replace('### Block\n\n', () => `### Script\n\n${FENCE}js\nrun();\n${FENCE}\n\n### Block\n\n`);
  assert.throws(() => parseCatalogue(md),
    (e) => e instanceof InputError && /alpha/.test(e.message) && /before its states matrix/.test(e.message));
});

test('test_family_script_rejects_comment_open_and_script_open', () => {
  // `<!--` then `<script` inside a <script> puts the HTML parser in double-escaped
  // mode, so the emitted </script> no longer closes it and the rest of the page is lost.
  for (const [js, form] of [['// avoid <!-- here', '<!--'], ['s = "<script"', '<script']]) {
    const md = syntheticCatalogue(['1. alpha'], { alpha: { html: TWO_HTML, js: [js] } });
    assert.throws(() => parseCatalogue(md),
      (e) => e instanceof InputError && /alpha/.test(e.message) && e.message.endsWith(`refused form ${form}`), js);
  }
});

test('test_scripts_follow_all_specimens_in_render_order', () => {
  const md = syntheticCatalogue(['1. alpha', '2. beta', '3. gamma'], {
    alpha: { html: TWO_HTML, js: ['a();'] }, beta: TWO_HTML, gamma: { html: TWO_HTML, js: ['g();'] },
  });
  const b = buildBuffers(parseCatalogue(md));
  assert.equal(b.scripts,
    '<script>/* cv-family script: alpha */\na();\n</script><script>/* cv-family script: gamma */\ng();\n</script>');
  assert.ok(!b.specimens.includes('<script'));
});

test('test_commented_family_drops_its_script', () => {
  const md = syntheticCatalogue(['1. alpha', '<!-- 2. gamma -->'], {
    alpha: { html: TWO_HTML, js: ['a();'] }, gamma: { html: TWO_HTML, js: ['g();'] },
  });
  const b = buildBuffers(parseCatalogue(md));
  assert.ok(b.scripts.includes('alpha'));
  assert.ok(!b.scripts.includes('gamma'));
});

// ---------- Task 2: inject + post-inject checks + CLI ----------

const os = require('node:os');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');

const { injectBlocks, checkInjected } = blocks;
const TOOL = path.join(__dirname, 'design-system-blocks.cjs');
const TEMPLATE_HTML = fs.readFileSync(path.join(REPO, 'framework/assets/template-design-system.html'), 'utf8');
const STANDARDS_HTML = fs.readFileSync(path.join(REPO, 'framework/assets/design-system-standards.html'), 'utf8');
const INJECTED = ['COMPONENT_STYLES', 'COMPONENT_SPECIMENS', 'STANDARDS_BLOCK'];
const PALETTE_NAMES = [
  '--c-primary', '--c-secondary', '--c-accent', '--c-background', '--c-surface', '--c-text', '--c-text-muted',
  '--c-brand', '--c-success', '--c-warning', '--c-error', '--c-info',
  '--on-primary', '--on-secondary', '--on-accent', '--on-brand', '--on-success', '--on-warning', '--on-error', '--on-info',
];
const FIXTURE_BODY_FAMILY = "'FixtureBody', sans-serif";

// The per-mode vars the render tool declares beside the palette: the shadow
// tokens the component CSS reads as var(--e-shadow-*) and the --cv-ink neutral.
const MODE_VAR_DECLS = {
  '--e-shadow-sm': '0 1px 2px rgba(0,0,0,0.08)', '--e-shadow-md': '0 4px 8px rgba(0,0,0,0.1)',
  '--e-shadow-lg': '0 12px 24px rgba(0,0,0,0.12)', '--cv-ink': '0,0,0',
};

function paletteBlock(selector, omit) {
  const decls = [...PALETTE_NAMES.map((n) => [n, '#123456']), ...Object.entries(MODE_VAR_DECLS)]
    .filter(([n]) => n !== omit).map(([n, v]) => `${n}: ${v};`).join(' ');
  return `    ${selector} { ${decls} }`;
}

function tokensScript(mode, json) {
  return `<script type="application/json" id="design-tokens-${mode}">\n${json}\n</script>`;
}

// The file step-06 writes before injection: every placeholder rendered except
// the three this tool fills. `keep` leaves further placeholders unrendered.
// The template already carries the brand-font-faces marker once, after the
// standards placeholder, so it is kept as is.
function preInjectFixture(mode, { palettes = 1, omitVar = null, keep = [] } = {}) {
  const tokens = tokensWith({
    'typography.body_family': FIXTURE_BODY_FAMILY,
    'effects.shadow_sm': mode === 'dark' ? '0 1px 2px rgba(0,0,0,0.45)' : '0 1px 2px rgba(0,0,0,0.08)',
  });
  const json = JSON.stringify({ meta: { mode }, ...tokens }, null, 2);
  const palette = palettes === 2
    ? `${paletteBlock(':root:has(#palette-neutral:checked)', omitVar)}\n${paletteBlock(':root:has(#palette-site-colour:checked)', omitVar)}`
    : paletteBlock(':root', omitVar);
  const body = TEMPLATE_HTML.slice(TEMPLATE_HTML.indexOf('<!doctype html>'));
  return body.replace(/\{\{([A-Z_]+)\}\}/g, (all, name) => {
    if (INJECTED.includes(name) || keep.includes(name)) return all;
    if (name === 'TOKENS_JSON_BLOCKS') return tokensScript(mode, json);
    if (name === 'THEME_VARS') return palette;
    if (name === 'MODE_SWITCH') return '';
    return 'x';
  });
}

const OPTS = { catalogueMd: CATALOGUE_MD, standardsHtml: STANDARDS_HTML };

function tmpCopy(html) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dsb-'));
  const file = path.join(dir, 'design-system.html');
  fs.writeFileSync(file, html);
  return file;
}

function runCli(args) {
  return spawnSync(process.execPath, [TOOL, ...args], { encoding: 'utf8' });
}

test('test_inject_light_fills_all_three_and_passes_checks', () => {
  const r = injectBlocks(preInjectFixture('light'), OPTS);
  assert.deepEqual(r.modes, ['light']);
  assert.deepEqual(checkInjected(r.html), []);
  assert.ok(r.html.includes(STANDARDS_HTML));
  for (const p of INJECTED) assert.ok(!r.html.includes(`{{${p}}}`), p);
  assert.deepEqual(r.families, parseCatalogue(CATALOGUE_MD).families.map((f) => f.slug));
  const marker = '<script>/* cv-family script: tooltip */';
  assert.equal(r.html.split(marker).length - 1, 1);
  const section = r.html.indexOf('<section id="components"');
  const at = r.html.indexOf(marker);
  assert.ok(at > r.html.lastIndexOf('<div class="cv-family"'), 'script before the last family');
  assert.ok(at > section && at < r.html.indexOf('</section>', section), 'script outside #components');
  const plMarker = '<script>/* cv-family script: page-loading */';
  assert.equal(r.html.split(plMarker).length - 1, 1);
  assert.ok(r.html.indexOf(plMarker) > r.html.lastIndexOf('<div class="cv-family"'), 'page-loading script before the last family');
  const fiMarker = '<script>/* cv-family script: form-inputs */';
  assert.equal(r.html.split(fiMarker).length - 1, 1);
  assert.ok(r.html.indexOf(fiMarker) > r.html.lastIndexOf('<div class="cv-family"'), 'form-inputs script before the last family');
  assert.ok(!r.html.includes('<!-- COMPONENT_MENU -->'));
  assert.equal(count(r.html, 'href="#cv-family-'), r.families.length);
});

test('test_inject_without_tooltip_family_passes_checks', () => {
  const md = CATALOGUE_MD.replace(/^\d+\. tooltip$/m, () => '<!-- tooltip -->');
  assert.notEqual(md, CATALOGUE_MD, 'render order line for tooltip not found');
  const r = injectBlocks(preInjectFixture('light'), { ...OPTS, catalogueMd: md });
  assert.deepEqual(checkInjected(r.html), []);
  assert.ok(!r.html.includes('cv-family script: tooltip'));
  assert.ok(!r.html.includes('#cv-family-tooltip'));
});

test('test_inject_refuses_missing_or_duplicate_menu_marker', () => {
  const marker = '<!-- COMPONENT_MENU -->';
  for (const html of [preInjectFixture('light').replace(marker, ''), preInjectFixture('light').replace(marker, marker + marker)]) {
    assert.throws(() => injectBlocks(html, OPTS), (e) => e instanceof InputError && /COMPONENT_MENU/.test(e.message));
  }
});

test('test_inject_dark_is_mode_free', () => {
  const r = injectBlocks(preInjectFixture('dark'), OPTS);
  assert.deepEqual(r.modes, ['dark']);
  const css = r.html.slice(r.html.indexOf('/* === Component visualisation'));
  assert.ok(css.includes('rgba(var(--cv-ink),0.08)'));
  assert.ok(css.includes('var(--e-shadow-sm)'));
  assert.ok(!css.includes('rgba(255,255,255,0.08)'));
  assert.deepEqual(checkInjected(r.html), []);
});

function twoModeFixture() {
  const light = preInjectFixture('light');
  const at = light.indexOf('<script type="application/json" id="design-tokens-light">');
  const dark = preInjectFixture('dark');
  const darkBlock = /<script type="application\/json" id="design-tokens-dark">[\s\S]*?<\/script>/.exec(dark)[0];
  const end = light.indexOf('</script>', at) + '</script>'.length;
  return light.slice(0, end) + '\n' + darkBlock + light.slice(end);
}

test('test_read_tokens_two_blocks', () => {
  const r = blocks.readTokens(twoModeFixture());
  assert.deepEqual(r.modes, ['light', 'dark']);
  assert.equal(r.tokens.meta.mode, 'light');
  assert.deepEqual(injectBlocks(twoModeFixture(), OPTS).modes, ['light', 'dark']);
});

test('test_read_tokens_rejects_mismatched_mode', () => {
  const html = preInjectFixture('light').replace('id="design-tokens-light"', 'id="design-tokens-dark"');
  assert.throws(() => blocks.readTokens(html), (e) => e instanceof InputError && /mode/.test(e.message));
});

test('test_read_tokens_rejects_duplicate_mode', () => {
  const html = twoModeFixture().replace('id="design-tokens-dark"', 'id="design-tokens-light"')
    .replace('"mode": "dark"', '"mode": "light"');
  assert.throws(() => blocks.readTokens(html), (e) => e instanceof InputError && /distinct|twice|duplicate/.test(e.message));
});

test('test_read_tokens_rejects_legacy_id', () => {
  const html = preInjectFixture('light').replace('id="design-tokens-light"', 'id="design-tokens"');
  assert.throws(() => blocks.readTokens(html), (e) => e instanceof InputError && /design-tokens/.test(e.message));
});

test('test_check_injected_undeclared_ink', () => {
  const r = injectBlocks(preInjectFixture('light', { omitVar: '--cv-ink' }), OPTS);
  assert.deepEqual(checkInjected(r.html), ['palette vars used but not declared: --cv-ink']);
});

test('test_check_injected_undeclared_shadow', () => {
  const r = injectBlocks(preInjectFixture('light', { omitVar: '--e-shadow-md' }), OPTS);
  assert.deepEqual(checkInjected(r.html), ['palette vars used but not declared: --e-shadow-md']);
});

// The modal is a native <dialog> opened by its family script; its scrim is the
// one documented black the dark swap must not reach (a white scrim on dark).
test('test_inject_modal_dialog_keeps_dark_scrim_in_both_modes', () => {
  const SCRIM = '.cv-modal-window::backdrop { background: rgb(0 0 0 / 0.5); }';
  for (const mode of ['light', 'dark']) {
    const r = injectBlocks(preInjectFixture(mode), OPTS);
    assert.equal(count(r.html, SCRIM), 1, mode);
    assert.ok(r.html.includes('<dialog id="cv-modal-demo" class="cv-modal-window"'), mode);
    assert.ok(r.html.includes('data-cv-modal-open="cv-modal-demo"'), mode);
    assert.ok(r.html.includes('<form method="dialog">'), mode);
    assert.equal(count(r.html, '<script>/* cv-family script: modal */'), 1, mode);
    assert.ok(!r.html.includes('<details class="cv-modal"'), mode);
    assert.deepEqual(checkInjected(r.html), [], mode);
  }
});

test('test_inject_reads_mode_and_tokens_from_file', () => {
  const r = injectBlocks(preInjectFixture('light'), OPTS);
  const css = r.html.slice(r.html.indexOf('/* === Component visualisation'));
  assert.ok(css.includes(`font-family: ${FIXTURE_BODY_FAMILY}`));
});

test('test_inject_rejects_missing_or_bad_tokens_json', () => {
  const html = preInjectFixture('light').replace('"mode": "light"', '"mode": "sepia"');
  assert.throws(() => injectBlocks(html, OPTS), (e) => e instanceof InputError && /mode/.test(e.message));
  const noJson = preInjectFixture('light').replace('id="design-tokens-light"', 'id="other"');
  assert.throws(() => injectBlocks(noJson, OPTS), (e) => e instanceof InputError && /design-tokens/.test(e.message));
});

test('test_palette_coverage_accepts_two_palette_blocks', () => {
  const r = injectBlocks(preInjectFixture('light', { palettes: 2 }), OPTS);
  assert.deepEqual(checkInjected(r.html), []);
});

test('test_check_flags_undeclared_palette_var', () => {
  const r = injectBlocks(preInjectFixture('light', { omitVar: '--on-info' }), OPTS);
  const failures = checkInjected(r.html);
  assert.equal(failures.length, 1);
  assert.match(failures[0], /--on-info/);
});

test('test_check_flags_leftover_placeholder', () => {
  const r = injectBlocks(preInjectFixture('light', { keep: ['GENERATED_AT'] }), OPTS);
  const failures = checkInjected(r.html);
  assert.equal(failures.length, 1);
  assert.match(failures[0], /\{\{GENERATED_AT\}\}/);
});

test('test_check_flags_brand_bar_and_calendar_violations', () => {
  const r = injectBlocks(preInjectFixture('light'), OPTS);
  const bad = r.html.replace('</style>',
    '.brand-bar-nav a:hover { color: var(--c-brand); }\n.cv-input::-webkit-calendar-picker-indicator { filter: invert(1); }\n</style>');
  const failures = checkInjected(bad);
  assert.equal(failures.length, 2, failures.join(' | '));
  assert.ok(failures.some((f) => /brand-bar/.test(f)));
  assert.ok(failures.some((f) => /calendar-picker/.test(f)));
});

function injectedWith(extra) {
  const r = injectBlocks(preInjectFixture('light'), OPTS);
  return r.html.replace('</main>', () => `${extra}</main>`);
}

test('test_check_flags_unresolved_tip_reference', () => {
  const failures = checkInjected(injectedWith('<span data-cv-tip="nope"></span>'));
  assert.equal(failures.length, 1, failures.join(' | '));
  assert.ok(failures[0].includes('"nope"'));
});

test('test_check_flags_tip_target_without_popover', () => {
  const failures = checkInjected(injectedWith('<span data-cv-tip="nope"></span><span id="nope"></span>'));
  assert.equal(failures.length, 1, failures.join(' | '));
  assert.ok(failures[0].includes('"nope"'));
});

test('test_check_ignores_data_id_as_tip_target', () => {
  const failures = checkInjected(injectedWith('<span data-cv-tip="nope"></span><span data-id="nope" popover></span>'));
  assert.equal(failures.length, 1, failures.join(' | '));
  assert.ok(failures[0].includes('"nope"'));
});

test('test_cli_writes_in_place_and_reports_sha', () => {
  const file = tmpCopy(preInjectFixture('dark'));
  const res = runCli(['inject', '--html', file]);
  assert.equal(res.status, 0, res.stderr);
  const out = JSON.parse(res.stdout);
  const disk = fs.readFileSync(file);
  assert.equal(out.sha256, crypto.createHash('sha256').update(disk).digest('hex'));
  assert.equal(out.bytes, disk.length);
  assert.deepEqual(out.modes, ['dark']);
  assert.ok(Array.isArray(out.families) && out.families.includes('buttons'));
  assert.ok(!disk.toString('utf8').includes('{{'));
});

test('test_cli_refuses_duplicate_placeholder_and_leaves_file', () => {
  const html = preInjectFixture('light').replace('{{STANDARDS_BLOCK}}', '{{STANDARDS_BLOCK}}\n{{STANDARDS_BLOCK}}');
  const file = tmpCopy(html);
  const before = fs.readFileSync(file);
  const res = runCli(['inject', '--html', file]);
  assert.equal(res.status, 2);
  assert.match(res.stderr, /^design-system-blocks inject: .*STANDARDS_BLOCK/);
  assert.ok(fs.readFileSync(file).equals(before));
});

test('test_cli_refuses_failed_check_and_leaves_file', () => {
  const file = tmpCopy(preInjectFixture('light', { omitVar: '--on-info' }));
  const before = fs.readFileSync(file);
  const res = runCli(['inject', '--html', file]);
  assert.equal(res.status, 2);
  assert.match(res.stderr, /--on-info/);
  assert.ok(fs.readFileSync(file).equals(before));
});

test('test_cli_unknown_op_exits_2', () => {
  const res = runCli(['explode']);
  assert.equal(res.status, 2);
  assert.match(res.stderr, /usage/);
});
