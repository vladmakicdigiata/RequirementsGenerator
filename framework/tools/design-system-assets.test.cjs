'use strict';
// Guards for the /design-system assets step-06 emits verbatim: no `{{` in an
// emitted comment (step-06 §C fails on any literal `{{...}}`), one doctype
// literal, LF line endings. Run: node --test framework/tools/design-system-assets.test.cjs
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..', '..');
const TEMPLATE = path.join(root, 'framework/assets/template-design-system.html');
const STANDARDS = path.join(root, 'framework/assets/design-system-standards.html');
const CATALOGUE = path.join(root, 'framework/agents/design-system-styler/data/component-catalogue.md');
const read = (p) => fs.readFileSync(p, 'utf8');

// Every /* … */ and <!-- … --> body in the text.
const comments = (text) => [...text.matchAll(/\/\*[\s\S]*?\*\/|<!--[\s\S]*?-->/g)].map((m) => m[0]);
const withPlaceholder = (text) => comments(text).filter((c) => c.includes('{{'));

test('test_template_has_exactly_one_doctype_literal', () => {
  assert.equal(read(TEMPLATE).match(/<!doctype html>/gi).length, 1);
});

test('test_no_placeholder_in_an_emitted_template_comment', () => {
  const t = read(TEMPLATE);
  const emitted = t.slice(t.search(/^<!doctype html>/im));
  assert.deepEqual(withPlaceholder(emitted), []);
});

test('test_standards_file_has_no_placeholder', () => {
  assert.ok(!read(STANDARDS).includes('{{'));
});

test('test_catalogue_css_block_comments_have_no_placeholder', () => {
  // The emitted block is the one under "## Component CSS"; earlier css fences are prose examples.
  const c = read(CATALOGUE);
  const block = c.slice(c.indexOf('## Component CSS')).match(/```css\r?\n([\s\S]*?)```/);
  assert.ok(block, 'no css block under ## Component CSS');
  assert.deepEqual(withPlaceholder(block[1]), []);
});

test('test_verbatim_emitted_assets_are_lf', () => {
  for (const p of [TEMPLATE, STANDARDS, CATALOGUE]) assert.ok(!read(p).includes('\r'), `${path.basename(p)} has CR`);
});

test('test_template_brand_bar_replaces_contents_box', () => {
  const t = read(TEMPLATE);
  const emitted = t.slice(t.search(/^<!doctype html>/im));
  assert.equal(emitted.match(/<header class="brand-bar">/g).length, 1);
  assert.ok(emitted.indexOf('<header class="brand-bar">') < emitted.indexOf('<main>'), 'brand bar must sit before <main>');
  for (const id of ['colours', 'typography', 'effects', 'contrast', 'standards']) {
    assert.ok(emitted.includes(`<a href="#${id}">`), `brand bar link #${id}`);
  }
  assert.ok(!emitted.includes('popovertarget'), 'clicks only navigate: no click-toggled popover');
  assert.equal(emitted.split('<a class="brand-bar-menu-btn" href="#components">').length - 1, 1);
  assert.equal(emitted.split('<div id="brand-menu" class="brand-menu" popover="manual"><!-- COMPONENT_MENU --></div>').length - 1, 1);
  assert.ok(!emitted.includes('<a href="#components">'), 'the Components trigger is the only bar link to #components');
  assert.ok(!emitted.includes('doc-toc'), 'retired contents box still emitted');
  assert.ok(!/<script(?![^>]*type="application\/json")/i.test(emitted), 'template must stay JavaScript-free');
});

test('test_components_section_has_no_section_back_to_top', () => {
  const t = read(TEMPLATE);
  const start = t.indexOf('<section id="components"');
  assert.ok(!t.slice(start, t.indexOf('</section>', start)).includes('back-to-top'));
});

test('test_template_header_comment_is_one_comment', () => {
  // an inner "-->" (e.g. a literal marker in the header) would end the comment early
  const t = read(TEMPLATE);
  const head = t.slice(0, t.indexOf('<!doctype html>'));
  assert.equal(head.split('-->').length - 1, 1, 'header must close exactly once');
});

test('test_catalogue_brand_bar_is_brand_with_on_brand_labels', () => {
  const c = read(CATALOGUE);
  const css = c.slice(c.indexOf('## Component CSS')).match(/```css\r?\n([\s\S]*?)```/)[1]
    .replace(/\/\*[\s\S]*?\*\//g, '') // comments
    .replace(/\{\{[^}]*\}\}/g, 'TOKEN'); // {{token}} references would break brace matching
  const rules = [...css.matchAll(/([^{}]*\.brand-bar[^{}]*)\{([^}]*)\}/g)].map((m) => ({ sel: m[1].trim(), body: m[2] }));
  assert.ok(rules.some((r) => r.sel === '.brand-bar' && r.body.includes('background: var(--c-brand)')), '.brand-bar background is brand');
  for (const r of rules) {
    assert.ok(!r.body.includes('--c-primary'), `${r.sel} uses primary`);
    if (/\ba\b/.test(r.sel)) assert.ok(!r.body.includes('var(--c-brand)'), `${r.sel}: a link must not be coloured brand`);
  }
  assert.ok(rules.some((r) => r.sel === '.brand-bar a' && r.body.includes('color: var(--on-brand)')), 'links use on-brand');
});
