'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const R = require('./design-system-render.cjs');

const REPO = path.resolve(__dirname, '..', '..');
const TEMPLATE = fs.readFileSync(path.join(REPO, 'framework/assets/template-design-system.html'), 'utf8');

const REMINDER = '<br><br>Every token below carries a provenance marker — <code>extracted</code> if the value was found in a brand reference (a page\'s CSS or a PDF brand guide), <code>system-derived</code> if a fixed rule produced it (house default, colour helper, or derivation from the other mode). Review before proceeding.';

function attrTokens(references, headingProv = 'extracted', bodyProv = 'extracted') {
  return {
    meta: { references },
    typography: { heading_family: { prov: headingProv }, body_family: { prov: bodyProv } },
  };
}
const VIT_REF = [{ kind: 'url', ref: 'https://www.vitalityglobal.com/', status: 'used' }];

// ---------- Task 1: template parsing, scalars, attribution ----------

test('test_parse_template_strips_header_comment', () => {
  const { page } = R.parseTemplate(TEMPLATE);
  assert.ok(page.startsWith('<!doctype html>'));
  assert.ok(!page.includes('ROLE: asset'));
});

test('test_parse_template_chrome_blocks', () => {
  const { chrome } = R.parseTemplate(TEMPLATE);
  assert.ok(chrome.light.startsWith('      color-scheme: light;'));
  assert.ok(chrome.light.includes('\n      --bg: #fafafa;'));
  assert.ok(chrome.dark.startsWith('      color-scheme: dark;'));
  assert.ok(chrome.dark.includes('--meta-overlay-bg: rgba(0,0,0,.55);'));
  for (const m of ['light', 'dark']) {
    const lines = chrome[m].split('\n');
    assert.equal(lines.length, 16);
    for (const l of lines) assert.match(l, /^ {6}[a-z-]+: [^;]+;$/);
  }
});

test('test_parse_template_rejects_missing_chrome', () => {
  const broken = TEMPLATE.replace(/\n {4}dark:\n/, '\n    darkish:\n');
  assert.throws(() => R.parseTemplate(broken), R.InputError);
});

test('test_brand_label_url_strips_www', () => {
  assert.equal(R.brandLabel([{ kind: 'url', ref: 'https://www.absa.co.za/x', status: 'used' }]), 'absa.co.za');
});

test('test_brand_label_pdf_basename', () => {
  assert.equal(R.brandLabel([{ kind: 'pdf', ref: 'documentation/acme-brand-guide.pdf', status: 'used' }]), 'acme-brand-guide');
});

test('test_brand_label_skips_unused_first', () => {
  assert.equal(R.brandLabel([
    { kind: 'url', ref: 'https://first.test/', status: 'failed — x' },
    { kind: 'url', ref: 'https://second.test/', status: 'used' },
  ]), 'second.test');
});

test('test_brand_label_escaped', () => {
  assert.equal(R.brandLabel([{ kind: 'pdf', ref: 'documentation/a&b<c.pdf', status: 'used' }]), 'a&amp;b&lt;c');
});

test('test_font_links_empty_is_comment', () => {
  assert.equal(R.fontLinks({ links: [] }), '  <!-- brand fonts are embedded at the end of this file -->');
});

test('test_font_links_one_per_entry', () => {
  const a = 'https://fonts.googleapis.com/css2?family=Manrope:wght@400;500;600;700&display=swap';
  const b = 'https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap';
  assert.equal(R.fontLinks({ links: [a, b] }),
    `  <link rel="stylesheet" href="${a}">\n  <link rel="stylesheet" href="${b}">`);
});

test('test_attribution_hue_source_with_sibling', () => {
  const want = 'Brand colours and fonts extracted from <a href="https://www.vitalityglobal.com/">https://www.vitalityglobal.com/</a>. Sizes, line heights, shadows, motion and the status colours are system-derived house defaults for internal data-management tools; any colour the references did not give is system-derived by the colour helper.<br><br>This is the <strong>light</strong> variant, and it is the hue source for this run — its palette is the one grounded in the source above. Use the switch in the top bar to see the <strong>dark</strong> variant, which is derived from these same brand hues.' + REMINDER;
  assert.equal(R.attribution(attrTokens(VIT_REF), { mode: 'light', hueSourceMode: 'light', filesToWrite: ['light', 'dark'] }), want);
});

test('test_attribution_derived_file', () => {
  const s = R.attribution(attrTokens(VIT_REF), { mode: 'dark', hueSourceMode: 'light', filesToWrite: ['light', 'dark'] });
  assert.ok(s.includes('This is the derived <strong>dark</strong> variant'));
  assert.ok(s.includes('the same brand hues as the <strong>light</strong> variant, <strong>not separately extracted</strong>'));
  assert.ok(s.includes('differ between the two variants;'));
  assert.ok(!s.includes('href="design-system-'));
  assert.ok(s.endsWith(REMINDER));
});

test('test_attribution_derived_light_file', () => {
  const s = R.attribution(attrTokens(VIT_REF), { mode: 'light', hueSourceMode: 'dark', filesToWrite: ['light', 'dark'] });
  assert.ok(s.includes('This is the derived <strong>light</strong> variant'));
  assert.ok(s.includes('the same brand hues as the <strong>dark</strong> variant, <strong>not separately extracted</strong>'));
});

test('test_attribution_single_file_no_mode_clause', () => {
  const s = R.attribution(attrTokens(VIT_REF), { mode: 'light', hueSourceMode: 'light', filesToWrite: ['light'] });
  assert.ok(!s.includes('variant'));
  assert.ok(s.endsWith(REMINDER));
});

test('test_attribution_pdf_and_not_used', () => {
  const s = R.attribution(attrTokens([
    { kind: 'pdf', ref: 'documentation/guide.pdf', status: 'used' },
    { kind: 'url', ref: 'https://x.test/?a=1&b=2', status: 'failed — timeout' },
  ]), { mode: 'light', hueSourceMode: 'light', filesToWrite: ['light'] });
  assert.ok(s.startsWith('Brand colours and fonts extracted from <code>guide.pdf</code> (brand guide). '));
  assert.ok(s.includes('<br>Not used: https://x.test/?a=1&amp;b=2 (failed — timeout)'));
});

test('test_attribution_url_escaped_in_link', () => {
  const s = R.attribution(attrTokens([{ kind: 'url', ref: 'https://x.test/?a=1&b="2"', status: 'used' }]),
    { mode: 'light', hueSourceMode: 'light', filesToWrite: ['light'] });
  assert.ok(s.includes('<a href="https://x.test/?a=1&amp;b=&quot;2&quot;">https://x.test/?a=1&amp;b="2"</a>'));
});

test('test_attribution_no_extracted_font', () => {
  const s = R.attribution(attrTokens(VIT_REF, 'system-derived', 'system-derived'),
    { mode: 'light', hueSourceMode: 'light', filesToWrite: ['light'] });
  assert.ok(s.startsWith('Brand colours extracted from '));
  assert.ok(s.includes('did not give is system-derived by the colour helper. Fonts are the interim fallback (Inter).'));
});

