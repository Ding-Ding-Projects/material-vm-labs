Set-StrictMode -Version 2.0

# Sets up, runs and downloads golden image builds in a public repository of the signed-in GitHub
# account, through the GitHub CLI only. The repository holds the workflow and the encryption script; the
# runner gets only this PC's public key (a repository secret) and publishes only ciphertext to the
# GitHub Container Registry. See Golden.ps1 for the key.

$script:MvlGoldenKinds = @('test', 'configmgr', 'exchange')
$script:MvlGoldenRepoDefault = 'material-vm-labs-golden'

function Get-MvlGh {
    $cmd = Get-Command gh.exe -ErrorAction SilentlyContinue
    if (-not $cmd) { throw 'The GitHub CLI (gh) is not installed. Install it, sign in with "gh auth login", and try again.' }
    return $cmd.Source
}

function Test-MvlGhTransient {
    # Pure: is this gh error one that goes away by itself (server errors, rate limits, dropped connections)?
    # A real answer, such as a missing run or a sign-in problem, is not.
    param([AllowEmptyString()][string]$ErrorText)
    return ($ErrorText -match 'HTTP (5\d\d|429)|connect|timeout|timed out|no such host|EOF|reset by peer|network|rate limit|stream error|TLS handshake') -and
        ($ErrorText -notmatch 'HTTP (401|404|410|422)|gh auth login')
}

function Invoke-MvlGh {
    # Runs gh with an argument array and optional standard input (a secret or a JSON body never goes in an argument).
    param([Parameter(Mandatory)][string[]]$Arguments, [string]$StandardInput, [switch]$AllowFailure)
    $psi = New-Object System.Diagnostics.ProcessStartInfo
    $psi.FileName = Get-MvlGh
    $psi.Arguments = ($Arguments | ForEach-Object { ConvertTo-MvlArgument $_ }) -join ' '
    $psi.UseShellExecute = $false; $psi.CreateNoWindow = $true
    $psi.RedirectStandardInput = $true; $psi.RedirectStandardOutput = $true; $psi.RedirectStandardError = $true
    $psi.EnvironmentVariables['GH_PROMPT_DISABLED'] = '1'; $psi.EnvironmentVariables['NO_COLOR'] = '1'
    for ($try = 1; ; $try++) {
        $p = [Diagnostics.Process]::Start($psi)
        $out = $p.StandardOutput.ReadToEndAsync(); $err = $p.StandardError.ReadToEndAsync()
        if ($StandardInput) { $p.StandardInput.Write($StandardInput) }
        $p.StandardInput.Close(); $p.WaitForExit()
        $r = [pscustomobject]@{ ExitCode = $p.ExitCode; StdOut = $out.Result; StdErr = $err.Result }
        if ($r.ExitCode -eq 0) { return $r }
        # A dropped connection waits for GitHub to answer again, with no time limit; a real answer is returned.
        if ($r.StdErr -match 'connect|timeout|timed out|no such host|EOF|connection reset|network' -and -not (Test-MvlInternet 'api.github.com')) {
            Write-MvlPhase 'No connection to GitHub; waiting for it to come back.' warn
            while (-not (Test-MvlInternet 'api.github.com')) { Start-Sleep -Seconds 15 }
            continue
        }
        # GitHub answering with a server error, or a timeout that has already cleared, passes by itself.
        if ($try -le 8 -and (Test-MvlGhTransient $r.StdErr)) { Start-Sleep -Seconds ([math]::Min(60, 5 * $try)); continue }
        if ($AllowFailure) { return $r }
        throw "gh $($Arguments[0]) failed: $(($r.StdErr + ' ' + $r.StdOut).Trim())"
    }
}

function Get-MvlGoldenState {
    $f = Join-Path (Get-MvlHome) 'golden.json'
    if (Test-Path -LiteralPath $f) { return (Get-Content -LiteralPath $f -Raw | ConvertFrom-Json) }
    return $null
}

function Set-MvlGoldenFile {
    # Creates or updates one file in the repository through the contents API.
    param([string]$Repo, [string]$Path, [byte[]]$Bytes, [string]$Message)
    $existing = Invoke-MvlGh -Arguments @('api', "repos/$Repo/contents/$Path", '--jq', '.sha') -AllowFailure
    $body = @{ message = $Message; content = [Convert]::ToBase64String($Bytes) }
    if ($existing.ExitCode -eq 0 -and $existing.StdOut.Trim()) { $body.sha = $existing.StdOut.Trim() }
    Invoke-MvlGh -Arguments @('api', '-X', 'PUT', "repos/$Repo/contents/$Path", '--input', '-') -StandardInput ($body | ConvertTo-Json -Compress) | Out-Null
}

