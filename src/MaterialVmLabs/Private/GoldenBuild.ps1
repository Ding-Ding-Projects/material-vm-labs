Set-StrictMode -Version 2.0

# Sets up, runs and downloads golden image builds in a public repository of the signed-in GitHub
# account, through the GitHub CLI only. The repository holds the workflow and the encryption script; the
# runner gets only this PC's public key (a repository secret) and publishes only ciphertext to the
# GitHub Container Registry. See Golden.ps1 for the key.

$script:MvlGoldenKinds = @('test', 'configmgr')
$script:MvlGoldenRepoDefault = 'material-vm-labs-golden'

function Get-MvlGh {
    $cmd = Get-Command gh.exe -ErrorAction SilentlyContinue
    if (-not $cmd) { throw 'The GitHub CLI (gh) is not installed. Install it, sign in with "gh auth login", and try again.' }
    return $cmd.Source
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
        '.github/workflows/golden-image.yml' = Join-Path $script:MvlModuleRoot 'Golden\template\golden-image.yml'
        'golden/golden-crypto.mjs'           = Join-Path $script:MvlModuleRoot 'Golden\golden-crypto.mjs'
        'golden/golden-prep.ps1'             = Join-Path $script:MvlModuleRoot 'Golden\template\golden-prep.ps1'
        'golden/golden-autounattend.xml'     = Join-Path $script:MvlModuleRoot 'Golden\template\golden-autounattend.xml'
        'README.md'                          = Join-Path $script:MvlModuleRoot 'Golden\template\README.md'
    }
    foreach ($k in $files.Keys) {
        Set-MvlGoldenFile -Repo $repo -Path $k -Bytes ([IO.File]::ReadAllBytes($files[$k])) -Message "Update $k from Material VM Labs"
        Write-MvlPhase "Wrote $k." ok
    }
    Invoke-MvlGh -Arguments @('secret', 'set', 'MVL_GOLDEN_PUBLIC_KEY', '--repo', $repo) -StandardInput $key.publicKey | Out-Null
    Write-MvlPhase "Set this PC's public key (id $($key.keyId)) as the MVL_GOLDEN_PUBLIC_KEY secret. The private key stays on this PC." ok
    if ($AdministratorPassword) {
        Invoke-MvlGh -Arguments @('secret', 'set', 'MVL_GOLDEN_ADMIN_PASSWORD', '--repo', $repo) -StandardInput $AdministratorPassword | Out-Null
        Write-MvlPhase 'Set your Administrator password as the MVL_GOLDEN_ADMIN_PASSWORD secret. GitHub stores it encrypted and never shows it again; it is not written anywhere else.' ok
    }
    $hasPw = [bool]$AdministratorPassword
    if (-not $hasPw) {
        $old = Get-MvlGoldenState
        $hasPw = [bool]($old -and $old.repo -eq $repo -and $old.PSObject.Properties['adminPassword'] -and $old.adminPassword)
    }
    $state = [pscustomobject]@{ repo = $repo; owner = $owner; keyId = $key.keyId; created = $created; adminPassword = $hasPw; setupUtc = (Get-Date).ToUniversalTime().ToString('o') }
    $state | ConvertTo-Json | Set-Content -LiteralPath (Join-Path (Get-MvlHome) 'golden.json') -Encoding UTF8
    return $state
}

function Start-MvlGoldenBuild {
    # Starts the workflow on the public runner and follows it to the end, reporting each step.
    param([ValidateSet('test', 'configmgr')][string]$Kind = 'test')
    $s = Get-MvlGoldenState
    if (-not $s) { throw 'Set up golden image builds first (mvl golden setup).' }
    if ($Kind -ne 'test' -and -not ($s.PSObject.Properties['adminPassword'] -and $s.adminPassword)) { throw 'Set up golden image builds again with your Administrator password first; a Windows image needs it.' }
    $since = (Get-Date).ToUniversalTime().AddSeconds(-5)
    Invoke-MvlGh -Arguments @('workflow', 'run', 'golden-image.yml', '--repo', $s.repo, '-f', "kind=$Kind") | Out-Null
    Write-MvlPhase "Started the $Kind golden image build on $($s.repo)."
    $run = $null
    for ($i = 0; $i -lt 30 -and -not $run; $i++) {
        Start-Sleep -Seconds 4
        $list = (Invoke-MvlGh -Arguments @('run', 'list', '--repo', $s.repo, '--workflow', 'golden-image.yml', '--event', 'workflow_dispatch', '--limit', '5', '--json', 'databaseId,createdAt,url')).StdOut | ConvertFrom-Json
        $run = @($list | Where-Object { ([datetime]$_.createdAt).ToUniversalTime() -ge $since } | Sort-Object createdAt -Descending) | Select-Object -First 1
    }
    if (-not $run) { throw "The build was requested but no run appeared on $($s.repo) within two minutes." }
    Write-MvlPhase "Following $($run.url)"
    $seen = @{}
    while ($true) {
        $v = (Invoke-MvlGh -Arguments @('run', 'view', "$($run.databaseId)", '--repo', $s.repo, '--json', 'status,conclusion,jobs')).StdOut | ConvertFrom-Json
        foreach ($step in @($v.jobs | ForEach-Object { $_.steps })) {
            $k = "$($step.number)-$($step.status)-$($step.conclusion)"
            if ($step.status -eq 'completed' -and -not $seen.ContainsKey($k)) {
                $seen[$k] = $true
                Write-MvlPhase "$($step.name): $($step.conclusion)" $(if ($step.conclusion -eq 'success' -or $step.conclusion -eq 'skipped') { 'ok' } else { 'fail' })
            }
        }
        if ($v.status -eq 'completed') {
            if ($v.conclusion -ne 'success') { throw "The golden image build ended with '$($v.conclusion)': $($run.url)" }
            Write-MvlPhase "The $Kind golden image build finished: $($run.url)" ok
            return [pscustomobject]@{ repo = $s.repo; kind = $Kind; runId = $run.databaseId; url = $run.url }
        }
        Start-Sleep -Seconds $(if ($Kind -eq 'test') { 10 } else { 60 })
    }
}

function Save-MvlGoldenImage {
    # Downloads the latest ciphertext of a kind and decrypts it with this PC's key. A test image is then
    # regenerated from its seed and compared byte for byte, and removed again.
    param([ValidateSet('test', 'configmgr')][string]$Kind = 'test', [switch]$SkipHashes)
    $s = Get-MvlGoldenState
    if (-not $s) { throw 'Set up golden image builds first (mvl golden setup).' }
    $ref = "ghcr.io/$($s.repo.ToLowerInvariant())/golden-$Kind`:latest"
    $dir = Join-Path (Get-MvlGoldenDir) $Kind
    $dl = Join-Path $dir 'download'
    New-Item -ItemType Directory -Path $dl -Force | Out-Null
    Write-MvlPhase "Downloading $ref."
    if ($SkipHashes) { Write-MvlPhase 'Check download hashes is off: the parts are not checked against their registry SHA-256. Decryption still authenticates every part.' warn }
    $pullArgs = @('pull', $ref, $dl); if ($SkipHashes) { $pullArgs += '--skip-hashes' }
    (Invoke-MvlNodeScript -Script 'golden-oci.mjs' -Arguments $pullArgs).Trim() -split "`n" | ForEach-Object { if ($_.Trim()) { Write-MvlPhase $_.Trim() } }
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