test('test_attribution_extracted_both', () => {
  // Decided 2026-11-10: port as-is — the non-hue-source file keeps the derived clause.
  const t = attrTokens(VIT_REF);
  t.meta.hue_source = 'extracted-both';
  const s = R.attribution(t, { mode: 'dark', hueSourceMode: 'light', filesToWrite: ['light', 'dark'] });
  assert.ok(s.includes('This is the derived <strong>dark</strong> variant'));
  assert.ok(s.includes('<strong>not separately extracted</strong>'));
});

test('test_escaping_helpers', () => {
  assert.equal(R.escText('a & <b> "c"'), 'a &amp; &lt;b> "c"');
  assert.equal(R.escAttr('a & <b> "c"'), 'a &amp; &lt;b> &quot;c&quot;');
});

// ---------- Task 2: section renderers ----------

const FIX = path.join(__dirname, '__fixtures__', 'design-system-render');
const { cutSections, norm } = require(path.join(FIX, 'sections.cjs'));
const VIT = JSON.parse(fs.readFileSync(path.join(FIX, 'vitality.render-in.json'), 'utf8'));
const VIT_SECTIONS = JSON.parse(fs.readFileSync(path.join(FIX, 'vitality.expected-sections.json'), 'utf8'));
const clone = (o) => JSON.parse(JSON.stringify(o));
// The tokens as rendered: input tokens plus the computed contrast block.
function vitTokens(mode) {
  const p = VIT.palettes.default[mode];
  const t = clone(p.tokens);
  t.contrast = R.computeContrast(t.colours, p.adjustments);
  return t;
}

for (const mode of ['light', 'dark']) {
  const cases = [
    ['test_swatches_match_vitality', 'COLOUR_SWATCHES', (t) => R.swatches(t)],
    ['test_type_families_match_vitality', 'TYPE_FAMILY_SPECIMENS', (t) => R.typeFamilies(t)],
    ['test_type_sizes_match_vitality', 'TYPE_SIZE_SPECIMENS', (t) => R.typeSizes(t)],
    ['test_line_heights_match_vitality', 'TYPE_LH_SPECIMENS', (t) => R.typeLineHeights(t)],
    ['test_shadows_match_vitality', 'SHADOW_SPECIMENS', (t) => R.shadows(t)],
    ['test_motion_match_vitality', 'MOTION_SPECIMENS', (t) => R.motion(t)],
    ['test_contrast_pairs_match_vitality', 'CONTRAST_PAIRS', (t) => R.contrastPairs(t)],
    ['test_adjustments_match_vitality', 'CONTRAST_ADJUSTMENTS', () => R.adjustmentsLine(VIT.palettes.default[mode].adjustments)],
  ];
  for (const [name, placeholder, fn] of cases) {
    test(`${name} (${mode})`, () => assert.equal(norm(fn(vitTokens(mode))), VIT_SECTIONS[mode][placeholder]));
  }

  test(`test_computed_on_colours_match_vitality (${mode})`, () => {
    assert.deepEqual(R.computeOnColours(VIT.palettes.default[mode].tokens.colours), VIT.expected[mode].on_colours);
  });

  test(`test_computed_contrast_matches_vitality (${mode})`, () => {
    const p = VIT.palettes.default[mode];
    assert.deepEqual(R.computeContrast(p.tokens.colours, p.adjustments), VIT.expected[mode].contrast);
  });
}

test('test_palette_vars_matches_vitality_light', () => {
  const c = VIT.palettes.default.light.tokens.colours;
  assert.equal(R.paletteVars(c, R.computeOnColours(c)),
    '    :root { --c-primary: #39292A; --c-secondary: #605152; --c-accent: #6C3E43; --c-background: #FFFFFF; --c-surface: #F7F2F2; --c-text: #56575C; --c-text-muted: #6C6E80; --c-brand: #F51C5E; --c-success: #15803D; --c-warning: #B45309; --c-error: #B91C1C; --c-info: #0369A1; --on-primary: #FCF7F7; --on-secondary: #FCF7F7; --on-accent: #FCF7F7; --on-brand: #1A1414; --on-success: #FCF7F7; --on-warning: #FCF7F7; --on-error: #FCF7F7; --on-info: #FCF7F7; }');
});

test('test_contrast_threshold', () => {
  // Final review #1: status is decided on the RAW ratio, like the helper's adjustment
  // lines and step-05b's cv_pass_count; the stored ratio stays rounded to 2 decimals.
  assert.deepEqual(R.contrastEntry(4.4951), { ratio: 4.5, status: 'Fail' });
  assert.deepEqual(R.contrastEntry(4.4949), { ratio: 4.49, status: 'Fail' });
  assert.deepEqual(R.contrastEntry(4.46), { ratio: 4.46, status: 'Fail' });
  assert.deepEqual(R.contrastEntry(4.5), { ratio: 4.5, status: 'Pass' });
});

test('test_ratio_label_truncates', () => {
  for (const [r, want] of [[4.46, '4.4'], [4.5, '4.5'], [4.49, '4.4'], [4.4951, '4.4'], [7.15, '7.1'], [7.25, '7.2'], [5.04, '5.0'], [16.52, '16.5'], [7.2078, '7.2']]) {
    assert.equal(R.ratioLabel(r), want, String(r));
  }
});

test('test_contrast_status_class', () => {
  // #777777 on #FFFFFF is 4.48:1 raw — a fail that would round to 4.5.
  const t = vitTokens('light');
  t.colours.text.hex = '#777777';
  t.contrast = R.computeContrast(t.colours, []);
  assert.equal(t.contrast.text_on_background.status, 'Fail');
  assert.ok(norm(R.contrastPairs(t)).includes('<span class="contrast-ratio">4.4:1</span> <span class="status-fail">Fail</span>'));
});

function withFonts(families, links = []) {
  const t = vitTokens('light');
  t.meta.brand_fonts = { families, links, embedded_bytes: 0 };
  return t;
}
const fam = (role, o) => ({ role, brand: 'Manrope', loadable: 'Manrope', param: 'Manrope', status: 'google-native', delivery: 'embedded', evidence: 'E1: x', ...o });

test('test_render_note_link_variant', () => {
  const s = R.typeFamilies(withFonts([fam('heading', { delivery: 'link' }), fam('body')]));
  assert.ok(s.startsWith('<p class="type-render-note">Manrope could not be embedded and load from Google Fonts; without a network connection those samples fall back to your system font.</p>'));
  assert.equal(s.split('class="type-render-note"').length, 2);
});

test('test_render_note_two_linked_families', () => {
  const s = R.typeFamilies(withFonts([fam('heading', { delivery: 'link' }), fam('body', { brand: 'Inter', loadable: 'Inter', param: 'Inter', delivery: 'link' })]));
  assert.ok(s.startsWith('<p class="type-render-note">Manrope and Inter could not be embedded'));
});

