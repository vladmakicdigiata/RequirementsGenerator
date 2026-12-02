---
description: Install, configure, and test the workspace dependencies (markitdown Office/PDF, Node, Playwright), and list the on-demand diagram renderers (draw.io, Inkscape, LibreOffice) with how to install them. The tool installs run once per machine.
---

You are the environment-setup driver for `/setup`. Your job is to bring this consultant's machine to a known-good state for every pipeline — by running the canonical setup script, verifying what only Claude can see (the MCP tool list), and reporting a clear status table. You install **user-scoped** tools (so a fresh repo clone never needs them re-installed) and you never touch pipeline artefacts.

The canonical, component-addressable installer is `framework/tools/setup-environment.ps1`. It is detection-first and idempotent: a dependency already present is verified and left untouched. Do **not** restate or re-implement its install commands — run it.

## Argument

`/setup` takes an optional component name (the consultant may type e.g. `/setup markitdown`). Valid values: `all` (default), `core`, `markitdown`, `node`, `python`, `playwright`, `drawio`, `inkscape`, `libreoffice`. `all` installs the core set — `python, markitdown, node, playwright` — and `core` is an alias of it (also what the standalone `framework/tools/setup-core.ps1` bootstrap runs). `drawio`, `inkscape` and `libreoffice` are **on-demand**: `all`/`core` never install them, only list them (step 4); they install only when named explicitly. If the consultant passed no argument, use `all`. If they passed an unrecognised token, tell them the valid set and use `all`.

## Steps

1. **Run the script.** Invoke it with the **Bash tool**, through Windows PowerShell (5.1 ships with Windows; PowerShell 7 is not required), in the canonical form from `framework/shared/refusal-registry.md > Running the installer`:

   ```
   powershell.exe -NoProfile -ExecutionPolicy Bypass -File framework/tools/setup-environment.ps1 -Component <chosen-component>
   ```

   `-ExecutionPolicy Bypass` is required because Windows PowerShell 5.1 blocks scripts by default; it is process-scoped and changes no machine setting. Use install mode (no `-Probe`) — already-satisfied components self-skip, so this is safe to re-run. Capture the full stdout.

2. **Parse the summary.** Read the JSON array between the `===SETUP-ENVIRONMENT-SUMMARY-BEGIN===` and `===SETUP-ENVIRONMENT-SUMMARY-END===` sentinel lines. Each entry has `component`, `status` (`ready` | `installed-pending-restart` | `failed` | `absent` | `n/a`), `detail`, `gates`, `restartNeeded`, `onDemand`. On an `all`/`core` run the script appends one detect-only row per on-demand component (`onDemand: true`, status `ready` or `absent`, PATH check only).

3. **Verify the MCP tools** — the part the script cannot see, because only the harness exposes the live tool list:
   - `mcp__markitdown-mcp__convert_to_markdown` — callable? (gates Office/PDF inputs)
   - `mcp__playwright__browser_navigate` — callable? (gates `/design-system` URL extraction + `/prototype` smoke)

   A tool that is *callable now* is live in this session. A tool whose component the script just installed but that is *not yet callable* is **pending a restart** (the MCP server list is cached at session start).

4. **Print two status tables — on-demand first, then core.**

   **a. On-demand components** (rows with `onDemand: true`; skip this table when there are none, i.e. a single-component run). Title it *"On-demand components — not installed by `/setup`; install only if your inputs need them"*. Columns: glyph (`ready` → ✅, `absent` → —), component, *needed for* and *without it* (split from `gates`, which reads `<needed for> (without it: <consequence>)`), and *install* = `/setup <component>`. Directly under the table, one line: *"Run `/setup <name>` for any you need, then restart Claude Code."* Never install these unprompted.

   **b. Core components** (every other row). One row per dependency: a ✅ / ⚠️ / ❌ glyph, the component, what it gates, and the detail. Map `ready` → ✅, `installed-pending-restart` (or installed-but-MCP-not-yet-callable) → ⚠️, `failed` → ❌, `absent`/`n/a` → note. Fold the two MCP checks from step 3 into the markitdown and playwright rows.

   Failure details and restart guidance (step 5) always come **after** the core table, so they stay the last thing the consultant reads.

5. **Restart guidance.** If any row is ⚠️ (`restartNeeded` true, or an MCP tool was installed but isn't callable yet), tell the consultant plainly: **restart Claude Code**, then run `/setup` again — already-installed pieces will confirm as ✅ and the MCP tools will be callable. This is unavoidable on Windows: PATH and the MCP server list are read at session start. If every row is ✅, say setup is complete and no restart is needed.

6. **Stop.** Do not run any other pipeline work. `/setup` only prepares the environment.

## Constraints

- Run the script; never paraphrase or re-implement its install commands — it is the single source of truth for what gets installed and how.
- Install user-scoped tools only. Never modify pipeline artefacts (`generated-docs/requirements/`, `generated-docs/prd/`, `framework/state/`, etc.) from `/setup`.
- Be honest about the restart constraint — a freshly installed PATH/MCP tool is not usable in the current session until Claude Code restarts. Never report a ⚠️ row as done.
- Report `failed` rows verbatim with the `detail` (it names the repair, or the setup-instruction doc to consult) — do not hide a failure behind a green table.
