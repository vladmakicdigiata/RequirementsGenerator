#!/usr/bin/env node
'use strict';
// render-completeness-review.cjs — deterministic renderer + quality-gate checker for the
// /review-inputs completeness-review artefact.
//
// The reviewer agent (framework/agents/reviews-inputs/completeness-reviewer.md) keeps every
// judgement — dimension sweeps, consolidation, dispositions, severities, elicitation questions,
// coverage cells, justifications, the plain summary — and writes them to a transient findings
// JSON. This tool does every deterministic step: manifest fingerprint, corpus load, ID
// assignment, counts, verdict, triage, the 12 quality gates (completeness-reviewer.md Step 17e),
// HTML rendering into framework/assets/reviews-inputs/template-completeness.html, the
// structure checks, and the write. It never assigns severity, disposition, coverage or wording.
//
// Usage:
//   node framework/tools/render-completeness-review.cjs [--root <dir>] [--findings <path>]
//        [--out <path>] [--check] [--override]
// stdout: exactly one JSON object
//   { ok, mode, verdict, counts, ids, triage, gates, structure?, written?, error? }
// exit: 0 ok · 2 a gate or structure check failed (nothing written unless --override)
//       · 1 InputError / missing file / bad JSON
//
// Co-edit rule: the block schemas live in the template's leading comment; this tool
// implements them. Change both together (docs/maintenance.md).
// Dependency-free CommonJS.

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const SCHEMA_TAG = 'completeness-findings/1';
const SENTINEL = '(no mention in consumed corpus)';
const Q_SRA = '(not applicable — disposition resolves via standard rule)';
const Q_OOS = '(not applicable — explicit out-of-scope)';
const SEVERITIES = ['Blocker', 'Major', 'Minor'];
const DISPOSITIONS = ['Needs-Clarification', 'Standard-Rule-Applies', 'Out-of-Scope'];
const CELL_TOKENS = ['COVERED', 'PARTIAL', 'ABSENT', 'OUT-OF-SCOPE-EXPLICIT'];
const CANONICAL = ['IEEE 29148', 'IEEE 830', 'Volere', 'BABOK', 'Wiegers', 'INCOSE', 'ISO 25010', 'ISO/IEC 25010'];
const DIMS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
const DEFAULT_TEMPLATE = path.resolve(__dirname, '..', 'assets', 'reviews-inputs', 'template-completeness.html');

// Gate labels — numbering and wording per completeness-reviewer.md Step 17e.
const GATE_LABELS = {
  1: 'Every finding has all 9 schema fields populated',
  2: "Every finding's Dimension(s) is one integer 1–10 or a sorted-distinct list of ≥2 integers in [1, 10]",
  3: "Every finding's Severity is exactly one of Blocker | Major | Minor",
  4: "Every finding's Evidence is either the literal sentinel (no mention in consumed corpus) or a verbatim quote of ≤5 lines that is a substring of its Location source — or, for a corpus-wide Location, of any one consumed source",
  5: "Every finding's Location is corpus-wide or a consumed-source filename",
  6: "Every finding's Disposition is exactly one of Needs-Clarification | Standard-Rule-Applies | Out-of-Scope",
  7: "Every finding's Authority contains at least one canonical authority reference",
  8: 'Every dimension reports ≥1 finding or a ≥3-sentence Justification naming a consumed filename',
  9: 'The Findings Table row count equals the sum of per-primary-dimension finding counts',
  10: 'MANIFEST_FINGERPRINT equals the manifest SHA-256; every Source-roster sha256[:8] matches its manifest row',
  11: "Every finding's Elicitation field matches its Disposition contract",
  12: 'Every Standard-Rule-Applies finding cites ≥1 GR-NN id, and every cited id exists in general-rules.md',
};

class InputError extends Error {
  constructor(message) { super(message); this.name = 'InputError'; }
}

