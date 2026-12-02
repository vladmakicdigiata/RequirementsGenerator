'use strict';
// Tests for render-completeness-review.cjs. Run: node --test framework/tools/render-completeness-review.test.cjs
// Fixture root: __fixtures__/completeness-review (manifest + 4 consumed sources + 1 skipped row,
// a 2-rule general-rules.md, findings.valid.json). The template is the real repo template,
// found by the tool via __dirname.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const TOOL = path.join(__dirname, 'render-completeness-review.cjs');
const FIX = path.join(__dirname, '__fixtures__', 'completeness-review');
const { loadContext, derive, namesFile, InputError } = require('./render-completeness-review.cjs');

const SENT = '(no mention in consumed corpus)';
const Q_SRA = '(not applicable — disposition resolves via standard rule)';
const Q_OOS = '(not applicable — explicit out-of-scope)';

const ctx = () => loadContext({ root: FIX });
const valid = () => JSON.parse(fs.readFileSync(path.join(FIX, 'findings.valid.json'), 'utf8'));
const gate = (d, n) => d.gates.find(g => g.n === n);
const idOf = (d, index) => d.findings.find(f => f.index === index).id;

function tmpDir() { return fs.mkdtempSync(path.join(os.tmpdir(), 'crr-')); }
function writeJson(dir, name, obj) { const p = path.join(dir, name); fs.writeFileSync(p, JSON.stringify(obj)); return p; }
function cli(args) {
  const r = spawnSync(process.execPath, [TOOL, ...args], { encoding: 'utf8' });
  let out = null;
  try { out = JSON.parse(r.stdout); } catch { /* left null; asserted by caller */ }
  return { code: r.status, out, stdout: r.stdout, stderr: r.stderr };
}

// A Needs-Clarification finding that passes every gate, for synthetic inputs.
function nc(severity, dims = [1]) {
  return { dims, severity, disposition: 'Needs-Clarification', location: 'brief.md',
    evidence: 'Invoices carry a number, a supplier and an amount.', authority: 'BABOK §10.10',
    problem: 'p.', question: 'What does brief.md mean here?' };
}
function sra(dims = [1]) {
  return { dims, severity: 'Minor', disposition: 'Standard-Rule-Applies', location: 'corpus-wide',
    evidence: SENT, authority: 'BABOK §10.43; GR-01', problem: 'p.', question: Q_SRA };
}

// ---------------- Task 1: derive + gates + --check ----------------

test('derive_assigns_ids_by_primary_dim_then_emission', () => {
  const d = derive(valid(), ctx());
  assert.equal(idOf(d, 0), 'COMP-03');
  assert.equal(idOf(d, 1), 'COMP-01');
  assert.equal(idOf(d, 2), 'COMP-02');
});

test('derive_verdict_blocked_needs_elicitation_accepted', () => {
  const c = ctx();
  const base = valid();
  assert.equal(derive(base, c).verdict, 'BLOCKED');
  const noBlocker = valid();
  noBlocker.findings[1].severity = 'Major';
  assert.equal(derive(noBlocker, c).verdict, 'NEEDS-ELICITATION');
  const noNc = valid();
  noNc.findings = noNc.findings.filter(f => f.disposition !== 'Needs-Clarification');
  assert.equal(derive(noNc, c).verdict, 'ACCEPTED-WITH-GAPS');
});

test('triage_caps_at_10_and_excludes_sra_oos_minor', () => {
  const input = valid();
  input.justifications = {};
  input.findings = [
    ...Array.from({ length: 4 }, (_, i) => nc('Blocker', [i + 1])),
    ...Array.from({ length: 9 }, (_, i) => nc('Major', [(i % 10) + 1])),
    nc('Minor', [9]), nc('Minor', [10]),
    sra([2]), sra([3]),
  ];
  const d = derive(input, ctx());
  assert.equal(d.triage.length, 10);
  const blockers = d.findings.filter(f => f.severity === 'Blocker').map(f => f.id).sort();
  assert.deepEqual(d.triage.slice(0, 4), blockers);
  const excluded = d.findings.filter(f => f.severity === 'Minor' || f.disposition !== 'Needs-Clarification').map(f => f.id);
  for (const id of excluded) assert.ok(!d.triage.includes(id), id + ' must not be in triage');
});