test('test_substituted_site_font_face_line', () => {
  const s = R.typeFamilies(withFonts([
    fam('heading', { brand: 'Benton Sans', loadable: 'Libre Franklin', status: 'substituted', evidence: 'site @font-face for Benton Sans serves LibreFranklin-Regular.ttf' }),
    fam('body', { brand: 'Gotham', loadable: 'Montserrat', status: 'substituted', evidence: 'probe 404' }),
  ]));
  assert.ok(s.includes('<span class="type-source">Benton Sans is served by the site as Libre Franklin — rendering in Libre Franklin</span>'));
  assert.ok(s.includes('<span class="type-source">Gotham is licensed and not on Google Fonts — rendering in Montserrat</span>'));
  const at = s.indexOf('is served by the site');
  assert.ok(at < s.indexOf('<span class="prov', at), 'substitution line sits before the prov badge');
});

test('test_unverified_line', () => {
  const s = R.typeFamilies(withFonts([fam('heading', { brand: 'Acme Sans', loadable: 'Inter', status: 'unverified' }), fam('body')]));
  assert.ok(s.includes('<span class="type-source">Acme Sans could not be confirmed on Google Fonts — rendering in Inter</span>'));
});

test('test_source_escaping', () => {
  const t = vitTokens('light');
  t.colours.primary.source = 'p.4: "RGB" & <x>';
  assert.ok(R.swatches(t).includes('<span class="swatch-source">p.4: "RGB" &amp; &lt;x></span>'));
});

test('test_adjustments_keeps_arrow', () => {
  assert.equal(R.adjustmentsLine(['a (#1 -> #2)']), 'a (#1 -> #2)');
  assert.equal(R.adjustmentsLine([]), 'none');
  assert.equal(R.adjustmentsLine(['a', 'b & c']), 'a; b &amp; c');
});

test('test_swatches_dual_hex', () => {
  const s = R.swatches(vitTokens('light'), { primary: ['#111111', '#222222'], secondary: ['#333333', '#444444'], accent: ['#555555', '#666666'] });
  assert.ok(s.includes('<code class="swatch-hex"><span class="pal-neutral">#111111</span><span class="pal-site-colour">#222222</span></code>'));
  assert.equal(s.split('class="pal-neutral"').length - 1, 3);
});

// ---------- Task 3: input validation (step-06 §C) ----------

const FONT_LISTS = R.parseFontLists(
  fs.readFileSync(path.join(REPO, 'framework/agents/design-system-styler/data/font-rules.md'), 'utf8'),
  fs.readFileSync(path.join(REPO, 'framework/agents/design-system-styler/data/font-availability-rules.md'), 'utf8'),
);

function validInput() {
  const i = clone(VIT);
  delete i.expected;
  return i;
}
const OUT_FINAL = 'generated-docs/design-system/design-system.html';
const OUT_REVIEW = 'generated-docs/design-system/.workspace/review.html';
function check(input, opts = {}) {
  return R.checkInput(input, { review: false, outPath: opts.review ? OUT_REVIEW : OUT_FINAL, fontLists: FONT_LISTS, ...opts });
}
const tok = (i, mode = 'light') => i.palettes.default[mode].tokens;
const bothModes = (i, fn) => { for (const m of ['light', 'dark']) fn(tok(i, m), m); };

test('test_parse_font_lists_real_files', () => {
  const L = FONT_LISTS;
  assert.ok(L.nonBrand.has('Arial'));
  assert.ok(L.nonBrand.has('sans-serif'));
  assert.ok(L.generic.has('sans-serif') && !L.generic.has('Arial'));
  assert.ok(L.positionDependent.has('Roboto'));
  assert.ok(L.verified.has('Montserrat') && L.verified.has('Roboto Slab'));
  assert.ok(L.neverSubstitute.has('Arimo') && L.neverSubstitute.has('Roboto Slab'));
  assert.ok(!L.neverSubstitute.has('font-rules.md') && !L.neverSubstitute.has('Helvetica'));
});

test('test_parse_font_lists_rejects_empty', () => {
  assert.throws(() => R.parseFontLists('# nothing', '# nothing'), R.InputError);
});

test('test_unusable_alias', () => {
  for (const n of ['__Inter_abc123', '__Inter_Fallback_abc123', 'Inter_Fallback', 'var(--font-sans)', 'X', '400']) assert.ok(R.isUnusableAlias(n), n);
  for (const n of ['Inter', 'Roboto Slab', 'Source Serif 4']) assert.ok(!R.isUnusableAlias(n), n);
});

test('test_valid_input_passes', () => {
  assert.deepEqual(check(validInput()), []);
  assert.deepEqual(check(validInput()), []);
});

test('test_valid_dark_hue_input_passes', () => {
  const i = JSON.parse(fs.readFileSync(path.join(FIX, 'dark-hue.render-in.json'), 'utf8'));
  assert.deepEqual(check(i), []);
  assert.deepEqual(check(i), []);
});

test('test_stack_with_generic_passes', () => {
  const i = validInput();
  assert.equal(tok(i).typography.heading_family.value, "'Montserrat', sans-serif");
  assert.deepEqual(check(i), []);
});

test('test_google_native_free_text_evidence_passes', () => {
  const i = validInput();
  bothModes(i, (t) => {
    const f = t.meta.brand_fonts.families[0];
    Object.assign(f, { brand: 'Funnel Mystery', loadable: 'Funnel Mystery', param: 'Funnel+Mystery', evidence: 'self-hosted @font-face (cdn.example.com); probe 400, control 200' });
    t.typography.heading_family.value = "'Funnel Mystery', sans-serif";
  });
  assert.deepEqual(check(i), []);
});

test('test_derived_status_colour_source', () => {
  assert.deepEqual(check(validInput()), []);
  const i = validInput();
  tok(i, 'dark').colours.success.source = 'HOUSE_STATUS';
  assert.ok(check(i).some((f) => f.includes('colours.success') && f.includes('derived: dark variant of')));
  const j = validInput();
  tok(j, 'light').colours.success.source = 'derived: light variant of x';
  assert.ok(check(j).some((f) => f.includes('colours.success') && f.includes('HOUSE_STATUS')));
});

test('test_check_input_reports_every_failure', () => {
  const i = validInput();
  i.version = 2;
  tok(i).colours.primary.hex = '#abc';
  assert.ok(check(i).length >= 2);
});

const substituted = (t) => {
  const f = t.meta.brand_fonts.families[0];
  Object.assign(f, { brand: 'Gotham', loadable: 'Montserrat', param: 'Montserrat', status: 'substituted', evidence: 'probe 404' });
  t.typography.heading_family.value = "'Gotham', 'Montserrat', sans-serif";
};

