# PreToolUse guard for Bash/PowerShell tool calls (skill-driven studio).
# Nobody writes to `staging`, `main` or release tags with direct git commands.
# The only path is ~/.claude/studio/scripts/promote.ps1, which runs the QA and Pre-Promotion gates first.
# Script files are not parsed here, so `pwsh -File .../promote.ps1` passes through.
# Exit 2 blocks the tool call and shows stderr to Claude.

$ErrorActionPreference = 'Stop'

try {
    $payload = [Console]::In.ReadToEnd() | ConvertFrom-Json
} catch {
    exit 0
}

$command = [string]$payload.tool_input.command
if ([string]::IsNullOrWhiteSpace($command) -or $command -notmatch '\bgit\b') { exit 0 }

$who = 'Direct git'
$allowed = @{
    main    = @('promote.ps1')
    staging = @('promote.ps1')
}
$protected = @($allowed.Keys)

# Direct commands are never allowed on protected branches; promote.ps1 runs as a script file and is not inspected.
function Test-Allowed([string]$branch) { return $false }

function Stop-Call([string]$reason) {
    [Console]::Error.WriteLine("BLOCKED by branch governance: $reason. Use pwsh -NoProfile -File ~/.claude/studio/scripts/promote.ps1 -Step staging|main (see the studio-qa and studio-release skills).")
    exit 2
}

function Resolve-Dir([string]$base, [string]$path) {
    $path = $path.Trim('"', "'")
    if ([string]::IsNullOrEmpty($path)) { return $base }
    if ([System.IO.Path]::IsPathRooted($path)) { return $path }
    return [System.IO.Path]::GetFullPath((Join-Path $base $path))
}

$branchCache = @{}
function Get-Branch([string]$dir) {
    $key = $dir.ToLowerInvariant()
    if (-not $branchCache.ContainsKey($key)) {
        $b = $null
        try { $b = (& git -C $dir rev-parse --abbrev-ref HEAD 2>$null) } catch { }
        $branchCache[$key] = if ($LASTEXITCODE -eq 0 -and $b) { [string]$b } else { '' }
    }
    return $branchCache[$key]
}

function Get-RefBranch([string]$token) {
    # Push refspec "[+][src:]dst" -> dst without refs/heads/ prefix.
    $t = $token.TrimStart('+')
    if ($t.Contains(':')) { $t = $t.Split(':')[-1] }
    return ($t -replace '^refs/heads/', '')
}

$cwd = if ($payload.cwd) { [string]$payload.cwd } else { (Get-Location).Path }

# Split on shell separators (&&, ||, ;, |, newlines). Quoted separators are rare in git commands.
$segments = $command -split '&&|\|\||;|\||\r?\n'

foreach ($segment in $segments) {
    $tokens = @([regex]::Matches($segment, '"[^"]*"|''[^'']*''|\S+') | ForEach-Object { $_.Value.Trim('"', "'") })
    if ($tokens.Count -eq 0) { continue }

    # Track directory changes.
    if ($tokens[0] -in @('cd', 'Set-Location', 'pushd', 'sl')) {
        $target = if ($tokens.Count -gt 1) { $tokens[$tokens.Count - 1] } else { $null }
        if ($target -and $target -ne '-Path') { $cwd = Resolve-Dir $cwd $target }
        continue
    }

    $gitIndex = [array]::IndexOf($tokens, 'git')
    if ($gitIndex -lt 0) { continue }

    # Parse global git options.
    $dir = $cwd
    $i = $gitIndex + 1
    while ($i -lt $tokens.Count -and $tokens[$i].StartsWith('-')) {
        if ($tokens[$i] -eq '-C' -and $i + 1 -lt $tokens.Count) { $dir = Resolve-Dir $dir $tokens[$i + 1]; $i += 2; continue }
        if ($tokens[$i] -in @('-c', '--git-dir', '--work-tree') -and $i + 1 -lt $tokens.Count) { $i += 2; continue }
        $i++
    }
    if ($i -ge $tokens.Count) { continue }
    $sub = $tokens[$i]
    $argv = if ($i + 1 -lt $tokens.Count) { @($tokens[($i + 1)..($tokens.Count - 1)]) } else { @() }
    $positional = @($argv | Where-Object { -not $_.StartsWith('-') })

    switch ($sub) {
        { $_ -in @('checkout', 'switch') } {
            # Track the branch this command chain moves to, for later merges/commits in the same call.
            $create = $argv | Where-Object { $_ -in @('-b', '-B', '-c', '-C', '--create', '--force-create') }
            $target = $null
            if ($create) {
                $flagIdx = [array]::IndexOf($argv, @($create)[0])
                if ($flagIdx + 1 -lt $argv.Count) { $target = $argv[$flagIdx + 1] }
            } elseif ($positional.Count -gt 0 -and -not ($argv -contains '--')) {
                $target = $positional[0]
            }
            if ($target) {
                if ($create -and $target -in $protected -and -not (Test-Allowed $target)) {
                    Stop-Call "$who may not create or reset the '$target' branch"
                }
                $branchCache[$dir.ToLowerInvariant()] = $target
            }
        }
        { $_ -in @('merge', 'commit', 'cherry-pick', 'revert', 'rebase', 'am', 'reset') } {
            if ($argv | Where-Object { $_ -in @('--abort', '--quit') }) { break }
            $current = Get-Branch $dir
            if ($current -in $protected -and -not (Test-Allowed $current)) {
                Stop-Call "$who may not '$sub' on '$current'"
            }
        }
        'push' {
            if (($argv -contains '--tags') -or ($argv -contains '--follow-tags')) {
                if (-not (Test-Allowed 'main')) { Stop-Call "$who may not push tags" }
            }
            if (($argv -contains '--all') -or ($argv -contains '--mirror')) {
                if (-not (Test-Allowed 'main')) { Stop-Call "$who may not push all branches (includes 'main')" }
            }
            # positional[0] is the remote; the rest are refspecs.
            $refspecs = if ($positional.Count -gt 1) { @($positional[1..($positional.Count - 1)]) } else { @() }
            $targets = @($refspecs | ForEach-Object {
                    $dst = Get-RefBranch $_
                    if ($dst -eq 'HEAD') { Get-Branch $dir } else { $dst }
                })
            if ($refspecs.Count -eq 0) { $targets = @(Get-Branch $dir) }
            foreach ($t in $targets) {
                if ($t -in $protected -and -not (Test-Allowed $t)) {
                    Stop-Call "$who may not push '$t'"
                }
            }
        }
        'tag' {
            $readOnly = ($argv.Count -eq 0) -or ($argv | Where-Object { $_ -in @('-l', '--list', '-v', '--verify', '--contains', '--points-at', '-n') -or $_ -like '--format*' -or $_ -like '--sort*' })
            if (-not $readOnly -and -not (Test-Allowed 'main')) {
                Stop-Call "$who may not create or delete tags"
            }
        }
        'branch' {
            # Block force-moving or deleting a protected branch.
            $force = $argv | Where-Object { $_ -in @('-f', '--force', '-D', '-d', '--delete', '-M', '-m') }
            if ($force) {
                foreach ($p in $positional) {
                    if ($p -in $protected -and -not (Test-Allowed $p)) { Stop-Call "$who may not move, rename or delete '$p'" }
                }
            }
        }
    }
}

exit 0
