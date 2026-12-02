'use strict';
// Unit tests for open-artifact.cjs. Run: node --test framework/tools/open-artifact.test.cjs
// No case launches a browser: the function cases pass a stub launcher, and the
// CLI cases only exercise paths that are skipped before launch().
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const HELPER = path.join(__dirname, 'open-artifact.cjs');
const REPO_ROOT = path.resolve(__dirname, '..', '..');
const { openArtifact, openIfAllowed, FONT_MARKER } = require('./open-artifact.cjs');

// A throwaway "repo root" holding one artefact at an allowlisted path.
function fixture(rel, body) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'open-artifact-'));
  const file = path.join(root, ...rel.split('/'));
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, body);
  return { root, file };
}

const BIG = `<!doctype html><body>${'x'.repeat(600)}</body>`;

test('test_open_artifact_opens_allowlisted_review', () => {
  const { root, file } = fixture('generated-docs/review-requirements/TEN-BA-QUESTIONS/ten-ba-questions-review.html', BIG);
  const opened = [];
  const r = openArtifact(file, { root, launcher: (p) => opened.push(p) });
  assert.deepEqual(r, { rel: 'generated-docs/review-requirements/TEN-BA-QUESTIONS/ten-ba-questions-review.html', opened: true });
  assert.deepEqual(opened, [file]);
});

test('test_open_artifact_skips_unfilled_fonts', () => {
  const { root, file } = fixture('generated-docs/design-system/design-system.html', `${BIG}<style>${FONT_MARKER}</style>`);
  const opened = [];
  const r = openArtifact(file, { root, launcher: (p) => opened.push(p) });
  assert.equal(r.opened, false);
  assert.match(r.reason, /inject opens it/);
  assert.deepEqual(opened, []);
});

test('test_open_artifact_skips_truncated_file', () => {
  const { root, file } = fixture('generated-docs/analyse-inputs/GLOSSARY/glossary.html', '<!doctype html>');
  const opened = [];
  assert.equal(openArtifact(file, { root, launcher: (p) => opened.push(p) }).opened, false);
  assert.deepEqual(opened, []);
});

test('test_open_artifact_skips_wireframe_screen', () => {
  const { root, file } = fixture('wireframes/scope/variant-a/screen-01-list.html', BIG);
  const opened = [];
  assert.equal(openArtifact(file, { root, launcher: (p) => opened.push(p) }).opened, false);
  assert.deepEqual(opened, []);
});

test('test_design_system_single_file_allowed', () => {
  for (const rel of ['generated-docs/design-system/design-system.html', 'generated-docs/design-system/.workspace/review.html']) {
    const { root, file } = fixture(rel, BIG);
    const opened = [];
    assert.equal(openIfAllowed(file, { root, launcher: (p) => opened.push(p) }), rel);
    assert.deepEqual(opened, [file]);
  }
});

test('test_per_mode_files_not_allowed', () => {
  for (const rel of ['generated-docs/design-system/design-system-light.html', 'generated-docs/design-system/design-system-dark.html',
    'generated-docs/design-system/.workspace/review-light.html', 'generated-docs/design-system/.workspace/review-dark.html']) {
    const { root, file } = fixture(rel, BIG);
    const opened = [];
    assert.equal(openIfAllowed(file, { root, launcher: (p) => opened.push(p) }), null, rel);
    assert.deepEqual(opened, [], rel);
  }
});

test('test_open_if_allowed_honours_opt_out', () => {
  const { root, file } = fixture('generated-docs/design-system/design-system.html', BIG);
  const opened = [];
  process.env.REQGEN_NO_AUTO_OPEN = '1';
  try {
    assert.equal(openIfAllowed(file, { root, launcher: (p) => opened.push(p) }), null);
  } finally {
    delete process.env.REQGEN_NO_AUTO_OPEN;
  }
  assert.deepEqual(opened, []);
});

test('test_cli_open_reports_skip_on_stdout', () => {
  const r = spawnSync(process.execPath, [HELPER, '--open', path.join(os.tmpdir(), 'not-an-artefact.html')], {
    cwd: REPO_ROOT,
    encoding: 'utf8',
  });
  assert.equal(r.status, 0);
  assert.match(r.stdout, /^SKIPPED .*\(not in the preview allowlist\)/);
});

test('test_cli_open_reports_missing_allowlisted_file', () => {
  const r = spawnSync(process.execPath, [HELPER, '--open', 'generated-docs/analyse-inputs/__NO_SUCH__/x.html'], {
    cwd: REPO_ROOT,
    encoding: 'utf8',
  });
  assert.equal(r.status, 0);
  assert.equal(r.stdout, 'SKIPPED generated-docs/analyse-inputs/__NO_SUCH__/x.html (file not found)\n');
});

test('test_retired_hook_invocation_is_a_noop', () => {
  // A workspace whose settings.json still registers the old PostToolUse:Write
  // hook pipes a payload on stdin with no flag. It must open nothing, say nothing.
  const payload = JSON.stringify({ cwd: REPO_ROOT, tool_name: 'Write', tool_input: { file_path: 'x.html' } });
  const r = spawnSync(process.execPath, [HELPER], { input: payload, encoding: 'utf8' });
  assert.equal(r.status, 0);
  assert.equal(r.stdout, '');
  assert.equal(r.stderr, '');
});