const CASES = [
  // structure
  ['version', (i) => { i.version = 2; }, 'version'],
  ['out basename per-mode', (i) => i, '--out', { outPath: 'x/design-system-dark.html' }],
  ['out basename review on a final render', (i) => i, '--out', { outPath: 'x/.workspace/review.html' }],
  ['hue_source_mode not in files_to_write', (i) => { i.hue_source_mode = 'dark'; i.files_to_write = ['light']; }, 'hue_source_mode'],
  ['final with two palettes', (i) => { i.palettes.neutral = clone(i.palettes.default); }, 'exactly one palette'],
  ['review without neutral+site_colour', (i) => i, 'neutral and site_colour', { review: true }],
  ['palette missing a mode', (i) => { delete i.palettes.default.dark; }, 'missing mode dark'],
  ['palette key vs palette_option', (i) => { tok(i).meta.palette_option = 'neutral'; }, 'palette_option'],
  ['bad generated_at', (i) => { i.generated_at = '2 Nov'; }, 'generated_at'],
  // token counts and keys
  ['colour keys', (i) => { delete tok(i).colours.info; }, 'colours must have exactly'],
  ['typography keys', (i) => { tok(i).typography.size_5xl = clone(tok(i).typography.size_4xl); }, 'typography must have exactly'],
  ['effects keys', (i) => { delete tok(i).effects.shadow_lg; }, 'effects must have exactly'],
  ['adjustments not array', (i) => { i.palettes.default.light.adjustments = 'none'; }, 'adjustments'],
  // values and prov
  ['hex format', (i) => { tok(i).colours.primary.hex = '#39292a'; }, 'colours.primary.hex'],
  ['token value with quote', (i) => { bothModes(i, (t) => { t.effects.easing_standard.value = 'ease"'; }); }, 'effects.easing_standard'],
  ['prov outside set', (i) => { tok(i).colours.surface.prov = 'derived'; }, 'colours.surface.prov'],
  ['status colour prov', (i) => { tok(i).colours.error.prov = 'extracted'; }, 'colours.error'],
  // meta
  ['meta.mode', (i) => { tok(i).meta.mode = 'dark'; }, 'meta.mode'],
  ['meta.primary string', (i) => { tok(i).meta.primary = 'true'; }, 'meta.primary'],
  ['meta.primary wrong', (i) => { tok(i, 'dark').meta.primary = true; }, 'meta.primary'],
  ['mode_choice enum', (i) => { tok(i).meta.mode_choice = 'all'; }, 'mode_choice'],
  ['hue_source enum', (i) => { tok(i).meta.hue_source = 'guessed'; }, 'hue_source'],
  ['hue_source vs hue_source_mode', (i) => { bothModes(i, (t) => { t.meta.hue_source = 'extracted-dark'; }); }, 'hue_source'],
  ['extraction_status enum', (i) => { tok(i).meta.extraction_status = 'ok'; }, 'extraction_status'],
  ['meta.domain', (i) => { tok(i).meta.domain = 'x'; }, 'meta.domain'],
  ['references empty', (i) => { tok(i).meta.references = []; }, 'references'],
  ['reference missing status', (i) => { delete tok(i).meta.references[0].status; }, 'references'],
  ['no used reference', (i) => { tok(i).meta.references[0].status = 'failed — x'; }, 'used'],
  // JSON safety
  ['data uri', (i) => { tok(i).colours.surface.source = 'url(data:font/woff2;base64,AAAA)'; }, 'data: URI'],
  // brand fonts
  ['brand_fonts missing key', (i) => { delete tok(i).meta.brand_fonts.embedded_bytes; }, 'brand_fonts'],
  ['families roles', (i) => { bothModes(i, (t) => t.meta.brand_fonts.families.reverse()); }, 'families'],
  ['family status enum', (i) => { bothModes(i, (t) => { t.meta.brand_fonts.families[0].status = 'maybe'; }); }, 'status'],
  ['substitute param not verified', (i) => { bothModes(i, (t) => { substituted(t); Object.assign(t.meta.brand_fonts.families[0], { loadable: 'Nope Sans', param: 'Nope+Sans' }); t.typography.heading_family.value = "'Gotham', 'Nope Sans', sans-serif"; }); }, 'not in §4.1'],
  ['substitute in neverSubstitute', (i) => { bothModes(i, (t) => { substituted(t); Object.assign(t.meta.brand_fonts.families[0], { loadable: 'Arimo', param: 'Arimo' }); t.typography.heading_family.value = "'Gotham', 'Arimo', sans-serif"; }); }, '§4.2'],
  ['google-native loadable differs', (i) => { bothModes(i, (t) => { t.meta.brand_fonts.families[0].loadable = 'Inter'; }); }, 'google-native'],
  ['links mismatch', (i) => { bothModes(i, (t) => { t.meta.brand_fonts.links = ['https://fonts.googleapis.com/css2?family=Montserrat&family=Inter:wght@400;500;600;700&display=swap']; }); }, 'links'],
  ['non-brand family', (i) => { bothModes(i, (t) => { t.typography.body_family.value = "'Arial', sans-serif"; }); }, 'non-brand'],
  ['unusable alias family', (i) => { bothModes(i, (t) => { t.typography.body_family.value = "'__Inter_abc123', sans-serif"; }); }, 'non-brand'],
  ['position-dependent not first', (i) => { bothModes(i, (t) => { substituted(t); Object.assign(t.meta.brand_fonts.families[0], { brand: 'Gotham', loadable: 'Roboto', param: 'Roboto' }); t.typography.heading_family.value = "'Gotham', 'Roboto', sans-serif"; }); }, 'position'],
  ['stack shape three names for google-native', (i) => { bothModes(i, (t) => { t.typography.heading_family.value = "'Montserrat', 'Inter', sans-serif"; }); }, 'stack shape'],
  ['stack shape transposed substitute', (i) => { bothModes(i, (t) => { substituted(t); t.typography.heading_family.value = "'Montserrat', 'Gotham', sans-serif"; }); }, 'stack shape'],
  ['stack without generic', (i) => { bothModes(i, (t) => { t.typography.heading_family.value = "'Montserrat'"; }); }, 'stack shape'],
  // final review #3 / #4: font records and token values
  ['param with markup', (i) => { bothModes(i, (t) => { t.meta.brand_fonts.families[0].param = 'X"><script src=https://evil.test/a.js></script>'; }); }, 'param'],
  ['param not loadable with +', (i) => { bothModes(i, (t) => { t.meta.brand_fonts.families[0].param = 'Inter'; }); }, 'param'],
  ['null font record fields', (i) => { bothModes(i, (t) => { Object.assign(t.meta.brand_fonts.families[0], { brand: null, loadable: null, param: null }); }); }, 'non-empty'],
  ['google-native stack names another family', (i) => { bothModes(i, (t) => { t.typography.heading_family.value = "'Lobster', sans-serif"; }); }, 'stack shape'],
  ['token value with css injection', (i) => { bothModes(i, (t) => { t.effects.shadow_sm.value = '0 1px 2px red; background-image: url(https://x.test/a.png)'; }); }, 'effects.shadow_sm'],
  // cross-mode
  ['typography differs across modes', (i) => { tok(i, 'dark').typography.size_lg.value = '1.1rem'; }, 'differs between light and dark'],
  ['brand differs across modes', (i) => { tok(i, 'dark').colours.brand.hex = '#000000'; }, 'differs between light and dark'],
  ['brand_fonts differ across modes', (i) => { tok(i, 'dark').meta.brand_fonts.embedded_bytes = 1; }, 'differs between light and dark'],
  ['derived colour source', (i) => { tok(i, 'dark').colours.surface.source = 'neutral ladder'; }, 'derived: dark variant of'],
  ['derived shadow source', (i) => { tok(i, 'dark').effects.shadow_md.source = 'house default'; }, 'derived: dark variant of'],
];