function Initialize-MvlGoldenRepo {
    # Creates (or reuses) the public build repository, writes the workflow and the encryption script, and
    # sets this PC's public key as the MVL_GOLDEN_PUBLIC_KEY secret.
    param([ValidatePattern('\A[A-Za-z0-9._-]{1,100}\z')][string]$Name = $script:MvlGoldenRepoDefault, [string]$AdministratorPassword)
    # The person's own Administrator password for the images. Checked here against the Windows Server
    # rules before anything is created, and only ever handed to the GitHub CLI on standard input.
    if ($AdministratorPassword) { Assert-MvlServerPassword $AdministratorPassword }
    $who = Invoke-MvlGh -Arguments @('api', 'user', '--jq', '.login') -AllowFailure
    if ($who.ExitCode -ne 0) { throw 'The GitHub CLI is not signed in. Run "gh auth login" (or use Sign in to GitHub in the app) and try again.' }
    $owner = $who.StdOut.Trim()
    $repo = "$owner/$Name"
    $view = Invoke-MvlGh -Arguments @('api', "repos/$repo", '--jq', '.visibility') -AllowFailure
    if ($view.ExitCode -ne 0) {
        Write-MvlPhase "Creating the public repository $repo for golden image builds."
        Invoke-MvlGh -Arguments @('repo', 'create', $repo, '--public', '--description', 'Encrypted lab golden image builds made by Material VM Labs. Only ciphertext is published.') | Out-Null
        $created = $true
    } else {
        if ($view.StdOut.Trim() -ne 'public') { throw "$repo exists but is $($view.StdOut.Trim()); golden image builds use a public repository so the runner minutes are free." }
        Write-MvlPhase "Using the existing public repository $repo."
        $created = $false
    }
    $key = Get-MvlGoldenKey
    $files = [ordered]@{
        '.github/workflows/golden-build-worker.yml' = Join-Path $script:MvlModuleRoot 'Golden\template\golden-image.yml'
        'golden/verify-image.sh'             = Join-Path $script:MvlModuleRoot 'Golden\template\verify-image.sh'
        'golden/golden-crypto.mjs'           = Join-Path $script:MvlModuleRoot 'Golden\golden-crypto.mjs'
        'golden/golden-report.mjs'           = Join-Path $script:MvlModuleRoot 'Golden\golden-report.mjs'
        'golden/report-desktop.cjs'          = Join-Path $script:MvlModuleRoot 'Golden\template\report-desktop.cjs'
        'golden/golden-prep.ps1'             = Join-Path $script:MvlModuleRoot 'Golden\template\golden-prep.ps1'
        'golden/golden-autounattend.xml'     = Join-Path $script:MvlModuleRoot 'Golden\template\golden-autounattend.xml'
        '.github/workflows/golden-image.yml' = Join-Path $script:MvlModuleRoot 'Golden\template\golden-dispatch.yml'
        'README.md'                          = Join-Path $script:MvlModuleRoot 'Golden\template\README.md'
    }
    foreach ($k in $files.Keys) {
        $bytes = if ($k.EndsWith('.sh')) {
            [Text.Encoding]::UTF8.GetBytes([IO.File]::ReadAllText($files[$k]).Replace("`r`n", "`n"))
        } else { [IO.File]::ReadAllBytes($files[$k]) }
        Set-MvlGoldenFile -Repo $repo -Path $k -Bytes $bytes -Message "Update $k from Material VM Labs"
        Write-MvlPhase "Wrote $k." ok
    }
    Invoke-MvlGh -Arguments @('secret', 'set', 'MVL_GOLDEN_PUBLIC_KEY', '--repo', $repo) -StandardInput $key.publicKey | Out-Null
    Write-MvlPhase "Set this PC's public key (id $($key.keyId)) as the MVL_GOLDEN_PUBLIC_KEY secret. The private key stays on this PC." ok
    if ($AdministratorPassword) {
        Invoke-MvlGh -Arguments @('secret', 'set', 'MVL_GOLDEN_ADMIN_PASSWORD', '--repo', $repo) -StandardInput $AdministratorPassword | Out-Null
        Write-MvlPhase 'Set your Administrator password as the MVL_GOLDEN_ADMIN_PASSWORD secret. GitHub stores it encrypted and never shows it again; it is not written anywhere else.' ok
    }
    # The public download page. Already enabled answers 409, which is fine.
    $pages = Invoke-MvlGh -Arguments @('api', '-X', 'POST', "repos/$repo/pages", '-f', 'build_type=workflow') -AllowFailure
    if ($pages.ExitCode -eq 0 -or "$($pages.StdErr) $($pages.StdOut)" -match '409|already exists') {
        $pageUrl = (Invoke-MvlGh -Arguments @('api', "repos/$repo/pages", '--jq', '.html_url') -AllowFailure).StdOut.Trim()
        if ($pageUrl) {
            Invoke-MvlGh -Arguments @('api', '-X', 'PATCH', "repos/$repo", '-f', "homepage=$pageUrl") -AllowFailure | Out-Null
            Write-MvlPhase "The download page is $pageUrl (it appears after the first build)." ok
        }
    } else { Write-MvlPhase "The download page could not be switched on: $($pages.StdErr.Trim())" warn }
    $hasPw = [bool]$AdministratorPassword
    if (-not $hasPw) {
        $old = Get-MvlGoldenState
        $hasPw = [bool]($old -and $old.repo -eq $repo -and $old.PSObject.Properties['adminPassword'] -and $old.adminPassword)
    }
    $state = [pscustomobject]@{ repo = $repo; owner = $owner; keyId = $key.keyId; created = $created; adminPassword = $hasPw; setupUtc = (Get-Date).ToUniversalTime().ToString('o') }
    # Builds of the same repository that are still running stay remembered, so they can be followed again.
    $prev = Get-MvlGoldenState
    if ($prev -and $prev.repo -eq $repo) { foreach ($n in 'builds', 'lastBuilds') { if ($prev.PSObject.Properties[$n]) { $state | Add-Member -NotePropertyName $n -NotePropertyValue $prev.$n -Force } } }
    Save-MvlGoldenState $state
    return $state
}