test('ids_pad_to_three_digits_at_100', () => {
  const input = valid();
  input.findings = Array.from({ length: 100 }, () => sra([1]));
  const d = derive(input, ctx());
  const ids = d.findings.map(f => f.id).sort();
  assert.equal(ids[0], 'COMP-001');
  assert.equal(ids[99], 'COMP-100');
});

test('gate4_accepts_evidence_from_crlf_source', () => {
  const d = derive(valid(), ctx());
  assert.equal(valid().findings[3].evidence, 'line one\nline two');
  assert.equal(gate(d, 4).pass, true, JSON.stringify(gate(d, 4)));
});

test('gate4_flags_paraphrased_evidence', () => {
  const input = valid();
  input.findings[0].evidence = 'Invoices have a number, a supplier and an amount.';
  const d = derive(input, ctx());
  assert.equal(gate(d, 4).pass, false);
  assert.ok(gate(d, 4).flagged.includes(idOf(d, 0)));
});

test('gate4_flags_evidence_over_five_lines', () => {
  const input = valid();
  input.findings[0].evidence = 'Step one: import the file.\nStep two: validate rows.\nStep three: flag errors.\nStep four: route to approver.\nStep five: approve.\nStep six: archive.';
  const d = derive(input, ctx());
  assert.equal(gate(d, 4).pass, false);
  assert.ok(gate(d, 4).flagged.includes(idOf(d, 0)));
});

test('gate12_flags_unknown_rule', () => {
  const input = valid();
  input.findings[2].authority = 'IEEE 29148 §5.2.4 item 1; GR-99';
  const d = derive(input, ctx());
  assert.equal(gate(d, 12).pass, false);
  assert.ok(gate(d, 12).flagged.includes(idOf(d, 2)));
});

test('gate8_requires_three_sentences_and_a_filename', () => {
  const c = ctx();
  const twoSentences = valid();
  twoSentences.justifications['2'] = 'Scope is covered in brief.md. Nothing is missing.';
  assert.equal(gate(derive(twoSentences, c), 8).pass, false);
  const noFilename = valid();
  noFilename.justifications['2'] = 'Scope is covered. The inclusion list is explicit. Nothing is missing.';
  assert.equal(gate(derive(noFilename, c), 8).pass, false);
  assert.equal(gate(derive(valid(), c), 8).pass, true);
});

test('justification_on_dimension_with_findings_is_input_error', () => {
  const input = valid();
  input.justifications['3'] = 'Covered in brief.md. Fields are listed. Nothing else is missing.';
  assert.throws(() => derive(input, ctx()), InputError);
});

test('missing_coverage_cell_is_input_error', () => {
  const input = valid();
  delete input.coverage['5']['api.yaml'];
  assert.throws(() => derive(input, ctx()), InputError);
  const dir = tmpDir();
  const r = cli(['--root', FIX, '--findings', writeJson(dir, 'f.json', input), '--out', path.join(dir, 'o.html'), '--check']);
  assert.equal(r.code, 1, r.stdout + r.stderr);
  assert.equal(r.out.ok, false);
  assert.ok(r.out.error);
});

test('cli_check_prints_json_and_writes_nothing', () => {
  const dir = tmpDir();
  const out = path.join(dir, 'o.html');
  const r = cli(['--root', FIX, '--findings', path.join(FIX, 'findings.valid.json'), '--out', out, '--check']);
  assert.equal(r.code, 0, r.stdout + r.stderr);
  assert.equal(r.out.ok, true);
  assert.equal(r.out.mode, 'check');
  assert.equal(r.out.verdict, 'BLOCKED');
  assert.equal(r.out.gates.length, 12);
  assert.ok(!fs.existsSync(out));
});

test('namesFile_matches_whole_filenames_only', () => {
  assert.equal(namesFile('See auth-api.yaml?', 'api.yaml'), false);
  assert.equal(namesFile('See auth-api.yaml?', 'auth-api.yaml'), true);
  assert.equal(namesFile('In `api.yaml`, which?', 'api.yaml'), true);
  assert.equal(namesFile('per documentation/api.yaml.', 'api.yaml'), true);
  assert.equal(namesFile('api.yaml.bak', 'api.yaml'), false);
});

