#!/usr/bin/env node
/**
 * open-artifact.cjs — open a verified HTML artefact in the consultant's browser
 *
 * Purpose: the moment a pipeline's final HTML artefact passes
 * verify-artifact-write, open it in the consultant's default browser so it is
 * already on screen when the accept gate appears. Removes the
 * alt-tab-and-navigate round trip from every gate in /analyse-requirement,
 * /analyse-inputs, /review-requirement, /review-inputs, /design-system and
 * /wireframe.
 *
 * Canonical policy (which paths, why, opt-out, failure semantics):
 *   framework/shared/artifact-preview.md
 *
 * Two callers, no others:
 *   - framework/skills/verify-artifact-write.md runs `--open <path>` on every
 *     `.html` pass. Verify runs after every artefact write however the bytes
 *     were produced (Write, a render script, cp), which is why the open lives
 *     there and not on a Write hook — renders rarely go through Write.
 *   - font-embed.cjs inject calls openIfAllowed(): a design-system file opens
 *     when its brand fonts are filled, not when it is first verified.
 *
 * The result line goes to STDOUT on purpose: the agent must see that the tab
 * was opened, or it opens the file itself and the consultant gets two tabs.
 *
 * Fails open: every path exits 0. A viewer that did not launch is not a
 * refusal and has no RF-NN.
 *
 * Open (the verify-artifact-write call):
 *   node framework/tools/open-artifact.cjs --open <path>
 *   → prints "OPENED <rel>" or "SKIPPED <rel> (<reason>)".
 *
 * Dry-run (allowlist testing, no disk, no browser):
 *   node framework/tools/open-artifact.cjs --dry-run <repo-relative-path> [...]
 *   → prints "OPEN <path>" or "SKIP <path> (<reason>)" per argument.
 *
 * Invoked with no recognised flag it does nothing and exits 0. That keeps a
 * workspace whose .claude/settings.json still registers the retired
 * PostToolUse:Write hook harmless: the stale hook runs, reads nothing, opens
 * nothing.
 */

'use strict';

const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { pathToFileURL } = require('url');

const REPO_ROOT = path.resolve(__dirname, '..', '..');

// ── Path allowlist ─────────────────────────────────────────────────────────
// Repo-relative, forward-slashed. Allowlist-only: anything unmatched is
// skipped, so there is no deny list to keep in sync. Canonical rationale for
// each inclusion/exclusion lives in framework/shared/artifact-preview.md.
//
// Deliberately NOT matched:
//   wireframes/<slug>/<variant>/screen-NN-*.html  (3 segments — index.html is
//     the comparator's entry point and links to these on click)
//   generated-docs/design-system/.workspace/**      (transient styler scratch —
//     except the palette-option review file, matched below)
//   generated-docs/design-system/design-system-{light,dark}.html (previous
//     format, retired by the next run; not opened)
//   prototypes/** framework/** template/** documentation/**
const ALLOW = [
  /^generated-docs\/analyse-requirements\/[^/]+\/[^/]+\.html$/,
  /^generated-docs\/analyse-inputs\/[^/]+\/[^/]+\.html$/,
  /^generated-docs\/review-requirements\/[^/]+\/[^/]+\.html$/,
  /^generated-docs\/review-inputs\/[^/]+\/[^/]+\.html$/,
  /^generated-docs\/design-system\/design-system\.html$/,
  /^generated-docs\/design-system\/\.workspace\/review\.html$/,
  /^wireframes\/[^/]+\/index\.html$/,
];

// Below every opened artefact's own verify-artifact-write `expected_min_bytes`
// floor (lowest is 1024). Catches a clearly-truncated file before it opens.
const MIN_BYTES = 512;

// Same literal as MARKER in font-embed.cjs; kept inline so this helper stays
// dependency-free. A design-system file still holding it has unfilled brand
// fonts — inject opens it once filled, so verify (which runs first) skips it.
const FONT_MARKER = '/* BRAND_FONT_FACES */';

function isAllowed(relPath) {
  return ALLOW.some((re) => re.test(relPath));
}