function Save-MvlGoldenState {
    param([Parameter(Mandatory)]$State)
    $State | ConvertTo-Json -Depth 6 | Set-Content -LiteralPath (Join-Path (Get-MvlHome) 'golden.json') -Encoding UTF8
}

function Set-MvlGoldenRunRecord {
    # Remembers the run building a kind (or forgets it, with -Clear) in golden.json, so following it can
    # be picked up again after the app is closed or the PC restarts. The run itself keeps going on GitHub.
    param([Parameter(Mandatory)][string]$Kind, $Run, [switch]$Clear, [string]$Conclusion)
    $s = Get-MvlGoldenState
    $builds = [ordered]@{}
    if ($s.PSObject.Properties['builds'] -and $s.builds) { foreach ($p in $s.builds.PSObject.Properties) { $builds[$p.Name] = $p.Value } }
    if ($Clear) {
        if ($builds.Contains($Kind)) {
            $last = [ordered]@{}
            if ($s.PSObject.Properties['lastBuilds'] -and $s.lastBuilds) { foreach ($p in $s.lastBuilds.PSObject.Properties) { $last[$p.Name] = $p.Value } }
            $done = $builds[$Kind]
            $last[$Kind] = [pscustomobject]@{ runId = $done.runId; url = $done.url; conclusion = $Conclusion; finishedUtc = (Get-Date).ToUniversalTime().ToString('o') }
            $builds.Remove($Kind)
            $s | Add-Member -NotePropertyName lastBuilds -NotePropertyValue ([pscustomobject]$last) -Force
        }
    } else {
        $builds[$Kind] = [pscustomobject]@{ runId = [long]$Run.databaseId; url = [string]$Run.url; startedUtc = (Get-Date).ToUniversalTime().ToString('o') }
    }
    $s | Add-Member -NotePropertyName builds -NotePropertyValue ([pscustomobject]$builds) -Force
    Save-MvlGoldenState $s
}