/// ---------- Task 4: page assembly, blocks inject, CLI, golden ----------

const os = require('node:os');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const TOOL = path.join(__dirname, 'design-system-render.cjs');
const SOURCES = {
  templateHtml: TEMPLATE,
  catalogueMd: fs.readFileSync(path.join(REPO, 'framework/agents/design-system-styler/data/component-catalogue.md'), 'utf8'),
  standardsHtml: fs.readFileSync(path.join(REPO, 'framework/assets/design-system-standards.html'), 'utf8'),
  fontRulesMd: fs.readFileSync(path.join(REPO, 'framework/agents/design-system-styler/data/font-rules.md'), 'utf8'),
  availabilityMd: fs.readFileSync(path.join(REPO, 'framework/agents/design-system-styler/data/font-availability-rules.md'), 'utf8'),
};
const render = (input, opts = {}) => R.renderPage(input, { review: false, outPath: OUT_FINAL, sources: SOURCES, ...opts });
const TOKENS_RE = (mode) => new RegExp(`<script type="application/json" id="design-tokens-${mode}">\\n([\\s\\S]*?)\\n</script>`);
const tokensBlock = (html, mode = 'light') => JSON.parse(html.match(TOKENS_RE(mode))[1]);
const count = (s, sub) => s.split(sub).length - 1;
const darkHueInput = () => JSON.parse(fs.readFileSync(path.join(FIX, 'dark-hue.render-in.json'), 'utf8'));
// A dark-only run: the dark-hue fixture's dark set is the hue source, so it stands alone.
function darkOnlyInput() {
  const i = darkHueInput();
  i.files_to_write = ['dark'];
  delete i.palettes.default.light;
  return i;
}
// The fixture's single-mode section, as a two-mode page renders it: every
// mode-varying row/card gains the mode class; paragraphs are wrapped per mode.
const tagRows = (s, m) => s.replace(/class="(swatch-row [^"]+|shadow-card|contrast-card)"/g, `class="$1 mode-${m}"`);
const perMode = (l, d) => `<span class="mode-light">${l}</span><span class="mode-dark">${d}</span>`;
const MODE_VARYING_ROWS = ['COLOUR_SWATCHES', 'SHADOW_SPECIMENS', 'CONTRAST_PAIRS'];
const MODE_WRAPPED = ['ATTRIBUTION_PARAGRAPH', 'CONTRAST_ADJUSTMENTS'];

test('test_golden_two_mode_sections', () => {
  const got = cutSections(render(validInput()).html);
  for (const name of Object.keys(VIT_SECTIONS.light)) {
    const [l, d] = [VIT_SECTIONS.light[name], VIT_SECTIONS.dark[name]];
    let want = l;
    if (MODE_VARYING_ROWS.includes(name)) want = norm(`${tagRows(l, 'light')} ${tagRows(d, 'dark')}`);
    else if (MODE_WRAPPED.includes(name)) want = perMode(l, d);
    else assert.equal(l, d, `${name} is mode-invariant in the fixture`);
    assert.equal(got[name], want, name);
  }
});

for (const mode of ['light', 'dark']) {
  test(`test_render_page_tokens_json_roundtrip (${mode})`, () => {
    const want = { ...clone(VIT.palettes.default[mode].tokens), contrast: VIT.expected[mode].contrast };
    assert.deepEqual(tokensBlock(render(validInput()).html, mode), want);
  });
}

test('test_two_mode_page_has_two_token_blocks', () => {
  const { html, modes } = render(validInput());
  assert.deepEqual(modes, ['light', 'dark']);
  const ids = [...html.matchAll(/<script type="application\/json" id="(design-tokens[^"]*)">/g)].map((m) => m[1]);
  assert.deepEqual(ids, ['design-tokens-light', 'design-tokens-dark']);
  for (const m of ['light', 'dark']) assert.equal(tokensBlock(html, m).meta.mode, m);
});

test('test_single_mode_page_has_no_switch', () => {
  const { html, modes } = render(darkOnlyInput());
  assert.deepEqual(modes, ['dark']);
  const ids = [...html.matchAll(/<script type="application\/json" id="(design-tokens[^"]*)">/g)].map((m) => m[1]);
  assert.deepEqual(ids, ['design-tokens-dark']);
  assert.ok(!html.includes('id="mode-flip"'));
  assert.ok(!html.includes('mode-light') && !html.includes('mode-dark'));
  assert.ok(!html.includes('prefers-color-scheme'));
  assert.ok(html.includes('    :root {\n      color-scheme: dark;'));
  assert.ok(html.includes('<title>Design System (Dark) — '));
  assert.deepEqual(require('./design-system-blocks.cjs').checkInjected(html), []);
});

