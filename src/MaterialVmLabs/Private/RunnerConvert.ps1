Set-StrictMode -Version 2.0

# Moves a private repository's Windows workflow jobs onto its lab machine runner by writing a COPY of
# each workflow beside the original (name.lab-runner.yml). The originals are never edited. The copy
# runs only when started by hand unless -Triggers keep is chosen, so it never doubles the original's
# runs. The conversion itself is src\workflow-convert\cli.mjs (Node.js, a pinned dependency that is
# fetched automatically when missing). Pushing never forces: a rejected push stops with its reason.
# --install-deps installs the listed guest tools inside the lab machine (Guest\install-runner-tools.ps1).

function Get-MvlNodeExe {
    $node = Get-Command node.exe -ErrorAction SilentlyContinue
    if ($node) { return $node.Source }
    $repo = Split-Path -Parent (Split-Path -Parent $script:MvlModuleRoot)
    $fetch = Join-Path $repo 'scripts\download-dependencies.ps1'
    if (-not (Test-Path -LiteralPath $fetch)) { throw 'Node.js (dependency) is missing and the dependency fetcher is not in this copy of Material VM Labs.' }
    Write-MvlPhase 'Node.js (dependency) is missing; fetching the pinned, verified copy.' warn
    $pathFile = Join-Path ([IO.Path]::GetTempPath()) ("mvl-deps-path-{0}.txt" -f ([guid]::NewGuid().ToString('N')))
    try {
        Invoke-MvlNative -FilePath (Join-Path $PSHOME 'powershell.exe') -ArgumentList @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', $fetch, '-Silent', '-PathFile', $pathFile) -Display 'download-dependencies' | Out-Null
        if (Test-Path -LiteralPath $pathFile) { $env:Path = (Get-Content -LiteralPath $pathFile -Raw).Trim() + ';' + $env:Path }
    } finally { Remove-Item -LiteralPath $pathFile -Force -ErrorAction SilentlyContinue }
    $node = Get-Command node.exe -ErrorAction SilentlyContinue
    if (-not $node) { throw 'Node.js (dependency) could not be fetched; run download-dependencies.bat and try again.' }
    return $node.Source
}

function Invoke-MvlGit {
    param([Parameter(Mandatory)][string]$Dir, [Parameter(Mandatory)][string[]]$Arguments, [switch]$AllowFailure)
    $git = (Get-Command git.exe -ErrorAction Stop).Source
    return Invoke-MvlNative -FilePath $git -ArgumentList (@('-C', $Dir) + $Arguments) -AllowFailure:$AllowFailure -Display ('git ' + $Arguments[0])
}

