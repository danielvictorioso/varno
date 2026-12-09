# SessionStart: print a 1-line notice when ~/.claude/PLAYBOOK.md is newer than this repo's template version.
# Compares the playbook's "Playbook-Version: YYYY-MM-DD" line (or its file date as a fallback)
# with ./.claude/.template-version. Silent when up to date or when either file is missing.

$ErrorActionPreference = 'SilentlyContinue'

$projectDir = if ($env:CLAUDE_PROJECT_DIR) { $env:CLAUDE_PROJECT_DIR } else { (Get-Location).Path }
$versionFile = Join-Path $projectDir '.claude/.template-version'
$playbook = Join-Path $HOME '.claude/PLAYBOOK.md'

if (-not (Test-Path $versionFile) -or -not (Test-Path $playbook)) { exit 0 }

$templateVersion = (Get-Content $versionFile -TotalCount 1).Trim()
$match = Select-String -Path $playbook -Pattern '^Playbook-Version:\s*(\d{4}-\d{2}-\d{2})' | Select-Object -First 1
$playbookVersion = if ($match) { $match.Matches[0].Groups[1].Value } else { (Get-Item $playbook).LastWriteTime.ToString('yyyy-MM-dd') }

if ($playbookVersion -gt $templateVersion) {
    Write-Output "Notice: ~/.claude/PLAYBOOK.md was updated ($playbookVersion) since this template ($templateVersion) - review it and bump .claude/.template-version."
}
exit 0