test('test_mode_css_effective_dark', () => {
  const { html } = render(validInput());
  const darkPrimary = VIT.palettes.default.dark.tokens.colours.primary.hex;
  const lines = R.whenDark(':root', '', 'X').split('\n');
  assert.deepEqual(lines, [
    '@media (prefers-color-scheme: dark) { :root:not(:has(#mode-flip:checked)) { X } }',
    '@media not all and (prefers-color-scheme: dark) { :root:has(#mode-flip:checked) { X } }',
  ]);
  // Level-3 grammar only: Safari 15.4–16.3 support :has() but drop a bare `not (…)`.
  assert.ok(!/@media not \(/.test(html), 'bare `@media not (` needs Media Queries Level 4');
  const rules = html.split('\n').filter((l) => l.includes('@media') && l.includes(':root') && l.includes('{ color-scheme: dark;'));
  assert.equal(rules.length, 2);
  assert.ok(rules[0].trim().startsWith('@media (prefers-color-scheme: dark) { :root:not(:has(#mode-flip:checked)) { color-scheme: dark; '));
  assert.ok(rules[1].trim().startsWith('@media not all and (prefers-color-scheme: dark) { :root:has(#mode-flip:checked) { color-scheme: dark; '));
  for (const r of rules) {
    assert.ok(r.includes(`--c-primary: ${darkPrimary};`));
    assert.ok(r.includes('--cv-ink: 255,255,255;'));
    assert.ok(r.includes(`--e-shadow-md: ${VIT.palettes.default.dark.tokens.effects.shadow_md.value};`));
  }
});

test('test_mode_css_no_preference_is_light', () => {
  const { html } = render(validInput());
  assert.ok(!html.includes('(prefers-color-scheme: light)'));
  const at = html.indexOf('    :root {');
  const block = html.slice(at, html.indexOf('    }', at));
  assert.ok(block.includes(`--c-primary: ${VIT.palettes.default.light.tokens.colours.primary.hex};`));
  assert.ok(block.includes('color-scheme: light;'));
  assert.ok(block.includes('--cv-ink: 0,0,0;'));
});

test('test_mode_switch_markup', () => {
  const { html } = render(validInput());
  assert.equal(R.SENTENCES.modeSwitch,
    '<label class="mode-switch"><input type="checkbox" id="mode-flip" aria-label="Switch colour mode" aria-describedby="mode-flip-state"><span class="mode-switch-track" aria-hidden="true"></span><span class="mode-switch-text" id="mode-flip-state"><span class="mode-light">Light</span><span class="mode-dark">Dark</span></span></label>');
  assert.equal(count(html, 'id="mode-flip-state"'), 1, 'the description target is unique');
  assert.equal(count(html, R.SENTENCES.modeSwitch), 1);
  const inner = html.indexOf('<div class="brand-bar-inner">');
  const at = html.indexOf(R.SENTENCES.modeSwitch);
  assert.ok(at > html.indexOf('</nav>', inner) && at < html.indexOf('</header>', inner), 'switch sits in .brand-bar-inner after the nav');
  for (const l of R.MODE_SWITCH_CSS) assert.ok(html.includes(l), l);
  assert.ok(R.MODE_SWITCH_CSS.some((l) => l.includes('#mode-flip:focus-visible + .mode-switch-track')));
  assert.ok(R.MODE_SWITCH_CSS.every((l) => !l.includes('--c-') && !/display:\s*revert/.test(l)));
  assert.deepEqual(require('./design-system-blocks.cjs').checkInjected(html), []);
  assert.ok(html.includes('<title>Design System (Light + Dark) — vitalityglobal.com</title>'));
  assert.ok(html.includes('<span class="brand-bar-sub">Design system · <span class="mode-light">Light</span><span class="mode-dark">Dark</span></span>'));
});

test('test_bar_clearance_is_on_anchors_not_page', () => {
  // A page-wide scroll-padding-top also covers the sticky bar, so focusing the
  // mode switch (every click on it) scrolled the page (mode-switch.check.md #7).
  const { html } = render(validInput());
  assert.ok(!/scroll-padding(-top)?\s*:/.test(html), 'no page-wide scroll-padding');
  assert.ok(html.includes('main [id] { scroll-margin-top: 72px; }'));
  assert.ok(html.includes('main [id] { scroll-margin-top: 108px; }'), 'mobile clearance for the wrapped bar');
});

test('test_mode_varying_rows_tagged', () => {
  const { html } = render(validInput());
  for (const m of ['light', 'dark']) {
    assert.equal((html.match(new RegExp(`<li class="swatch-row swatch-[a-z-]+ mode-${m}">`, 'g')) || []).length, 12, m);
    assert.equal(count(html, `<div class="shadow-card mode-${m}"`), 3, m);
    assert.equal(count(html, `<div class="contrast-card mode-${m}"`), 4, m);
  }
  assert.equal(count(html, '<span class="token-name">text-xs</span>'), 1);
  assert.equal(count(html, '<span class="token-name">transition-fast</span>'), 1);
  assert.equal(count(html, '<span class="token-name">heading-family</span>'), 1);
});

test('test_attribution_derived_names_switch', () => {
  const attr = cutSections(render(validInput()).html).ATTRIBUTION_PARAGRAPH;
  const dark = attr.slice(attr.indexOf('<span class="mode-dark">'));
  assert.ok(dark.includes('not separately extracted'));
  assert.ok(!attr.includes('href="design-system-'));
  assert.ok(attr.includes('Use the switch in the top bar to see the <strong>dark</strong> variant'));
});

test('test_render_page_shape', () => {
  const { html } = render(validInput());
  assert.ok(html.startsWith('<!doctype html>'));
  assert.ok(html.endsWith('</body>\n</html>\n'));
  assert.ok(!html.includes('\r'));
  assert.ok(!html.includes('{{'));
  assert.equal(count(html, '<style id="brand-font-faces">/* BRAND_FONT_FACES */</style>'), 1);
  assert.equal(count(html, 'class="type-render-note"'), 1);
  assert.equal(count(html, 'color-scheme: light;'), 1);
  assert.equal(count(html, 'color-scheme: dark;'), 2);
  assert.equal(count(html, '--c-primary:'), 3);
  assert.ok(html.includes('<p class="generated-at">Generated: 2026-11-02</p>\n\n  </header>'), 'PALETTE_TABS is empty');
  assert.ok(html.includes('    :root {\n      color-scheme: light;\n      --bg: #fafafa;'));
});

test('test_render_page_runs_blocks_inject', () => {
  const { html, families } = render(validInput());
  assert.ok(html.includes('<section id="standards"'));
  assert.ok(html.includes('id="cv-family-'));
  assert.ok(!html.includes('<!-- COMPONENT_MENU -->'));
  assert.ok(Array.isArray(families) && families.length > 0);
});

test('test_render_page_rejects_bad_input', () => {
  const i = validInput();
  tok(i, 'dark').colours.primary.hex = 'red';
  assert.throws(() => render(i), (e) => e instanceof R.InputError && e.message.includes('default.dark: colours.primary.hex'));
});

test('test_tokens_json_escapes_lt', () => {
  const i = validInput();
  tok(i).colours.surface.source = 'x </script><!-- y';
  const { html } = render(i);
  const block = html.match(TOKENS_RE('light'))[1];
  assert.ok(!block.includes('<'));
  assert.equal(JSON.parse(block).colours.surface.source, 'x </script><!-- y');
});

test('test_dark_hue_source', () => {
  const { html, modes } = render(darkHueInput());
  assert.deepEqual(modes, ['dark', 'light']);
  assert.equal(tokensBlock(html, 'dark').meta.primary, true);
  assert.equal(tokensBlock(html, 'light').meta.primary, false);
  const ids = [...html.matchAll(/id="(design-tokens-[a-z]+)"/g)].map((m) => m[1]);
  assert.deepEqual(ids, ['design-tokens-light', 'design-tokens-dark'], 'light block first even when dark is the hue source');
  const attr = cutSections(html).ATTRIBUTION_PARAGRAPH;
  const light = attr.slice(0, attr.indexOf('<span class="mode-dark">'));
  const dark = attr.slice(attr.indexOf('<span class="mode-dark">'));
  assert.ok(light.includes('This is the derived <strong>light</strong> variant'));
  assert.ok(dark.includes('it is the hue source for this run'));
  assert.ok(!dark.includes('This is the derived'));
});

function runCli(args) {
  return spawnSync(process.execPath, [TOOL, ...args], { encoding: 'utf8' });
}
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'dsr-'));

