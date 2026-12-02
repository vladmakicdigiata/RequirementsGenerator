#requires -Version 5.1
<#
.SYNOPSIS
  One-command consultant bootstrap for the CORE set: the machine dependencies (Python,
  Node.js, markitdown converters + MCP, the @playwright/mcp npx cache).

.DESCRIPTION
  A thin, canonical-source-respecting wrapper. It contains NO install commands of its own --
  it delegates entirely to `framework/tools/setup-environment.ps1 -Component core` (the single
  home for every dependency install command), then renders a clean consolidated status table
  and the Windows restart / MCP guidance the raw installer cannot infer.

  Scope is deliberately narrow -- exactly the core set. It does NOT install the on-demand
  vector renderers (draw.io / Inkscape / LibreOffice), the /prototype smoke browser, or the
  per-project `template/node_modules` tree. The renderers are listed (PATH check only) in a
  table of their own, printed first; install one with the canonical script:
  `-Component drawio|inkscape|libreoffice`.

  Runs under Windows PowerShell 5.1 or PowerShell 7. Under 5.1 invoke it as
    powershell.exe -NoProfile -ExecutionPolicy Bypass -File framework/tools/setup-core.ps1
  (5.1's default execution policy blocks scripts; the bypass is process-scoped).

  The one npm dependency in this set is installed MACHINE-GLOBALLY and is therefore
  available to every future project/clone: @playwright/mcp via the global npx
  (`@playwright/mcp`) cache.

.PARAMETER Probe
  Detect-only. Report status, install nothing. Forwarded verbatim to the canonical installer.

.NOTES
  Windows caches PATH and the MCP tool list at session start, so anything freshly installed
  reports `installed-pending-restart`: it is on disk, but the running Claude Code session
  cannot use it until you restart Claude Code and re-run.
#>
[CmdletBinding()]
param([switch]$Probe)

$ErrorActionPreference = 'Stop'
try { [Console]::OutputEncoding = [System.Text.Encoding]::UTF8 } catch { }

$installer = Join-Path $PSScriptRoot 'setup-environment.ps1'
if (-not (Test-Path $installer)) {
  Write-Host "ERROR: canonical installer not found at $installer" -ForegroundColor Red
  exit 1
}

Write-Host ''
Write-Host ('=' * 72)
Write-Host (" requirements-generator - core check (machine dependencies){0}" -f $(if ($Probe) { '  [probe]' } else { '' }))
Write-Host ('=' * 72)
if (-not $Probe) {
  Write-Host ' Running core setup via setup-environment.ps1 -Component core.'
  Write-Host ' First run may take several minutes (winget / pip / npm downloads)...'
}
Write-Host ''

# Delegate. Merge every stream (*>&1) so the machine-readable summary block is captured, but
# show the installer's live progress lines to the console -- while hiding the raw JSON blob
# between the sentinels (we re-render it ourselves below).
$forward = @{}
if ($Probe) { $forward['Probe'] = $true }

$captured  = [System.Collections.Generic.List[string]]::new()
$inSummary = $false
& $installer -Component core @forward *>&1 | ForEach-Object {
  $line = [string]$_
  $captured.Add($line)
  if     ($line -match 'SETUP-ENVIRONMENT-SUMMARY-BEGIN') { $inSummary = $true }
  elseif ($line -match 'SETUP-ENVIRONMENT-SUMMARY-END')   { $inSummary = $false }
  elseif (-not $inSummary)                                { Write-Host $line }
}
$raw = ($captured -join "`n")

# Extract + parse the summary JSON emitted between the installer's sentinels.
$rows = $null
if ($raw -match '(?s)===SETUP-ENVIRONMENT-SUMMARY-BEGIN===\s*(.+?)\s*===SETUP-ENVIRONMENT-SUMMARY-END===') {
  # PowerShell 5.1's ConvertFrom-Json emits a JSON array as ONE object; piping the parsed
  # value through ForEach-Object unrolls it into rows under both 5.1 and 7.
  try {
    $parsed = ConvertFrom-Json -InputObject $Matches[1].Trim()
    $rows = @($parsed | ForEach-Object { $_ })
  } catch { $rows = $null }
}
if (-not $rows) {
  Write-Host ''
  Write-Host 'ERROR: could not parse the setup summary. Raw installer output above.' -ForegroundColor Red
  exit 1
}

# Status tables: on-demand components first (listed only), then the core set.
$glyph = @{
  'ready'                     = 'OK  [ready]'
  'installed-pending-restart' = '!!  [pending-restart]'
  'failed'                    = 'XX  [FAILED]'
  'absent'                    = '--  [absent]'
  'n/a'                       = 'i   [n/a]'
}
function Write-StatusTable {
  param([string]$Title, [object[]]$Rows)
  Write-Host ''
  Write-Host ('-' * 72)
  Write-Host " $Title"
  Write-Host ('-' * 72)
  foreach ($r in $Rows) {
    $tag = if ($glyph.ContainsKey($r.status)) { $glyph[$r.status] } else { "?   [$($r.status)]" }
    Write-Host ("  {0,-22} {1,-11} {2}" -f $tag, $r.component, $r.detail)
    if ($r.gates) { Write-Host ("  {0,-22} {1,-11}   gates: {2}" -f '', '', $r.gates) }
  }
  Write-Host ('-' * 72)
}

$onDemandRows = @($rows | Where-Object { $_.onDemand })
$coreRows     = @($rows | Where-Object { -not $_.onDemand })
if ($onDemandRows.Count -gt 0) {
  Write-StatusTable 'On-demand components  (not installed by this run; install only if your inputs need them)' $onDemandRows
  Write-Host '  Install one with: powershell.exe -NoProfile -ExecutionPolicy Bypass -File framework/tools/setup-environment.ps1 -Component <name>'
  Write-Host '  (or /setup <name> inside Claude Code), then restart Claude Code.'
}
Write-StatusTable 'Core status  (machine dependencies)' $coreRows

# Failed rows -- surface verbatim, never hide behind a green summary.
$failed = @($rows | Where-Object { $_.status -eq 'failed' })
if ($failed.Count -gt 0) {
  Write-Host ''
  Write-Host ' FAILED components (the detail names the repair, or the setup-instructions doc to consult):' -ForegroundColor Red
  foreach ($f in $failed) { Write-Host ("   - {0}: {1}" -f $f.component, $f.detail) -ForegroundColor Red }
}

# Restart guidance -- Windows caches PATH + the MCP tool list at session start.
$pending = @($rows | Where-Object { $_.restartNeeded })
if ($pending.Count -gt 0) {
  Write-Host ''
  Write-Host ' NOTE: restart Claude Code, then re-run setup-core.ps1 with -Probe' -ForegroundColor Yellow
  Write-Host '       to confirm. Freshly installed tools (PATH) are not visible to the running'  -ForegroundColor Yellow
  Write-Host '       session until you restart.' -ForegroundColor Yellow
}

# MCP note -- only Claude sees the live tool list; this script cannot.
Write-Host ''
Write-Host ' MCP servers (markitdown, playwright): this script cannot see Claude Code''s live'
Write-Host ' tool list. After a fresh markitdown/playwright install, restart Claude Code so'
Write-Host ' mcp__markitdown-mcp__convert_to_markdown and mcp__playwright__browser_navigate become'
Write-Host ' callable. Run /setup inside Claude Code to verify the live MCP tools.'
Write-Host ''

if ($failed.Count -gt 0) { exit 1 } else { exit 0 }