function toRel(absPath, root) {
  return path.relative(root, absPath).replace(/\\/g, '/');
}

function optedOut() {
  const v = process.env.REQGEN_NO_AUTO_OPEN;
  return typeof v === 'string' && v !== '' && v !== '0' && v.toLowerCase() !== 'false';
}

function fontsPending(absPath) {
  try {
    return fs.readFileSync(absPath, 'utf8').includes(FONT_MARKER);
  } catch {
    return false;
  }
}

// ── Launch ─────────────────────────────────────────────────────────────────
// Detached + unref + stdio:'ignore' so this process exits immediately while
// the browser starts up.
//
// win32 uses rundll32 rather than `cmd /c start "" "<path>"`: no shell, so no
// quoting or metacharacter hazard, and pathToFileURL percent-encodes spaces.
function launch(absPath) {
  let cmd;
  let args;
  if (process.platform === 'win32') {
    cmd = 'rundll32.exe';
    args = ['url.dll,FileProtocolHandler', pathToFileURL(absPath).href];
  } else if (process.platform === 'darwin') {
    cmd = 'open';
    args = [absPath];
  } else {
    cmd = 'xdg-open';
    args = [absPath];
  }
  const child = spawn(cmd, args, { detached: true, stdio: 'ignore', windowsHide: true });
  child.on('error', () => {}); // no handler → an ENOENT would throw async
  child.unref();
}

// ── Decide and open ────────────────────────────────────────────────────────
// Returns { rel, opened: true } or { rel, opened: false, reason }. Never throws.
// No dedupe state: verify-artifact-write passes once per render, so a re-open
// only ever follows new bytes (a Revise re-render), which the consultant needs
// to see.
function openArtifact(absPath, { launcher = launch, root = REPO_ROOT } = {}) {
  const abs = path.resolve(absPath);
  const rel = toRel(abs, root);
  try {
    if (optedOut()) return { rel, opened: false, reason: 'REQGEN_NO_AUTO_OPEN is set' };
    if (!isAllowed(rel)) return { rel, opened: false, reason: 'not in the preview allowlist' };
    let stat;
    try {
      stat = fs.statSync(abs);
    } catch {
      return { rel, opened: false, reason: 'file not found' };
    }
    if (!stat.isFile() || stat.size < MIN_BYTES) return { rel, opened: false, reason: `under ${MIN_BYTES} bytes` };
    if (fontsPending(abs)) return { rel, opened: false, reason: 'brand fonts not filled yet — font-embed.cjs inject opens it' };
    launcher(abs);
    return { rel, opened: true };
  } catch (err) {
    return { rel, opened: false, reason: `launch failed: ${err.message}` };
  }
}

// font-embed.cjs inject's entry point. Returns the repo-relative path it
// opened, or null. Never throws.
function openIfAllowed(absPath, opts) {
  const r = openArtifact(absPath, opts);
  return r.opened ? r.rel : null;
}

// ── CLI ────────────────────────────────────────────────────────────────────
function openCli(target) {
  if (!target) {
    process.stdout.write('SKIPPED (no path given)\n');
    return;
  }
  const r = openArtifact(path.resolve(process.cwd(), target));
  process.stdout.write(r.opened ? `OPENED ${r.rel}\n` : `SKIPPED ${r.rel} (${r.reason})\n`);
}

function dryRun(paths) {
  for (const p of paths) {
    const rel = String(p).replace(/\\/g, '/').replace(/^\.\//, '');
    if (isAllowed(rel)) process.stdout.write(`OPEN ${rel}\n`);
    else process.stdout.write(`SKIP ${rel} (not in allowlist)\n`);
  }
}

function main() {
  const argv = process.argv.slice(2);
  if (argv[0] === '--open') openCli(argv[1]);
  else if (argv[0] === '--dry-run') dryRun(argv.slice(1));
  // Anything else (including a retired hook's stdin payload): do nothing.
  process.exit(0);
}

module.exports = { openArtifact, openIfAllowed, isAllowed, FONT_MARKER };

if (require.main === module) {
  try {
    main();
  } catch {
    process.exit(0); // fail open
  }
}