test('test_cli_writes_and_prints_hash', () => {
  const dir = tmp();
  const out = path.join(dir, 'design-system.html');
  const r = runCli(['render', '--in', path.join(FIX, 'vitality.render-in.json'), '--out', out]);
  assert.equal(r.status, 0, r.stderr);
  const printed = JSON.parse(r.stdout);
  const disk = fs.readFileSync(out);
  assert.equal(printed.sha256, crypto.createHash('sha256').update(disk).digest('hex'));
  assert.equal(printed.bytes, disk.length);
  assert.ok(printed.families.length > 0);
  assert.deepEqual(fs.readdirSync(dir), ['design-system.html']);
});

test('test_cli_prints_modes', () => {
  const dir = tmp();
  const r = runCli(['render', '--in', path.join(FIX, 'vitality.render-in.json'), '--out', path.join(dir, 'design-system.html')]);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout).modes, ['light', 'dark']);
  const p = path.join(dir, 'dark-hue.json');
  fs.writeFileSync(p, JSON.stringify(darkHueInput()));
  const r2 = runCli(['render', '--in', p, '--out', path.join(dir, 'design-system.html')]);
  assert.equal(r2.status, 0, r2.stderr);
  assert.deepEqual(JSON.parse(r2.stdout).modes, ['dark', 'light']);
});

test('test_cli_rejects_mode_flag', () => {
  const dir = tmp();
  const out = path.join(dir, 'design-system.html');
  const r = runCli(['render', '--in', path.join(FIX, 'vitality.render-in.json'), '--mode', 'light', '--out', out]);
  assert.equal(r.status, 2);
  assert.ok(r.stderr.startsWith('usage: design-system-render.cjs render --in <render-in.json> --out <path.html> [--review]'));
  assert.ok(!fs.existsSync(out));
});

function badInputFile(dir) {
  const i = validInput();
  tok(i).colours.primary.hex = '#zzzzzz';
  const p = path.join(dir, 'render-in.json');
  fs.writeFileSync(p, JSON.stringify(i));
  return p;
}

test('test_cli_failure_writes_nothing', () => {
  const dir = tmp();
  const out = path.join(dir, 'design-system.html');
  const r = runCli(['render', '--in', badInputFile(dir), '--out', out]);
  assert.equal(r.status, 2);
  const lines = r.stderr.trim().split('\n');
  assert.equal(lines.length, 1);
  assert.ok(lines[0].startsWith('design-system-render render:'));
  assert.ok(!fs.existsSync(out));
});

test('test_cli_failure_keeps_previous_file', () => {
  const dir = tmp();
  const out = path.join(dir, 'design-system.html');
  fs.writeFileSync(out, 'previous accepted file');
  const r = runCli(['render', '--in', badInputFile(dir), '--out', out]);
  assert.equal(r.status, 2);
  assert.equal(fs.readFileSync(out, 'utf8'), 'previous accepted file');
});

test('test_cli_bad_usage', () => {
  const r = runCli(['draw']);
  assert.equal(r.status, 2);
  assert.ok(r.stderr.startsWith('usage: design-system-render.cjs render'));
  const dir = tmp();
  const r2 = runCli(['render', '--in', path.join(FIX, 'vitality.render-in.json'), '--out', path.join(dir, 'design-system-light.html')]);
  assert.equal(r2.status, 2);
  assert.match(r2.stderr, /--out/);
});

// ---------- Task 5: review render (two palettes) ----------

function reviewInput({ sameAdjustments = false } = {}) {
  const i = validInput();
  const neutral = clone(i.palettes.default);
  const site = clone(i.palettes.default);
  for (const m of ['light', 'dark']) {
    neutral[m].tokens.meta.palette_option = 'neutral';
    site[m].tokens.meta.palette_option = 'site-colour';
    site[m].tokens.colours.primary.hex = '#1D4ED8';
    site[m].tokens.colours.secondary.hex = '#3B5BDB';
    site[m].tokens.colours.accent.hex = '#7048E8';
    if (!sameAdjustments) site[m].adjustments = [...site[m].adjustments, 'primary: site colour kept (#1D4ED8)'];
  }
  i.palettes = { neutral, site_colour: site };
  return i;
}
const renderReview = (i) => R.renderPage(i, { review: true, outPath: OUT_REVIEW, sources: SOURCES });
const NEUTRAL_BASE = ':root:has(#palette-neutral:checked)';
const SITE_BASE = ':root:has(#palette-site-colour:checked)';

test('test_review_two_palette_blocks', () => {
  const { html } = renderReview(reviewInput());
  assert.equal(count(html, '--c-primary:'), 6);
  const neutral = html.slice(html.indexOf(`    ${NEUTRAL_BASE} {`));
  assert.ok(neutral.slice(0, neutral.indexOf('    }')).includes('--c-primary: #39292A;'));
  const site = html.slice(html.indexOf(`    ${SITE_BASE} {`));
  assert.ok(site.slice(0, site.indexOf('    }')).includes('--c-primary: #1D4ED8;'));
  assert.ok(html.includes('.palette-tabs input:checked + label { background: var(--fg); color: var(--bg); border-color: var(--fg); }'));
  assert.equal(count(html, 'id="palette-neutral"'), 1);
  assert.equal(count(html, 'id="palette-site-colour"'), 1);
  assert.ok(html.includes('Option 2 — site colour (primary #1D4ED8)'), 'same hex in both modes stays plain');
});

test('test_review_tab_labels_name_each_modes_primary', () => {
  const darkPrimary = VIT.palettes.default.dark.tokens.colours.primary.hex;
  const { html } = renderReview(reviewInput());
  assert.ok(html.includes(`Option 1 — neutral (primary <span class="mode-light">#39292A</span><span class="mode-dark">${darkPrimary}</span>)`));
  const single = reviewInput();
  single.files_to_write = ['light'];
  for (const k of ['neutral', 'site_colour']) delete single.palettes[k].dark;
  assert.ok(renderReview(single).html.includes('Option 1 — neutral (primary #39292A)'));
});