const lf = s => s.replace(/\r\n/g, '\n');
const sha256 = buf => crypto.createHash('sha256').update(buf).digest('hex');
const escRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Whole-filename match: `api.yaml` does not match inside `auth-api.yaml` or `api.yaml.bak`,
// but does match in `documentation/api.yaml`, `` `api.yaml` `` and at a sentence end.
function namesFile(text, filename) {
  return new RegExp('(?<![\\w.-])' + escRe(filename) + '(?![\\w-]|\\.\\w)').test(String(text));
}

function loadContext({ root, templatePath = DEFAULT_TEMPLATE, rulesPath } = {}) {
  const manifestPath = path.join(root, 'generated-docs', 'requirements', 'source-manifest.json');
  const manifestBytes = fs.readFileSync(manifestPath);
  let manifest;
  try { manifest = JSON.parse(manifestBytes.toString('utf8')); } catch (e) {
    throw new InputError('source-manifest.json is not valid JSON: ' + e.message);
  }
  if (!manifest || !Array.isArray(manifest.rows)) throw new InputError('source-manifest.json has no rows array');
  const corpus = [];
  const skipped = [];
  for (const r of manifest.rows) {
    if (r.tier === 'Unsupported') { skipped.push({ filename: r.filename, reason: r.conversions_applied }); continue; }
    const rel = r.converted_sibling != null ? r.converted_sibling : r.original_path;
    corpus.push({ filename: r.filename, tier: r.tier, sha256: r.sha256, text: lf(fs.readFileSync(path.join(root, rel), 'utf8')) });
  }
  const rulesText = fs.readFileSync(rulesPath || path.join(root, 'framework', 'shared', 'general-rules.md'), 'utf8');
  const ruleIds = new Set([...rulesText.matchAll(/^## (GR-\d+)/gm)].map(m => m[1]));
  const target = manifest.target === 'prototype' || manifest.target === 'application' ? manifest.target : null;
  return {
    fingerprint: sha256(manifestBytes), target, corpus, skipped,
    template: lf(fs.readFileSync(templatePath, 'utf8')), ruleIds,
  };
}

function validateContract(input, ctx) {
  if (!input || typeof input !== 'object') throw new InputError('findings JSON is not an object');
  if (input.schema !== SCHEMA_TAG) throw new InputError(`schema must be "${SCHEMA_TAG}", got ${JSON.stringify(input.schema)}`);
  if (!Array.isArray(input.findings)) throw new InputError('findings must be an array');
  const files = ctx.corpus.map(c => c.filename);
  const cov = input.coverage || {};
  for (const d of DIMS) {
    const row = cov[String(d)];
    if (!row || typeof row !== 'object') throw new InputError(`coverage["${d}"] is missing`);
    for (const fn of files) {
      if (!(fn in row)) throw new InputError(`coverage["${d}"]["${fn}"] is missing`);
      if (!CELL_TOKENS.includes(row[fn])) throw new InputError(`coverage["${d}"]["${fn}"] has unknown token ${JSON.stringify(row[fn])}`);
    }
    for (const fn of Object.keys(row)) {
      if (!files.includes(fn)) throw new InputError(`coverage["${d}"] names "${fn}", which is not a consumed source`);
    }
  }
  // Per-finding shape. A finding whose dims cannot place it in a dimension section, or whose
  // location is not a string, cannot be rendered even under --override, so these are
  // contract errors (exit 1, the reviewer fixes the JSON), not gate failures.
  input.findings.forEach((f, i) => {
    if (!f || typeof f !== 'object' || Array.isArray(f)) throw new InputError(`findings[${i}] is not an object`);
    if (!Array.isArray(f.dims) || !f.dims.length || !f.dims.every(d => Number.isInteger(d) && d >= 1 && d <= 10)) {
      throw new InputError(`findings[${i}].dims must be a non-empty array of integers 1–10, got ${JSON.stringify(f.dims)}`);
    }
    if (typeof f.location !== 'string') throw new InputError(`findings[${i}].location must be a string`);
  });
  const primaries = new Set(input.findings.map(f => Math.min(...f.dims)));
  for (const k of Object.keys(input.justifications || {})) {
    if (primaries.has(Number(k))) throw new InputError(`justifications["${k}"] given for a dimension that has findings (Variant A/B is never both)`);
  }
}

function derive(input, ctx) {
  validateContract(input, ctx);
  const files = ctx.corpus.map(c => c.filename);
  const textOf = Object.fromEntries(ctx.corpus.map(c => [c.filename, c.text]));
  const just = input.justifications || {};

  const findings = input.findings.map((f, index) => ({
    ...f, index, primary: Array.isArray(f.dims) && f.dims.length ? Math.min(...f.dims) : 0,
  }));
  const byId = [...findings].sort((a, b) => a.primary - b.primary || a.index - b.index);
  const pad = findings.length >= 100 ? 3 : 2;
  byId.forEach((f, i) => { f.id = 'COMP-' + String(i + 1).padStart(pad, '0'); });

  const count = (k, v) => findings.filter(f => f[k] === v).length;
  const counts = {
    total: findings.length,
    blocker: count('severity', 'Blocker'), major: count('severity', 'Major'), minor: count('severity', 'Minor'),
    nc: count('disposition', 'Needs-Clarification'), sra: count('disposition', 'Standard-Rule-Applies'), oos: count('disposition', 'Out-of-Scope'),
  };
  const isNc = f => f.disposition === 'Needs-Clarification';
  const blockerNc = byId.filter(f => f.severity === 'Blocker' && isNc(f));
  const verdict = blockerNc.length ? 'BLOCKED' : counts.nc ? 'NEEDS-ELICITATION' : 'ACCEPTED-WITH-GAPS';
  const majorNc = byId.filter(f => f.severity === 'Major' && isNc(f)); // byId order = (primary, ID)
  const triage = [...blockerNc, ...majorNc].slice(0, 10).map(f => f.id);

  const gates = [];
  const gate = (n, flagged) => gates.push({ n, label: GATE_LABELS[n], pass: flagged.length === 0, flagged });
  const filled = v => typeof v === 'string' ? v.trim() !== '' : v != null;
  const ids = list => list.map(f => f.id);

  gate(1, ids(findings.filter(f => !['dims', 'severity', 'disposition', 'location', 'evidence', 'authority', 'problem', 'question'].every(k => filled(f[k])) || !Array.isArray(f.dims) || !f.dims.length)));
  gate(2, ids(findings.filter(f => !(Array.isArray(f.dims) && f.dims.length >= 1
    && f.dims.every(d => Number.isInteger(d) && d >= 1 && d <= 10)
    && f.dims.every((d, i) => i === 0 || d > f.dims[i - 1])))));
  gate(3, ids(findings.filter(f => !SEVERITIES.includes(f.severity))));
  gate(4, ids(findings.filter(f => {
    if (f.evidence === SENTINEL) return false;
    if (typeof f.evidence !== 'string') return true;
    const ev = lf(f.evidence);
    if (ev.split('\n').length > 5) return true;
    if (f.location === 'corpus-wide') return !files.some(fn => textOf[fn].includes(ev));
    return !(Object.hasOwn(textOf, f.location) && textOf[f.location].includes(ev));
  })));
  gate(5, ids(findings.filter(f => !(f.location === 'corpus-wide' || files.includes(f.location)))));
  gate(6, ids(findings.filter(f => !DISPOSITIONS.includes(f.disposition))));
  gate(7, ids(findings.filter(f => !CANONICAL.some(c => String(f.authority || '').includes(c)))));
  const primCount = d => findings.filter(f => f.primary === d).length;
  gate(8, DIMS.filter(d => {
    if (primCount(d) > 0) return false;
    const j = just[String(d)];
    if (typeof j !== 'string') return true;
    const sentences = (j.match(/[.!?](\s|$)/g) || []).length;
    return sentences < 3 || !files.some(fn => namesFile(j, fn));
  }).map(d => 'Dim ' + d));
  const sum = DIMS.reduce((a, d) => a + primCount(d), 0);
  gate(9, sum === findings.length ? [] : [`sum ${sum} vs ${findings.length}`]);
  gate(10, [
    ...(/^[0-9a-f]{64}$/.test(ctx.fingerprint) ? [] : ['fingerprint']),
    ...ctx.corpus.filter(c => !/^[0-9a-f]{8}/.test(String(c.sha256 || ''))).map(c => c.filename),
  ]);
  gate(11, ids(findings.filter(f => {
    const q = String(f.question || '');
    if (f.disposition === 'Needs-Clarification') {
      if (!q.trim().endsWith('?') || q === Q_SRA || q === Q_OOS) return true;
      return f.location === 'corpus-wide' ? !files.some(fn => namesFile(q, fn)) : !namesFile(q, f.location);
    }
    if (f.disposition === 'Standard-Rule-Applies') return q !== Q_SRA;
    if (f.disposition === 'Out-of-Scope') return q !== Q_OOS;
    return false; // an unknown disposition is gate 6's finding
  })));
  gate(12, ids(findings.filter(f => f.disposition === 'Standard-Rule-Applies').filter(f => {
    const cited = String(f.authority || '').match(/GR-\d+/g) || [];
    return cited.length === 0 || !cited.every(id => ctx.ruleIds.has(id));
  })));

  return { findings, counts, verdict, triage, gates };
}

// ---------------- Render ----------------

const REVIEWER_IDENTITY = 'Completeness Review (IEEE 29148 / IEEE 830 / Volere / BABOK / Wiegers / INCOSE, ten-dimension, inputs-side)';
const DIM_NAMES = ['', 'Stakeholder & Role Coverage', 'Scope Boundaries', 'Data Entities & Attributes',
  'Functional Workflows', 'Non-Functional Requirements', 'Business Rules & Decision Logic',
  'Acceptance Criteria & Success Metrics', 'Integrations & External Dependencies',
  'Constraints, Assumptions & Open Issues', 'Glossary, Terminology & Naming Consistency'];
const CHIP_COV = {
  COVERED: '<span class="chip cov-Covered">Covered</span>',
  PARTIAL: '<span class="chip cov-Partial">Partial</span>',
  ABSENT: '<span class="chip cov-Absent">Absent</span>',
  'OUT-OF-SCOPE-EXPLICIT': '<span class="chip cov-Out-of-scope-explicit">Out-of-scope</span>',
};
const TRIAGE_NO_NC = '<p class="triage-empty">No stakeholder questions — every finding is rule-resolved or out-of-scope.</p>';
const TRIAGE_NO_FINDINGS = '<p class="triage-empty">No findings — every dimension carries a non-empty Justification block below.</p>';
const NULL_TARGET_NOTE = ' · Manifest target is unset; prototype-scope domain-default filter was not applied — all dimensions evaluated under application-build semantics.';

// Escapes the five HTML characters plus braces, so no substituted value can ever
// read as a {{placeholder}} (renders identically).
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;').replace(/\{/g, '&#123;').replace(/\}/g, '&#125;');
const dimStr = f => '[' + (Array.isArray(f.dims) ? f.dims.join(', ') : '') + ']';
const sevChip = s => `<span class="chip severity-${esc(s)}">${esc(s)}</span>`;
const dispChip = d => `<span class="chip disposition-${esc(d)}">${esc(d)}</span>`;
const idLink = id => `<a href="#${id}"><code>${id}</code></a>`;

function render(input, derived, ctx, { now = new Date(), override = false } = {}) {
  const { findings, counts, verdict, triage, gates } = derived;
  const files = ctx.corpus.map(c => c.filename);
  const cov = input.coverage;
  const just = input.justifications || {};
  const byId = [...findings].sort((a, b) => a.primary - b.primary || a.index - b.index);
  const findById = Object.fromEntries(findings.map(f => [f.id, f]));
  const isNc = f => f.disposition === 'Needs-Clarification';

  // COVERAGE MATRIX
  const coverage = '<table class="coverage-matrix">\n<caption>Per-source coverage across the ten completeness dimensions. Cell values: Covered / Partial / Absent / Out-of-scope-explicit.</caption>\n'
    + '<thead><tr><th scope="col">Dimension</th>' + files.map(fn => `<th scope="col"><code>${esc(fn)}</code></th>`).join('') + '</tr></thead>\n<tbody>\n'
    + DIMS.map(d => `<tr><th scope="row">${esc(d + '. ' + DIM_NAMES[d])}</th>` + files.map(fn => `<td>${CHIP_COV[cov[String(d)][fn]]}</td>`).join('') + '</tr>').join('\n')
    + '\n</tbody>\n</table>';

  // TRIAGE
  const triageBlock = findings.length === 0 ? TRIAGE_NO_FINDINGS : counts.nc === 0 ? TRIAGE_NO_NC
    : '<table class="triage-table">\n<caption>Top issues to address first — every Blocker + Needs-Clarification, then Major + Needs-Clarification, capped at 10. Standard-Rule-Applies / Out-of-Scope / Minor findings are never listed here.</caption>\n'
      + '<thead><tr><th>Rank</th><th>ID</th><th>Severity</th><th>Dim(s)</th><th>Location</th><th>Problem</th></tr></thead>\n<tbody>\n'
      + triage.map((id, i) => { const f = findById[id]; return `<tr class="severity-${esc(f.severity)}"><td>${i + 1}</td><td>${idLink(id)}</td><td>${sevChip(f.severity)}</td><td>${dimStr(f)}</td><td>${esc(f.location)}</td><td>${esc(f.problem)}</td></tr>`; }).join('\n')
      + '\n</tbody>\n</table>';

  // FINDINGS TABLE (tbody rows only)
  const sevRank = s => { const i = SEVERITIES.indexOf(s); return i < 0 ? SEVERITIES.length : i; };
  const findingsTable = [...findings].sort((a, b) => sevRank(a.severity) - sevRank(b.severity) || a.primary - b.primary || a.id.localeCompare(b.id))
    .map(f => `<tr class="finding-row severity-${esc(f.severity)} disposition-${esc(f.disposition)}"><td>${idLink(f.id)}</td><td>${dimStr(f)}</td><td>${sevChip(f.severity)}</td><td>${dispChip(f.disposition)}</td><td>${esc(f.location)}</td><td>${esc(f.problem)}</td></tr>`)
    .join('\n');

  // DIMENSION BLOCKS (Variant A / Variant B)
  const evidenceHtml = f => f.evidence === SENTINEL
    ? `<blockquote class="evidence sentinel"><em>${SENTINEL}</em></blockquote>`
    : `<blockquote class="evidence"><pre>${esc(lf(String(f.evidence)))}</pre></blockquote>`;
  const article = f => `<article class="finding severity-${esc(f.severity)} disposition-${esc(f.disposition)}" id="${f.id}">
<h4><code>${f.id}</code> — ${sevChip(f.severity)} · ${dispChip(f.disposition)} · ${esc(f.problem)}</h4>
<dl class="finding-fields">
<dt>Dimensions</dt><dd><code>${dimStr(f)}</code></dd>
<dt>Location</dt><dd><code>${esc(f.location)}</code></dd>
<dt>Evidence</dt><dd>${evidenceHtml(f)}</dd>
<dt>Authority</dt><dd>${esc(f.authority)}</dd>
<dt>Problem</dt><dd>${esc(f.problem)}</dd>
<dt>Elicitation question</dt><dd>${esc(f.question)}</dd>
</dl>
</article>`;
  const dimBlock = d => {
    const list = byId.filter(f => f.primary === d);
    if (list.length) return '<div class="findings-list">\n<h3 class="findings-list-header">Findings</h3>\n' + list.map(article).join('\n') + '\n</div>';
    return `<div class="justification">\n<h3>Justification (zero findings on this dimension)</h3>\n<p>${esc(just[String(d)] || '')}</p>\n</div>`;
  };

  // ELICITATION QUESTIONS
  let elicitation = '';
  for (const fn of files) {
    const qs = byId.filter(f => isNc(f) && (f.location === fn || (f.location === 'corpus-wide' && namesFile(f.question, fn))));
    if (!qs.length) continue;
    elicitation += `<div class="elicitation-group">\n<h3>Questions for stakeholders of <code>${esc(fn)}</code></h3>\n<ol class="elicitation-list">\n`
      + qs.map(f => `<li>${esc(f.question)} <span class="elicit-id">(<code>${f.id}</code>)</span></li>`).join('\n') + '\n</ol>\n</div>\n';
  }
  if (!elicitation) elicitation = '<p class="elicitation-empty">No stakeholder questions to send.</p>';

  // SOURCE ROSTER
  const tally = (fn, t) => DIMS.filter(d => cov[String(d)][fn] === t).length;
  const roster = '<h3>Consumed</h3>\n<table class="source-roster-consumed">\n<thead><tr><th>filename</th><th>tier</th><th>sha256</th><th>dimensions-covered</th><th>dimensions-partial</th><th>dimensions-absent</th></tr></thead>\n<tbody>\n'
    + ctx.corpus.map(c => `<tr><td><code>${esc(c.filename)}</code></td><td>${esc(c.tier)}</td><td><code>${esc(String(c.sha256).slice(0, 8))}</code></td><td>${tally(c.filename, 'COVERED')}</td><td>${tally(c.filename, 'PARTIAL')}</td><td>${tally(c.filename, 'ABSENT')}</td></tr>`).join('\n')
    + '\n</tbody>\n</table>\n<h3>Skipped</h3>\n'
    + (ctx.skipped.length
      ? '<table class="source-roster-skipped">\n<thead><tr><th>filename</th><th>reason</th></tr></thead>\n<tbody>\n' + ctx.skipped.map(s => `<tr><td><code>${esc(s.filename)}</code></td><td>${esc(s.reason)}</td></tr>`).join('\n') + '\n</tbody>\n</table>'
      : '<p><em>(no sources skipped this run)</em></p>');

  // DIAGNOSTICS
  const cited = [...new Set(findings.filter(f => f.disposition === 'Standard-Rule-Applies').flatMap(f => String(f.authority).match(/GR-\d+/g) || []))].sort();
  const passNote = n => ({
    4: 'Every quoted Evidence is a verbatim substring (≤5 lines) of its source; sentinels otherwise.',
    8: `${DIMS.filter(d => !findings.some(f => f.primary === d)).length} dimension(s) carry a Justification block; the rest carry findings.`,
    10: `Fingerprint ${ctx.fingerprint.slice(0, 12)}… computed by the tool at render time; roster sha256[:8] match the manifest.`,
    12: cited.length ? `Cited: ${cited.join(', ')} — all exist in general-rules.md.` : 'No Standard-Rule-Applies findings.',
  })[n] || '—';
  const sorted = list => [...new Set(list)].sort((a, b) => a - b);
  const dimsWithJust = fn => DIMS.filter(d => typeof just[String(d)] === 'string' && !findings.some(f => f.primary === d) && namesFile(just[String(d)], fn));
  const mapRow = (label, tier, list, justDims) => `<tr><td><code>${esc(label)}</code></td><td>${esc(tier)}</td><td>${list.length}</td><td>${sorted(list.map(f => f.primary)).join(', ') || '—'}</td><td>${justDims.join(', ') || '—'}</td></tr>`;
  const failing = gates.filter(g => !g.pass);
  const overrideLog = override && failing.length
    ? 'Override invoked by the consultant; known gate violations: ' + failing.map(g => `Gate ${g.n}: ${g.flagged.join(', ')}`).join(' · ') + '.'
    : 'All quality gates passed; no override invoked.';
  const diagnostics = '<details class="diagnostics-toggle">\n<summary>Show / hide diagnostics</summary>\n<h4>Quality gates</h4>\n<table class="diagnostics-gates">\n<thead><tr><th>Gate</th><th>Result</th><th>Notes</th></tr></thead>\n<tbody>\n'
    + gates.map(g => `<tr class="gate-${g.pass ? 'pass' : 'fail'}"><td>${g.n}. ${esc(g.label)}</td><td><span class="chip gate-${g.pass ? 'pass' : 'fail'}">${g.pass ? 'PASS' : 'FAIL'}</span></td><td>${esc(g.pass ? passNote(g.n) : 'Flagged: ' + g.flagged.join(', '))}</td></tr>`).join('\n')
    + '\n</tbody>\n</table>\n<h4>Coverage map (per consumed filename)</h4>\n<table class="coverage-map">\n<thead><tr><th>filename</th><th>tier</th><th>finding-count</th><th>dimensions-with-findings</th><th>dimensions-with-justification</th></tr></thead>\n<tbody>\n'
    + ctx.corpus.map(c => mapRow(c.filename, c.tier, findings.filter(f => f.location === c.filename), dimsWithJust(c.filename))).join('\n')
    + '\n' + mapRow('corpus-wide', '—', findings.filter(f => f.location === 'corpus-wide'), [])
    + '\n</tbody>\n</table>\n<h4>Disposition breakdown (per dimension)</h4>\n<table class="disposition-breakdown">\n<thead><tr><th>Dim</th><th>Needs-Clarification</th><th>Standard-Rule-Applies</th><th>Out-of-Scope</th></tr></thead>\n<tbody>\n'
    + DIMS.map(d => { const l = findings.filter(f => f.primary === d); return `<tr><td>${esc(d + '. ' + DIM_NAMES[d])}</td>` + DISPOSITIONS.map(x => `<td>${l.filter(f => f.disposition === x).length}</td>`).join('') + '</tr>'; }).join('\n')
    + `\n</tbody>\n</table>\n<h4>Override log</h4>\n<p>${esc(overrideLog)}</p>\n<h4>Run history</h4>\n<p>Full overwrite per run; no carried-over findings.${ctx.target == null ? esc(NULL_TARGET_NOTE) : ''}</p>\n</details>`;

  const subs = {
    PLAIN_SUMMARY: esc(input.plain_summary || ''), TITLE: esc(input.title || ''),
    DOMAIN: esc(input.domain || '(not declared in inputs)'), GENERATED_AT: now.toISOString(),
    MANIFEST_FINGERPRINT: ctx.fingerprint, TARGET: ctx.target == null ? '(unset)' : esc(ctx.target),
    REVIEWER_IDENTITY: esc(REVIEWER_IDENTITY),
    SOURCES_CONSUMED_COUNT: ctx.corpus.length, SOURCES_SKIPPED_COUNT: ctx.skipped.length,
    TOTAL_FINDINGS: counts.total, BLOCKER_COUNT: counts.blocker, MAJOR_COUNT: counts.major, MINOR_COUNT: counts.minor,
    NC_COUNT: counts.nc, SRA_COUNT: counts.sra, OOS_COUNT: counts.oos, VERDICT: verdict,
    COVERAGE_MATRIX_TABLE: coverage, TRIAGE_BLOCK: triageBlock, FINDINGS_TABLE: findingsTable,
    ELICITATION_QUESTIONS_BLOCK: elicitation, SOURCE_ROSTER_BLOCK: roster, DIAGNOSTICS_BLOCK: diagnostics,
  };
  for (const d of DIMS) subs[`DIMENSION_${d}_BLOCK`] = dimBlock(d);

  const start = ctx.template.indexOf('<!doctype html>');
  if (start < 0) throw new Error('template has no <!doctype html>');
  // One pass: substituted values are never re-scanned.
  const html = ctx.template.slice(start).replace(/\{\{([A-Z0-9_]+)\}\}/g, (m, k) => {
    if (!(k in subs)) throw new Error(`template placeholder {{${k}}} has no value (template drift?)`);
    return String(subs[k]);
  });

  const hrefIds = [...html.matchAll(/href="#(COMP-\d+)"/g)].map(m => m[1]);
  const anchorIds = new Set([...html.matchAll(/id="(COMP-\d+)"/g)].map(m => m[1]));
  const firstSection = html.match(/<section\b[^>]*>/);
  const structure = [
    { check: 'starts with <!doctype html>', pass: html.startsWith('<!doctype html>') },
    { check: 'exactly one <style>', pass: (html.match(/<style\b/g) || []).length === 1 },
    { check: 'no <script', pass: !/<script/i.test(html) },
    // Inside tags only: escaped content never contains a raw '<', so quoted text cannot trip it.
    { check: 'no http(s):// in src= or href=', pass: !/<[^>]*\b(?:src|href)\s*=\s*["']?\s*https?:\/\//i.test(html) },
    { check: 'zero {{ left', pass: !html.includes('{{') },
    { check: '<article class="finding" count equals total', pass: (html.match(/<article class="finding/g) || []).length === counts.total },
    { check: 'every href="#COMP-…" has a matching id', pass: hrefIds.every(id => anchorIds.has(id)) },
    { check: 'first <section is id="plain-terms"', pass: !!firstSection && /id="plain-terms"/.test(firstSection[0]) },
    { check: 'fingerprint and roster sha256[:8] rendered (gate 10)', pass: html.includes(ctx.fingerprint) && ctx.corpus.every(c => html.includes(`<code>${esc(String(c.sha256).slice(0, 8))}</code>`)) },
  ];
  return { html, structure };
}

function parseArgs(argv) {
  const a = { check: false, override: false };
  for (let i = 0; i < argv.length; i++) {
    const k = argv[i];
    if (k === '--check') a.check = true;
    else if (k === '--override') a.override = true;
    else if (k === '--root' || k === '--findings' || k === '--out') {
      if (i + 1 >= argv.length) throw new InputError(`${k} needs a value`);
      a[k.slice(2)] = argv[++i];
    } else throw new InputError(`unknown argument ${k}`);
  }
  return a;
}

function main(argv, { stdout = process.stdout, now = new Date(), templatePath } = {}) {
  let mode = 'check';
  const emit = (obj, code) => { stdout.write(JSON.stringify(obj) + '\n'); return code; };
  try {
    const a = parseArgs(argv);
    mode = a.check ? 'check' : 'render';
    const root = path.resolve(a.root || path.resolve(__dirname, '..', '..'));
    const dir = path.join(root, 'generated-docs', 'review-inputs', 'COMPLETENESS-REVIEW');
    const findingsPath = path.resolve(a.findings || path.join(dir, '.findings.json'));
    let input;
    try { input = JSON.parse(fs.readFileSync(findingsPath, 'utf8')); } catch (e) {
      throw new InputError(`cannot read findings JSON ${findingsPath}: ${e.message}`);
    }
    const out = path.resolve(a.out || path.join(dir, 'completeness-review.html'));
    const ctx = loadContext({ root, templatePath });
    const d = derive(input, ctx);
    const gatesPass = d.gates.every(g => g.pass);
    const result = {
      ok: gatesPass, mode, verdict: d.verdict, counts: d.counts,
      ids: [...d.findings].sort((x, y) => x.index - y.index).map(f => ({ index: f.index, id: f.id })),
      triage: d.triage, gates: d.gates,
    };
    if (mode === 'check') return emit(result, gatesPass ? 0 : 2);

    if (typeof input.plain_summary !== 'string' || !input.plain_summary.trim()) {
      throw new InputError('plain_summary is required to render (write it after --check)');
    }
    if (!gatesPass && !a.override) return emit(result, 2);
    const { html, structure } = render(input, d, ctx, { now, override: a.override });
    result.structure = structure;
    if (!structure.every(s => s.pass)) { result.ok = false; return emit(result, 2); }
    const bytes = Buffer.from(html, 'utf8');
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, bytes);
    result.ok = true;
    result.written = { path: out, bytes: bytes.length, sha256: sha256(bytes) };
    return emit(result, 0);
  } catch (e) {
    return emit({ ok: false, mode, error: `${e.name}: ${e.message}` }, 1);
  }
}

module.exports = { loadContext, derive, render, namesFile, InputError, main, SENTINEL, Q_SRA, Q_OOS };

if (require.main === module) process.exitCode = main(process.argv.slice(2));