// ---------------- Task 2: render + structure checks + write ----------------

const { render } = require('./render-completeness-review.cjs');
const NOW = new Date('2026-11-06T12:00:00.000Z');
const renderValid = (input = valid(), opts = {}) => {
  const c = ctx();
  return render(input, derive(input, c), c, { now: NOW, override: false, ...opts });
};
const sha = p => require('node:crypto').createHash('sha256').update(fs.readFileSync(p)).digest('hex');
const elicitationGroups = html => html.split('<div class="elicitation-group">').slice(1)
  .map(g => ({ file: (g.match(/<h3>Questions for stakeholders of <code>([^<]*)<\/code><\/h3>/) || [])[1], body: g.split('</div>')[0] }));

test('render_writes_html_and_reports_sha', () => {
  const dir = tmpDir();
  const out = path.join(dir, 'nested', 'completeness-review.html');
  const r = cli(['--root', FIX, '--findings', path.join(FIX, 'findings.valid.json'), '--out', out]);
  assert.equal(r.code, 0, r.stdout + r.stderr);
  assert.equal(r.out.mode, 'render');
  assert.ok(fs.existsSync(out));
  assert.equal(sha(out), r.out.written.sha256);
  assert.equal(fs.statSync(out).size, r.out.written.bytes);
  assert.ok(r.out.written.bytes > 5000);
});

test('render_output_passes_structure_checks', () => {
  const { html, structure } = renderValid();
  for (const s of structure) assert.equal(s.pass, true, s.check);
  assert.ok(html.startsWith('<!doctype html>'));
  assert.ok(!html.includes('\r'));
  assert.ok(html.includes('class="verdict-BLOCKED') || html.includes('verdict-BLOCKED'));
  assert.ok(html.includes('(unset)'));
  assert.ok(html.includes(NOW.toISOString()));
});

test('render_escapes_braces_and_markup_in_evidence', () => {
  const input = valid();
  input.findings[0].evidence = 'The template shows <b>{{x}}</b> in the header.';
  const c = ctx();
  const d = derive(input, c);
  assert.equal(d.gates.find(g => g.n === 4).pass, true);
  const { html, structure } = render(input, d, c, { now: NOW, override: false });
  assert.ok(html.includes('&lt;b&gt;&#123;&#123;x&#125;&#125;&lt;/b&gt;'));
  assert.ok(!html.includes('{{'));
  for (const s of structure) assert.equal(s.pass, true, s.check);
});

test('elicitation_grouping_matches_whole_filenames_only', () => {
  const input = valid();
  // An NC finding located at api.yaml, so an api.yaml group exists to be wrongly joined.
  input.findings.push({ dims: [3], severity: 'Minor', disposition: 'Needs-Clarification', location: 'api.yaml',
    evidence: 'title: Core API', authority: 'Volere §7', problem: 'p.', question: 'Which fields does api.yaml return?' });
  const c = ctx();
  const d = derive(input, c);
  const corpusWideId = idOf(d, 1); // question names only auth-api.yaml
  const groups = elicitationGroups(render(input, d, c, { now: NOW, override: false }).html);
  const auth = groups.find(g => g.file === 'auth-api.yaml');
  const api = groups.find(g => g.file === 'api.yaml');
  assert.ok(auth && auth.body.includes(corpusWideId));
  assert.ok(api, 'api.yaml group exists');
  assert.ok(!api.body.includes(corpusWideId));
});

test('zero_findings_renders_all_justifications', () => {
  const input = valid();
  input.findings = [];
  for (const d of [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]) {
    input.justifications[String(d)] = `Dimension ${d} is covered in brief.md. The approval route is stated there. No gap remains on this dimension.`;
  }
  const c = ctx();
  const der = derive(input, c);
  assert.equal(der.verdict, 'ACCEPTED-WITH-GAPS');
  assert.ok(der.gates.every(g => g.pass), JSON.stringify(der.gates.filter(g => !g.pass)));
  const { html, structure } = render(input, der, c, { now: NOW, override: false });
  assert.ok(html.includes('<p class="triage-empty">No findings — every dimension carries a non-empty Justification block below.</p>'));
  assert.equal((html.match(/class="justification"/g) || []).length, 10);
  assert.ok(html.includes('No stakeholder questions to send.'));
  for (const s of structure) assert.equal(s.pass, true, s.check);
});