function Get-MvlGoldenActiveRun {
    # The remembered run of a kind, if GitHub still reports it as not finished; otherwise $null (and a
    # finished run is moved to lastBuilds with its result).
    param([Parameter(Mandatory)][string]$Kind)
    $s = Get-MvlGoldenState
    if (-not ($s -and $s.PSObject.Properties['builds'] -and $s.builds -and $s.builds.PSObject.Properties[$Kind])) { return $null }
    $rec = $s.builds.$Kind
    $v = (Invoke-MvlGh -Arguments @('run', 'view', "$($rec.runId)", '--repo', $s.repo, '--json', 'status,conclusion') -AllowFailure)
    if ($v.ExitCode -ne 0) { Set-MvlGoldenRunRecord -Kind $Kind -Clear -Conclusion 'not found'; return $null }
    $j = $v.StdOut | ConvertFrom-Json
    if ($j.status -eq 'completed') { Set-MvlGoldenRunRecord -Kind $Kind -Clear -Conclusion $j.conclusion; return $null }
    return [pscustomobject]@{ databaseId = [long]$rec.runId; url = [string]$rec.url }
}

function Watch-MvlGoldenRun {
    # Follows a run to its end, reporting each finished step. Safe to stop and start again at any time:
    # nothing here changes the run, and the record in golden.json is only cleared once it has finished.
    param([Parameter(Mandatory)]$State, [Parameter(Mandatory)][string]$Kind, [Parameter(Mandatory)]$Run, [switch]$VerifyOnly)
    if ($VerifyOnly) { Write-MvlPhase "Following verification at $($Run.url). The run keeps going if this command closes." }
    else { Write-MvlPhase "Following $($Run.url). The build keeps running on GitHub if this app is closed or the PC restarts; the app picks it up again when it opens." }
    $seen = @{}
    while ($true) {
        # Following never gives up on GitHub being unwell (seen 2026-12-01: one bad answer ended it after 50
        # minutes while the build went on to finish). Only a real answer stops it.
        $q = Invoke-MvlGh -Arguments @('run', 'view', "$($Run.databaseId)", '--repo', $State.repo, '--json', 'status,conclusion,jobs') -AllowFailure
        if ($q.ExitCode -ne 0) {
            if (-not (Test-MvlGhTransient $q.StdErr)) { throw "gh run view failed: $(($q.StdErr + ' ' + $q.StdOut).Trim())" }
            Write-MvlPhase 'GitHub is not answering properly; still following, trying again in a minute.' warn
            Start-Sleep -Seconds 60
            continue
        }
        $v = $q.StdOut | ConvertFrom-Json
        foreach ($step in @($v.jobs | ForEach-Object { $_.steps })) {
            $k = "$($step.number)-$($step.status)-$($step.conclusion)"
            if ($step.status -eq 'completed' -and -not $seen.ContainsKey($k)) {
                $seen[$k] = $true
                Write-MvlPhase "$($step.name): $($step.conclusion)" $(if ($step.conclusion -eq 'success' -or $step.conclusion -eq 'skipped') { 'ok' } else { 'fail' })
            }
        }
        if ($v.status -eq 'completed') {
            if (-not $VerifyOnly) { Set-MvlGoldenRunRecord -Kind $Kind -Clear -Conclusion $v.conclusion }
            if ($v.conclusion -ne 'success') { throw "The golden image build ended with '$($v.conclusion)': $($Run.url)" }
            if ($VerifyOnly) {
                if (-not @($v.jobs | ForEach-Object { $_.steps } | Where-Object { $_.name -ceq 'Verify the generated disk' -and $_.conclusion -ceq 'success' }).Count) {
                    throw "Verification completed without a successful disk-check step: $($Run.url)"
                }
                Write-MvlPhase "The $Kind golden image was verified without publishing: $($Run.url)" ok
                return [pscustomobject]@{ repo = $State.repo; kind = $Kind; runId = $Run.databaseId; url = $Run.url; verifyOnly = $true; verified = $true }
            }
            Write-MvlPhase "The $Kind golden image build finished: $($Run.url)" ok
            return [pscustomobject]@{ repo = $State.repo; kind = $Kind; runId = $Run.databaseId; url = $Run.url }
        }
        Start-Sleep -Seconds $(if ($Kind -eq 'test') { 10 } else { 60 })
    }
}

