'use strict';
// Guards for the text the /requirements drafter emits from template-requirements.md:
// no emitted line may match the merger's residue alternation, so the merger's own
// self-validation passes without it rewriting drafter text.
// Run: node --test framework/tools/requirements-template.test.cjs
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..', '..');
const TEMPLATE = path.join(root, 'framework/assets/template-requirements.md');
const read = (p) => fs.readFileSync(p, 'utf8');

// Canonical: framework/agents/requirements-merger.md > Self-validation (residue alternation).
const MERGER_RESIDUE = /\[AI-SUGGESTED:|\[STANDARD-RULE:|\[OUT-OF-SCOPE:|\| (?:non-)?blocking\]|AI-\d{3}|GR-\d{2}/;

// The template lines the drafter actually emits, numbered 1-based. Comments are drafting
// guidance and are blanked (line numbers kept), except the `<!-- rev: … -->` stamps, which
// are emitted. The Authoring-guardrails blockquote is dropped: the merger rewrites it by
// design (requirements-merger.md). It runs to the first line not starting with `>`.
const emittedLines = (text) => {
  const blanked = text.replace(/<!--[\s\S]*?-->/g, (m) =>
    m.startsWith('<!-- rev:') ? m : m.replace(/[^\r\n]/g, ''));
  const out = [];
  let inGuardrails = false;
  blanked.split(/\r?\n/).forEach((line, i) => {
    if (line.startsWith('> **Authoring guardrails.**')) inGuardrails = true;
    else if (inGuardrails && !line.startsWith('>')) inGuardrails = false;
    if (!inGuardrails) out.push({ n: i + 1, line });
  });
  return out;
};

test('blanks multi-line comments but keeps emitted rev stamps', () => {
  const out = emittedLines('a\r\n<!-- x\r\n[AI-SUGGESTED: AI-NNN | blocking]\r\n-->\r\n<!-- rev: run-N YYYY-MM-DD -->\r\nb');
  assert.deepEqual(out.map((o) => o.line).filter(Boolean), ['a', '<!-- rev: run-N YYYY-MM-DD -->', 'b']);
});

test('guardrail exclusion spans bare ">" lines and stops at the first non-quote line', () => {
  const out = emittedLines('> **Authoring guardrails.** GR-20\n>\n> - GR-21\n\n> GR-05 here');
  assert.deepEqual(out.map((o) => o.line).filter(Boolean), ['> GR-05 here']);
});

test('no emitted template line matches the merger residue alternation', () => {
  const hits = emittedLines(read(TEMPLATE)).filter((o) => MERGER_RESIDUE.test(o.line));
  assert.deepEqual(hits.map((o) => `${o.n}: ${o.line.slice(0, 80)}`), []);
});

// Residue alternation copied from export-requirements-exporter.md (Residue detection and disclosure) — canonical there.
// The exporter applies (?i) from `session-scoped` on; /i over the whole pattern is stricter, hence safe.
const EXPORT_RESIDUE = /PI-\d{2}|target = prototype|prototype-fixture|\bfixtures?\/|session-scoped|does not persist|client-stub|simulat|review harness|visual[- ]only|no backend endpoint/i;
test('every Application-build guidance note keeps a clean body after span deletion', () => {
  const LABEL = '> **Application-build guidance.**';
  const notes = emittedLines(read(TEMPLATE)).filter((o) => o.line.startsWith(LABEL));
  assert.equal(notes.length, 3);
  for (const { n, line } of notes) {
    const body = line.replace(/\[PROTO-ONLY\][\s\S]*?\[\/PROTO-ONLY\]/g, '').replace(/ {2,}/g, ' ').slice(LABEL.length).trim();
    assert.ok(body.split(/\s+/).length >= 4, `line ${n}: empty body after span deletion`);
    assert.ok(!EXPORT_RESIDUE.test(body), `line ${n}: residue in surviving body`);
    assert.ok(!/\bbind/i.test(body), `line ${n}: "binding" contradicts the advisory §0.1 replacement`);
  }
});
