# Isolated QA stack: its own compose project, volume and ports, so QA data never reaches the dev database.
# Usage: pwsh -NoProfile -File scripts/qa-stack.ps1 up|down|status
param([Parameter(Mandatory)][ValidateSet('up', 'down', 'status')][string]$Action)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Set-Location $root

$env:API_PORT = '18080'
$env:WEB_PORT = '18088'
$env:WEB__ORIGIN = 'http://localhost:18088'
$env:MAILPIT_UI_PORT = '18025'
# Parallel Playwright workers all reach the API from one IP; the per-IP limits stay at their defaults everywhere else.
$env:RATELIMITS__CARTPERMINUTE = '6000'
$env:RATELIMITS__AUTHPERMINUTE = '6000'
$project = 'varno-qa'

switch ($Action) {
  'up' {
    docker compose -p $project up -d --build --wait
    if ($LASTEXITCODE -ne 0) { throw "QA stack failed to start (exit $LASTEXITCODE)" }
    Write-Output "QA stack up: web http://localhost:18088, api http://localhost:18080, mail http://localhost:18025 (project $project)"
    Write-Output 'Run Playwright with E2E_BASE_URL=http://localhost:18088'
  }
  'down' {
    docker compose -p $project down -v --remove-orphans
    if ($LASTEXITCODE -ne 0) { throw "QA stack teardown failed (exit $LASTEXITCODE)" }
    Write-Output "QA stack removed with its volume (project $project)"
  }
  'status' { docker compose -p $project ps }
}