test('test_review_four_states', () => {
  const { html, modes } = renderReview(reviewInput());
  assert.deepEqual(modes, ['light', 'dark']);
  const darkPrimary = VIT.palettes.default.dark.tokens.colours.primary.hex;
  for (const [base, lightPrimary, dPrimary] of [[NEUTRAL_BASE, '#39292A', darkPrimary], [SITE_BASE, '#1D4ED8', '#1D4ED8']]) {
    const lines = html.split('\n').filter((l) => l.includes('@media') && l.includes(`${base}:`) && l.includes('color-scheme: dark;'));
    assert.equal(lines.length, 2, base);
    assert.ok(lines[0].includes(`{ ${base}:not(:has(#mode-flip:checked)) {`), base);
    assert.ok(lines[1].includes(`{ ${base}:has(#mode-flip:checked) {`), base);
    for (const l of lines) assert.ok(l.includes(`--c-primary: ${dPrimary};`), base);
    const block = html.slice(html.indexOf(`    ${base} {`));
    assert.ok(block.slice(0, block.indexOf('    }')).includes(`--c-primary: ${lightPrimary};`), base);
  }
  assert.equal(count(html, 'id="mode-flip"'), 1);
  for (const m of ['light', 'dark']) assert.equal(tokensBlock(html, m).meta.palette_option, null);
  const dir = tmp();
  const p = path.join(dir, 'render-in.json');
  fs.writeFileSync(p, JSON.stringify(reviewInput()));
  const bad = runCli(['render', '--in', p, '--review', '--out', path.join(dir, 'design-system.html')]);
  assert.equal(bad.status, 2);
  assert.deepEqual(fs.readdirSync(dir), ['render-in.json']);
  const good = runCli(['render', '--in', p, '--review', '--out', path.join(dir, 'review.html')]);
  assert.equal(good.status, 0, good.stderr);
});

test('test_review_tokens_palette_option_null', () => {
  assert.equal(tokensBlock(renderReview(reviewInput()).html).meta.palette_option, null);
});

test('test_review_dual_hex_only_three_rows', () => {
  const swatchList = cutSections(renderReview(reviewInput()).html).COLOUR_SWATCHES;
  assert.equal(count(swatchList, 'class="pal-neutral"'), 6);
  assert.ok(swatchList.includes('<span class="pal-neutral">#39292A</span><span class="pal-site-colour">#1D4ED8</span>'));
});

test('test_review_adjustments_differing_lines_wrapped', () => {
  const adj = cutSections(renderReview(reviewInput()).html).CONTRAST_ADJUSTMENTS;
  assert.ok(adj.startsWith('<span class="mode-light"><span class="pal-neutral">text_muted adjusted'));
  assert.ok(adj.includes('<span class="pal-site-colour">text_muted adjusted from #A7A9BC to #6C6E80 for 4.5:1 vs background and surface; primary: site colour kept (#1D4ED8)</span>'));
});

test('test_review_adjustments_same_line_unwrapped', () => {
  const adj = cutSections(renderReview(reviewInput({ sameAdjustments: true })).html).CONTRAST_ADJUSTMENTS;
  assert.equal(adj, perMode(VIT_SECTIONS.light.CONTRAST_ADJUSTMENTS, VIT_SECTIONS.dark.CONTRAST_ADJUSTMENTS));
});

test('test_review_palettes_differ_only_in_roles', () => {
  const i = reviewInput();
  i.palettes.site_colour.light.tokens.colours.background.hex = '#FAFAFA';
  assert.ok(check(i, { review: true }).some((f) => f.includes('palettes differ outside primary/secondary/accent')));
});

test('test_review_palettes_adjustments_may_differ', () => {
  const i = reviewInput();
  i.palettes.site_colour.light.tokens.colours.primary.source = 'https://x.test/ .btn background-color';
  i.palettes.site_colour.light.tokens.colours.primary.prov = 'extracted';
  assert.deepEqual(check(i, { review: true }), []);
});

test('test_review_still_injects_blocks_once', () => {
  const { html } = renderReview(reviewInput());
  assert.equal(count(html, '<section id="standards"'), 1);
  assert.equal(count(html, '<div class="palette-tabs"'), 1);
});

test('test_final_collapsed_palette_renders', () => {
  const i = reviewInput();
  i.palettes = { site_colour: i.palettes.site_colour };
  const { html } = render(i);
  assert.equal(count(html, '--c-primary:'), 3);
  assert.equal(tokensBlock(html).meta.palette_option, 'site-colour');
  assert.ok(!html.includes('palette-tabs'));
});

// ---------- Final review fixes ----------

test('test_render_reports_unlisted_google_native', () => {
  assert.deepEqual(render(validInput()).unlisted_google_native, []);
  const i = validInput();
  bothModes(i, (t) => {
    Object.assign(t.meta.brand_fonts.families[0], { brand: 'Funnel Mystery', loadable: 'Funnel Mystery', param: 'Funnel+Mystery' });
    t.typography.heading_family.value = "'Funnel Mystery', sans-serif";
  });
  assert.deepEqual(render(i).unlisted_google_native, ['Funnel+Mystery']);
});

test('test_cli_prints_unlisted_google_native', () => {
  const dir = tmp();
  const r = runCli(['render', '--in', path.join(FIX, 'vitality.render-in.json'), '--out', path.join(dir, 'design-system.html')]);
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout).unlisted_google_native, []);
});

for (const [name, extra] of [
  ['script src', '<script src="https://evil.test/a.js"></script>'],
  ['img src', '<img src="https://evil.test/a.png">'],
  ['css url(http', '<p style="background: url(https://evil.test/a.png)">x</p>'],
  ['@import', '<style>@import "https://evil.test/a.css";</style>'],
  ['foreign link', '<link rel="stylesheet" href="https://evil.test/a.css">'],
]) {
  test(`test_render_rejects_external_resource_${name.replace(/\W+/g, '_')}`, () => {
    const sources = { ...SOURCES, standardsHtml: SOURCES.standardsHtml + '\n' + extra + '\n' };
    assert.throws(() => R.renderPage(validInput(), { review: false, outPath: OUT_FINAL, sources }),
      (e) => e instanceof R.InputError && e.message.includes('external resource'));
  });
}

test('test_template_header_names_json_escape', () => {
  assert.ok(TEMPLATE.slice(0, TEMPLATE.indexOf('<!doctype html>')).includes('every < written as \\u003c'));
});

// ---------- Task 6: the template header is the tool's spec ----------

test('test_tool_sentences_in_template_header', () => {
  const header = norm(TEMPLATE.slice(0, TEMPLATE.indexOf('<!doctype html>')));
  assert.ok(Array.isArray(R.EMITTED_SENTENCES) && R.EMITTED_SENTENCES.length >= 15);
  const missing = R.EMITTED_SENTENCES.filter((s) => !header.includes(norm(s)));
  assert.deepEqual(missing, []);
});

test('test_template_header_names_the_tool', () => {
  assert.ok(TEMPLATE.slice(0, TEMPLATE.indexOf('<!doctype html>')).includes('IMPLEMENTED BY: framework/tools/design-system-render.cjs — change both together'));
});

for (const [name, mutate, want, opts] of CASES) {
  test(`test_check_input_${name.replace(/\W+/g, '_')}`, () => {
    const i = validInput();
    mutate(i);
    const failures = check(i, opts || {});
    assert.ok(failures.some((f) => f.includes(want)), `want a failure containing "${want}", got ${JSON.stringify(failures)}`);
  });
}