test('failing_gate_blocks_write_unless_override', () => {
  const input = valid();
  input.findings[0].evidence = 'A paraphrase that is not in brief.md.';
  const dir = tmpDir();
  const f = writeJson(dir, 'f.json', input);
  const out = path.join(dir, 'o.html');
  const blocked = cli(['--root', FIX, '--findings', f, '--out', out]);
  assert.equal(blocked.code, 2, blocked.stdout + blocked.stderr);
  assert.ok(!fs.existsSync(out));
  const forced = cli(['--root', FIX, '--findings', f, '--out', out, '--override']);
  assert.equal(forced.code, 0, forced.stdout + forced.stderr);
  assert.ok(fs.existsSync(out));
  const html = fs.readFileSync(out, 'utf8');
  const log = html.split('<h4>Override log</h4>')[1].split('<h4>')[0];
  assert.match(log, /Gate 4/);
});

test('render_requires_plain_summary', () => {
  const input = valid();
  input.plain_summary = '   ';
  const dir = tmpDir();
  const r = cli(['--root', FIX, '--findings', writeJson(dir, 'f.json', input), '--out', path.join(dir, 'o.html')]);
  assert.equal(r.code, 1, r.stdout + r.stderr);
  assert.equal(r.out.ok, false);
  // --check does not need the summary
  const c2 = cli(['--root', FIX, '--findings', writeJson(dir, 'g.json', input), '--out', path.join(dir, 'o.html'), '--check']);
  assert.equal(c2.code, 0, c2.stdout + c2.stderr);
});

// ---------------- Final-review fixes ----------------

test('bad_dims_are_input_errors_not_override_dead_ends', () => {
  for (const dims of [[11], [], 3, [0], [1.5], null]) {
    const input = valid();
    input.findings[3].dims = dims; // dim 4 has no justification, so no other error fires
    assert.throws(() => derive(input, ctx()), InputError, JSON.stringify(dims));
  }
  // unsorted / duplicate dims stay a gate-2 failure, which renders under --override
  const input = valid();
  input.findings[1].dims = [3, 1];
  const dir = tmpDir();
  const r = cli(['--root', FIX, '--findings', writeJson(dir, 'f.json', input), '--out', path.join(dir, 'o.html'), '--override']);
  assert.equal(r.code, 0, r.stdout + r.stderr);
  assert.equal(r.out.gates.find(g => g.n === 2).pass, false);
});

test('malformed_finding_entries_are_input_errors', () => {
  const cases = [
    i => { i.findings[0] = null; },
    i => { i.findings[0].location = 42; },
    i => { i.findings[0].location = 'constructor'; },
  ];
  for (const mutate of cases) {
    const input = valid();
    mutate(input);
    let err;
    try { const d = derive(input, ctx()); assert.equal(d.gates.find(g => g.n === 5).pass, false); continue; } catch (e) { err = e; }
    assert.ok(err instanceof InputError, String(err));
  }
  const input = valid();
  input.findings[0] = null;
  const dir = tmpDir();
  const r = cli(['--root', FIX, '--findings', writeJson(dir, 'f.json', input), '--out', path.join(dir, 'o.html'), '--check']);
  assert.equal(r.code, 1);
  assert.match(r.out.error, /^InputError:/);
});

test('environment_errors_are_not_labelled_input_error', () => {
  const dir = tmpDir();
  const r = cli(['--root', dir, '--findings', path.join(FIX, 'findings.valid.json'), '--out', path.join(dir, 'o.html'), '--check']);
  assert.equal(r.code, 1);
  assert.doesNotMatch(r.out.error, /^InputError:/);
});

test('escaped_unquoted_url_in_text_does_not_fail_structure', () => {
  const input = valid();
  input.findings[0].problem = 'The brief embeds <img src=https://cdn.example.com/x.png> and href=http://example.com links.';
  const { structure } = renderValid(input);
  for (const s of structure) assert.equal(s.pass, true, s.check);
});