function Start-MvlGoldenBuild {
    # Starts the workflow on the public runner and follows it. If a build of this kind is already running
    # (started before the app was closed or the PC restarted), it is followed instead of starting another.
    param([ValidateSet('test', 'configmgr', 'exchange')][string]$Kind = 'test', [switch]$VerifyOnly)
    $s = Get-MvlGoldenState
    if (-not $s) { throw 'Set up golden image builds first (mvl golden setup).' }
    if (-not $VerifyOnly -and $Kind -ne 'test' -and -not ($s.PSObject.Properties['adminPassword'] -and $s.adminPassword)) { throw 'Set up golden image builds again with your Administrator password first; a Windows image needs it.' }
    $active = if (-not $VerifyOnly) { Get-MvlGoldenActiveRun -Kind $Kind }
    if ($active) {
        Write-MvlPhase "A $Kind build is already running on GitHub; following it instead of starting another." ok
        return (Watch-MvlGoldenRun -State $s -Kind $Kind -Run $active)
    }
    $requestId = [guid]::NewGuid().ToString('N')
    $title = if ($VerifyOnly) { "Golden image $Kind verify [$requestId]" } else { "Golden image $Kind [$requestId]" }
    $arguments = @('workflow', 'run', 'golden-image.yml', '--repo', $s.repo, '-f', "kind=$Kind", '-f', "request_id=$requestId")
    if ($VerifyOnly) { $arguments += '-f', 'verify_only=true' }
    Invoke-MvlGh -Arguments $arguments | Out-Null
    Write-MvlPhase "Started the $Kind golden image build on $($s.repo)."
    $run = $null
    for ($i = 0; $i -lt 30 -and -not $run; $i++) {
        Start-Sleep -Seconds 4
        $list = (Invoke-MvlGh -Arguments @('run', 'list', '--repo', $s.repo, '--workflow', 'golden-image.yml', '--event', 'workflow_dispatch', '--limit', '30', '--json', 'databaseId,displayTitle,url')).StdOut | ConvertFrom-Json
        $matchingRuns = @($list | Where-Object { $_.displayTitle -ceq $title })
        if ($matchingRuns.Count -gt 1) { throw "More than one GitHub run matched the dispatched $Kind request." }
        if ($matchingRuns.Count -eq 1) { $run = $matchingRuns[0] }
    }
    if (-not $run) { throw "The build was requested but no run appeared on $($s.repo) within two minutes." }
    if (-not $VerifyOnly) { Set-MvlGoldenRunRecord -Kind $Kind -Run $run }
    return (Watch-MvlGoldenRun -State $s -Kind $Kind -Run $run -VerifyOnly:$VerifyOnly)
}

function Resume-MvlGoldenBuild {
    # Picks up following every build still running on GitHub; used when the app opens.
    param([ValidateSet('test', 'configmgr', 'exchange')][string]$Kind = 'configmgr')
    $s = Get-MvlGoldenState
    if (-not $s) { throw 'Set up golden image builds first (mvl golden setup).' }
    $active = Get-MvlGoldenActiveRun -Kind $Kind
    if (-not $active) {
        $s = Get-MvlGoldenState
        $last = if ($s.PSObject.Properties['lastBuilds'] -and $s.lastBuilds -and $s.lastBuilds.PSObject.Properties[$Kind]) { $s.lastBuilds.$Kind } else { $null }
        if ($last) { Write-MvlPhase "No $Kind build is running. The last one ended with '$($last.conclusion)': $($last.url)" $(if ($last.conclusion -eq 'success') { 'ok' } else { 'warn' }) }
        else { Write-MvlPhase "No $Kind build is running." }
        return [pscustomobject]@{ kind = $Kind; running = $false; last = $last }
    }
    return (Watch-MvlGoldenRun -State $s -Kind $Kind -Run $active)
}