function Install-MvlRunnerGuestTools {
    <# Installs the converted workflows' guest tools inside the lab machine (winget, then Chocolatey) and returns each tool's result. #>
    param([Parameter(Mandatory)]$State, [Parameter(Mandatory)][string[]]$Tools)
    Start-MvlMachine $State.name
    $guestScript = 'C:\MaterialVmLabs\install-runner-tools.ps1'
    $guestResult = 'C:\MaterialVmLabs\runner-tools.json'
    Invoke-MvlBackend $State ToGuest @{ HostPath = (Join-Path $script:MvlModuleRoot 'Guest\install-runner-tools.ps1'); GuestPath = $guestScript }
    Write-MvlPhase ("Installing inside '{0}': {1}. Visual Studio Build Tools alone can take 20 minutes." -f $State.name, ($Tools -join ', '))
    # The installer exits 1 when any tool is missing afterwards; its per-tool result is read back either way.
    $runNote = ''
    try {
        $r = Invoke-MvlBackend $State Run @{ Program = 'C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe'
            ProgramArgs = @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', $guestScript, '-Tools', ($Tools -join ','), '-ResultPath', $guestResult) }
        $runNote = "exit $($r.ExitCode)"
    } catch { $runNote = $_.Exception.Message }
    $hostResult = Join-Path (Join-Path (Get-MvlHome) 'runs') ("runner-tools-{0}-{1:yyyyMMdd-HHmmss}.json" -f $State.name, (Get-Date))
    try { Invoke-MvlBackend $State FromGuest @{ GuestPath = $guestResult; HostPath = $hostResult } } catch { }
    if (-not (Test-Path -LiteralPath $hostResult)) { throw "The guest installer wrote no result ($runNote)." }
    $res = Get-Content -LiteralPath $hostResult -Raw | ConvertFrom-Json
    foreach ($t in @($res.tools)) {
        $ok = $t.state -in 'installed', 'already present'
        $how = if ($t.route) { " with $($t.route)" } else { '' }
        Write-MvlPhase ("{0}: {1}{2}{3}" -f $t.label, $t.state, $how, $(if ($t.detail) { " ($($t.detail))" } else { '' })) $(if ($ok) { 'ok' } else { 'warn' })
    }
    return @($res.tools)
}

function Convert-MvlRunnerWorkflows {
    param(
        [Parameter(Mandatory)][string]$Name,
        [Parameter(Mandatory)][string]$Repo,
        [string]$Checkout,
        [ValidateSet('manual', 'keep')][string]$Triggers = 'manual',
        [ValidateSet('main', 'branch', 'none')][string]$Push = 'main',
        [switch]$Run,
        [switch]$InstallDeps
    )
    Assert-MvlPrivateRepo $Repo
    $state = Get-MvlState $Name
    $runner = @($state.runners) | Where-Object { $_.repo -eq $Repo } | Select-Object -First 1
    if (-not $runner) { throw "'$Name' hosts no runner for $Repo. Add one first: mvl runner add $Name --repo $Repo" }
    if ($Run -and $Push -ne 'main') { throw '--run needs --push main: GitHub starts a hand-run workflow only when its file is on the default branch.' }
    $base = @('self-hosted', 'windows', 'x64', 'material-vm-labs')
    $extra = @(@($runner.labels) | Where-Object { $_ -and ($base -notcontains $_.ToLowerInvariant()) })

    $gh = (Get-Command gh.exe -ErrorAction Stop).Source
    $default = (Invoke-MvlNative -FilePath $gh -ArgumentList @('repo', 'view', $Repo, '--json', 'defaultBranchRef', '-q', '.defaultBranchRef.name') -Display 'gh repo view').StdOut.Trim()
    if (-not $default) { throw "The default branch of $Repo could not be read." }

    $temp = $null
    if (-not $Checkout) {
        $temp = Join-Path (Join-Path (Get-MvlHome) 'runs') ("convert-{0:yyyyMMdd-HHmmss}" -f (Get-Date))
        Write-MvlPhase "Cloning $Repo ($default) to convert its workflows."
        Invoke-MvlNative -FilePath $gh -ArgumentList @('repo', 'clone', $Repo, $temp, '--', '--depth', '1', '--branch', $default) -Display 'gh repo clone' | Out-Null
        $Checkout = $temp
    }
    $Checkout = (Resolve-Path -LiteralPath $Checkout).Path
    if ($Push -eq 'main') {
        $branch = (Invoke-MvlGit -Dir $Checkout -Arguments @('rev-parse', '--abbrev-ref', 'HEAD')).StdOut.Trim()
        if ($branch -ne $default) { throw "The checkout is on '$branch', not '$default'. Switch it to $default, or use --push branch." }
        if ((Invoke-MvlGit -Dir $Checkout -Arguments @('status', '--porcelain', '--', '.github/workflows')).StdOut.Trim()) {
            throw 'The checkout has uncommitted workflow changes; commit or stash them first so only the copies are pushed.'
        }
    }

    $node = Get-MvlNodeExe
    $cli = Join-Path (Split-Path -Parent (Split-Path -Parent $script:MvlModuleRoot)) 'src\workflow-convert\cli.mjs'
    $convArgs = @($cli, '--checkout', $Checkout, '--triggers', $Triggers, '--json')
    if ($extra.Count) { $convArgs += @('--labels', ($extra -join ',')) }
    $out = (Invoke-MvlNative -FilePath $node -ArgumentList $convArgs -Display 'convert-workflows').StdOut | ConvertFrom-Json
    foreach ($r in @($out.results)) {
        Write-MvlPhase ("{0}: {1}{2}" -f $r.file, $r.state, $(if ($r.copy) { " -> $($r.copy)" } else { '' }))
        foreach ($j in @($r.jobs)) {
            if ($j.converted) { Write-MvlPhase "  $($j.job): $($j.from) -> $($j.to)" ok } else { Write-MvlPhase "  $($j.job) kept: $($j.reason)" }
        }
    }
    if (@($out.guest).Count) { Write-MvlPhase ("Install in '$Name' before running: " + (@($out.guest) -join '; ')) warn }

    $copies = @(@($out.results) | Where-Object { $_.copy } | ForEach-Object { $_.copy })
    $changed = @(@($out.results) | Where-Object { $_.copy -and $_.state -ne 'unchanged' } | ForEach-Object { $_.copy })
    $result = [ordered]@{ repo = $Repo; checkout = $Checkout; copies = $copies; changed = $changed; guestRequirements = @($out.guest); guestTools = @(); pushed = $null; pullRequest = $null; runs = @(); files = @($out.results) }
    if ($InstallDeps -and @($out.guestIds).Count) { $result.guestTools = Install-MvlRunnerGuestTools -State $state -Tools @($out.guestIds) }
    elseif (@($out.guest).Count) { Write-MvlPhase 'Add --install-deps to install them inside the lab machine.' }
    if (-not $copies.Count) { Write-MvlPhase 'No workflow has a Windows job to move; nothing was written.' warn; return [pscustomobject]$result }

    if ($changed.Count -and $Push -ne 'none') {
        if ($Push -eq 'branch') { Invoke-MvlGit -Dir $Checkout -Arguments @('switch', '-c', 'mvl/lab-runner-workflows') | Out-Null }
        Invoke-MvlGit -Dir $Checkout -Arguments (@('add', '--') + $changed) | Out-Null
        Invoke-MvlGit -Dir $Checkout -Arguments @('commit', '-m', "Add lab machine runner copies of $($changed.Count) workflow(s)", '-m', 'Copies made by Material VM Labs; the original workflows are unchanged.') | Out-Null
        $target = if ($Push -eq 'main') { "HEAD:$default" } else { 'mvl/lab-runner-workflows' }
        $p = Invoke-MvlGit -Dir $Checkout -Arguments @('push', 'origin', $target) -AllowFailure
        if ($p.ExitCode -ne 0) { throw "The push was rejected and nothing was forced: $(($p.StdErr + ' ' + $p.StdOut).Trim())" }
        $sha = (Invoke-MvlGit -Dir $Checkout -Arguments @('rev-parse', 'HEAD')).StdOut.Trim()
        $remoteRef = if ($Push -eq 'main') { "refs/heads/$default" } else { 'refs/heads/mvl/lab-runner-workflows' }
        $remote = ((Invoke-MvlGit -Dir $Checkout -Arguments @('ls-remote', 'origin', $remoteRef)).StdOut.Trim() -split '\s+')[0]
        if ($remote -ne $sha) { throw "Pushed, but $remoteRef reads back as $remote instead of $sha." }
        $result.pushed = [ordered]@{ ref = $remoteRef; commit = $sha }
        Write-MvlPhase "Pushed $sha to $remoteRef (read back)." ok
        if ($Push -eq 'branch') {
            $pr = Invoke-MvlNative -FilePath $gh -ArgumentList @('pr', 'create', '--repo', $Repo, '--head', 'mvl/lab-runner-workflows', '--base', $default, '--title', 'Add lab machine runner copies of workflows', '--body', 'Copies made by Material VM Labs. The original workflows are unchanged; each copy runs only when started by hand.') -Display 'gh pr create'
            $result.pullRequest = $pr.StdOut.Trim()
            Write-MvlPhase "Pull request: $($result.pullRequest)" ok
        }
    } elseif (-not $changed.Count) { Write-MvlPhase 'The copies are already up to date; nothing to push.' ok }

    if ($Run) {
        foreach ($c in $copies) {
            $file = Split-Path -Leaf $c
            Invoke-MvlNative -FilePath $gh -ArgumentList @('workflow', 'run', $file, '--repo', $Repo, '--ref', $default) -Display 'gh workflow run' | Out-Null
            Write-MvlPhase "Started $file on $default; it waits for the runner in '$Name'." ok
            $result.runs += $file
        }
        Write-MvlPhase "Follow them with: gh run list --repo $Repo --limit $($copies.Count)"
    }
    return [pscustomobject]$result
}
