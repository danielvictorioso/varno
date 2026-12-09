# PostToolUse (Write|Edit): mirror docs/SPRINT_TRACKER.md to this repo's Notion tracker database.
# A no-op for every other file. scripts/sync-notion.mjs itself is a no-op without NOTION_TOKEN and NOTION_PARENT_PAGE_ID.
# A failed sync exits 1, which Claude Code reports without blocking the edit.

$ErrorActionPreference = 'Stop'

try {
    $payload = [Console]::In.ReadToEnd() | ConvertFrom-Json
} catch {
    exit 0
}

$filePath = [string]$payload.tool_input.file_path
if ($filePath -notmatch 'SPRINT_TRACKER\.md$') { exit 0 }

$projectDir = if ($env:CLAUDE_PROJECT_DIR) { $env:CLAUDE_PROJECT_DIR } else { (Get-Location).Path }
$script = Join-Path $projectDir 'scripts/sync-notion.mjs'
if (-not (Test-Path $script)) { exit 0 }

& node $script $filePath
exit $LASTEXITCODE