function Save-MvlGoldenImage {
    # Downloads the latest ciphertext of a kind and decrypts it with this PC's key. A test image is then
    # regenerated from its seed and compared byte for byte, and removed again.
    param([ValidateSet('test', 'configmgr', 'exchange')][string]$Kind = 'test', [switch]$SkipHashes, [switch]$AlreadyDownloaded)
    $s = Get-MvlGoldenState
    if (-not $s -and -not $AlreadyDownloaded) { throw 'Set up golden image builds first (mvl golden setup).' }
    $ref = if ($AlreadyDownloaded) { 'downloaded by hand' } else { "ghcr.io/$($s.repo.ToLowerInvariant())/golden-$Kind`:latest" }
    $dir = Join-Path (Get-MvlGoldenDir) $Kind
    $dl = Join-Path $dir 'download'
    New-Item -ItemType Directory -Path $dl -Force | Out-Null
    if (-not $AlreadyDownloaded) {
    Write-MvlPhase "Downloading $ref."
    if ($SkipHashes) { Write-MvlPhase 'Check download hashes is off: the parts are not checked against their registry SHA-256. Decryption still authenticates every part.' warn }
    $pullArgs = @('pull', $ref, $dl); if ($SkipHashes) { $pullArgs += '--skip-hashes' }
    (Invoke-MvlNodeScript -Script 'golden-oci.mjs' -Arguments $pullArgs).Trim() -split "`n" | ForEach-Object { if ($_.Trim()) { Write-MvlPhase $_.Trim() } }
    }
    if ($Kind -ne 'test') {
        # A real image: decompress while decrypting and drop each part once it is authenticated, so the
        # disk never has to hold the parts and the finished image together.
        $info = Get-Content -LiteralPath (Join-Path $dl 'golden.image.json') -Raw | ConvertFrom-Json
        if ($info.file -notmatch '\Agolden-[a-z]+\.vmdk\z') { throw "The image names an unexpected file: $($info.file)" }
        $free = (Get-PSDrive -Name $dir.Substring(0, 1)).Free
        if ($free -lt ([long]$info.bytes + 2GB)) { throw "The image needs $([math]::Round($info.bytes / 1GB, 1)) GB in $dir; $([math]::Round($free / 1GB, 1)) GB is free. Set MVL_GOLDEN_DIR to a folder on a drive with more room and download again." }
        $image = Join-Path $dir $info.file
        $sha = Unprotect-MvlGoldenImage -Manifest (Join-Path $dl 'golden.manifest.json') -Output $image -SkipPartHashes:$SkipHashes -Gunzip -RemoveParts
        $len = (Get-Item -LiteralPath $image).Length
        if ($len -ne [long]$info.bytes -or ($sha -ne $info.sha256)) { Remove-Item -LiteralPath $image -Force; throw 'The decrypted image does not match the size and SHA-256 its build recorded; it was deleted.' }
        Write-MvlPhase "The image matches the SHA-256 its build recorded: $image" ok
        $info | Add-Member -NotePropertyName path -NotePropertyValue $image -Force
        $info | Add-Member -NotePropertyName downloadedUtc -NotePropertyValue (Get-Date).ToUniversalTime().ToString('o') -Force
        $info | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $dir 'golden.image.json') -Encoding UTF8
        return [pscustomobject]@{ kind = $Kind; ref = $ref; image = $image; bytes = $len; verified = $true }
    }
    $image = Join-Path $dir "golden-$Kind.img"
    $null = Unprotect-MvlGoldenImage -Manifest (Join-Path $dl 'golden.manifest.json') -Output $image -SkipPartHashes:$SkipHashes
    $result = [pscustomobject]@{ kind = $Kind; ref = $ref; image = $image; bytes = (Get-Item -LiteralPath $image).Length; verified = $null }
    if ($Kind -eq 'test') {
        $t = Get-Content -LiteralPath (Join-Path $dl 'golden.test.json') -Raw | ConvertFrom-Json
        $check = Invoke-MvlNodeScript -Arguments @('checktest', $image, "$($t.bytes)", $t.seed)
        Write-MvlPhase $check.Trim() ok
        $result.verified = $true
        Remove-Item -LiteralPath $image -Force
        $result.image = $null
    }
    return $result
}

function Get-MvlGoldenServerImage {
    # The downloaded and verified image of one kind on this PC, or nothing.
    param([ValidateSet('configmgr', 'exchange')][string]$Kind = 'configmgr')
    $file = Join-Path (Join-Path (Get-MvlGoldenDir) $Kind) 'golden.image.json'
    if (-not (Test-Path -LiteralPath $file)) { return $null }
    try { $info = Get-Content -LiteralPath $file -Raw | ConvertFrom-Json } catch { return $null }
    if (-not ($info.PSObject.Properties['path'] -and $info.path -and $info.sha256 -match '\A[0-9a-f]{64}\z')) { return $null }
    if (-not (Test-Path -LiteralPath $info.path) -or (Get-Item -LiteralPath $info.path).Length -ne [long]$info.bytes) { return $null }
    return $info
}
