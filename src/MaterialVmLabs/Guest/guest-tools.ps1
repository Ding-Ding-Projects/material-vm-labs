# Installs the owner's tools inside a lab machine set up "for you": Chocolatey, Git, Node.js, the
# GitHub CLI, the Codex CLI (npm @openai/codex) and the Codex desktop app (Microsoft Store
# 9PLM9XGG6VKS through winget, the route OpenAI documents).
#
# Honest and robust on a fresh first boot:
# - It waits for the network first (DNS and HTTPS to the real download hosts, bounded, with backoff)
#   and shows "waiting for the network" instead of failing everything.
# - Each tool has routes tried in order: Chocolatey, then winget, then the vendor's own signed
#   installer (Git for Windows and the GitHub CLI from their GitHub releases, Node.js LTS from
#   nodejs.org with its SHASUMS256 check). A downloaded installer runs only when its Authenticode
#   signature is Valid.
# - A tool counts as installed when it is found afterwards: on PATH (refreshed from the registry) or
#   in its known install folder. Installed but not yet on this session's PATH is not a failure.
# - The real reason for a failure is recorded per tool in setup-state.json: what each route did, its
#   exit code and the last meaningful lines of its output (redacted and shortened). A tool whose
#   prerequisite failed is "blocked" with the prerequisite named.
# - Idempotent: tools already present are recorded as done and skipped, so running it again (Retry in
#   the Setup app) only works on what failed or was blocked.
# Progress goes to C:\ProgramData\MaterialVmLabs\setup-state.json, which the Setup app reads, so
# closing Setup never stops this script. Windows PowerShell 5.1, runs in the guest only.
# -DefineOnly loads the functions without running anything (used by the test suite).
param([string]$Seed = 'C:\MaterialVmLabs\seed.json', [switch]$DefineOnly)
$ErrorActionPreference = 'Continue'
$dir = 'C:\ProgramData\MaterialVmLabs'
$statePath = Join-Path $dir 'setup-state.json'
$log = Join-Path $dir 'guest-tools.log'

$script:Order = @('choco', 'git', 'node', 'gh', 'cli', 'desktop')
$script:Names = @{ choco = 'Chocolatey'; git = 'Git'; node = 'Node.js'; gh = 'GitHub CLI'; cli = 'Codex CLI'; desktop = 'Codex desktop' }
# Prerequisites: the Codex CLI installs with npm, which comes with Node.js. Git, Node.js and the GitHub
# CLI have routes that do not need Chocolatey, so they are never blocked by it.
$script:Needs = @{ cli = @('node') }
$script:NetworkHosts = @('community.chocolatey.org', 'github.com', 'registry.npmjs.org')

# ---------------------------------------------------------------- pure helpers (tested)

# Removes anything that could be a credential from a line before it is stored: URL query strings,
# key=value pairs with sensitive names, bearer values and GitHub token shapes.
function Protect-MvlLine([string]$Line) {
    if ($null -eq $Line) { return '' }
    $t = $Line -replace '(https?://[^\s?#"'']+)\?[^\s"'']*', '$1?[removed]'
    $t = $t -replace '(?i)\b(token|secret|apikey|api_key|access_key|sig|signature|auth|authorization|credential)(\s*[=:]\s*)\S+', '$1$2[removed]'
    $t = $t -replace '(?i)\bbearer\s+\S+', 'Bearer [removed]'
    $t = $t -replace '\b(gh[pousr]_[A-Za-z0-9]{16,}|github_pat_[A-Za-z0-9_]{16,})\b', '[removed]'
    return $t
}

# The last meaningful lines of an install's output: no blank, spinner or progress-bar lines, no
# repeats, each line shortened, credentials removed.
function Get-MvlMeaningfulLines([object[]]$Lines, [int]$Max = 12, [int]$Width = 300) {
    $out = New-Object System.Collections.Generic.List[string]
    foreach ($raw in @($Lines)) {
        if ($null -eq $raw) { continue }
        foreach ($part in ("$raw" -split "`r?`n")) {
            $l = ($part -replace '[\x00-\x08\x0B-\x1F]', '').Trim()
            if (-not $l) { continue }
            if ($l -match '^[\s\-\\|/.]*$') { continue }                       # spinner frames
            if ($l -match '^[\s\u2580-\u259F#=\-\[\]>]*\d{0,3}(\.\d+)?\s*%?\s*$') { continue } # progress bars
            if ($l -match '^\s*[\d.]+\s*(B|KB|MB|GB)\s*/\s*[\d.]+\s*(B|KB|MB|GB)\s*$') { continue }
            $l = Protect-MvlLine $l
            if ($l.Length -gt $Width) { $l = $l.Substring(0, $Width - 1) + [char]0x2026 }
            if ($out.Count -and $out[$out.Count - 1] -eq $l) { continue }
            $out.Add($l)
        }
    }
    if ($out.Count -gt $Max) { return @($out.GetRange($out.Count - $Max, $Max)) }
    return @($out)
}

# Seconds to wait before network probe number $Attempt (1-based): 5, 10, 20, 30, then 60.
function Get-MvlNetworkBackoff([int]$Attempt) {
    $steps = @(5, 10, 20, 30, 60)
    if ($Attempt -lt 1) { return $steps[0] }
    return $steps[[Math]::Min($Attempt, $steps.Count) - 1]
}

# The prerequisite that stops a tool, or $null. $Items maps key -> @{ status = ... }.
function Get-MvlBlocker([string]$Key, $Items) {
    foreach ($need in @($script:Needs[$Key])) {
        if (-not $need) { continue }
        $st = $Items[$need].status
        if ($st -ne 'done') { return $need }
    }
    return $null
}

# Folders a tool installs into when it is not (yet) on PATH.
function Get-MvlKnownToolPaths([string]$Key) {
    $pf = $env:ProgramFiles; if (-not $pf) { $pf = 'C:\Program Files' }
    $pf86 = ${env:ProgramFiles(x86)}; if (-not $pf86) { $pf86 = 'C:\Program Files (x86)' }
    $data = $env:ProgramData; if (-not $data) { $data = 'C:\ProgramData' }
    $roaming = $env:APPDATA
    switch ($Key) {
        'choco' { return @((Join-Path $data 'chocolatey\bin\choco.exe')) }
        'git' { return @((Join-Path $pf 'Git\cmd\git.exe'), (Join-Path $pf86 'Git\cmd\git.exe')) }
        'node' { return @((Join-Path $pf 'nodejs\node.exe'), (Join-Path $pf86 'nodejs\node.exe')) }
        'npm' { return @((Join-Path $pf 'nodejs\npm.cmd'), (Join-Path $pf86 'nodejs\npm.cmd')) }
        'gh' { return @((Join-Path $pf 'GitHub CLI\gh.exe'), (Join-Path $pf86 'GitHub CLI\gh.exe')) }
        'cli' { if ($roaming) { return @((Join-Path $roaming 'npm\codex.cmd')) } else { return @() } }
        default { return @() }
    }
}

# One readable reason from what each route did, for example
# "Chocolatey: exit 1 after 3 attempts. winget: not available. Git for Windows installer: download failed (...)".
function Format-MvlReason([object[]]$Trail) {
    $parts = @($Trail | Where-Object { $_ } | ForEach-Object { "$_".Trim().TrimEnd('.') })
    if (-not $parts.Count) { return 'No install route ran.' }
    return (($parts -join '. ') + '.')
}

if ($DefineOnly) { return }

# ---------------------------------------------------------------- state

New-Item -ItemType Directory -Path $dir -Force | Out-Null
Start-Transcript -Path $log -Append | Out-Null
$tls = [Net.SecurityProtocolType]::Tls12
try { $tls = $tls -bor [Net.SecurityProtocolType]'Tls13' } catch { }
[Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor $tls
$ProgressPreference = 'SilentlyContinue'

$seedObj = $null
if (Test-Path -LiteralPath $Seed) { try { $seedObj = Get-Content -LiteralPath $Seed -Raw | ConvertFrom-Json } catch { Write-Host "seed: unreadable ($($_.Exception.Message))" } }

# Start from the previous run, so a retry keeps what is done and only works on the rest.
$previous = $null
if (Test-Path -LiteralPath $statePath) { try { $previous = Get-Content -LiteralPath $statePath -Raw | ConvertFrom-Json } catch { } }
$items = [ordered]@{}
foreach ($k in $script:Order) {
    $items[$k] = [ordered]@{ status = 'pending'; detail = ''; version = ''; exitCode = $null; attempts = 0; route = ''; output = '' }
    if ($previous -and $previous.items -and $previous.items.$k -and $previous.items.$k.status -in @('failed', 'blocked')) {
        $items[$k].detail = 'queued for retry'
    }
}
$shared = $null
if ($seedObj -and $seedObj.share) { $shared = [ordered]@{ guestPath = $seedObj.share.guestPath; hostPath = $seedObj.share.hostPath; shortcut = $true } }
$network = [ordered]@{ status = 'checking'; detail = ''; checkedUtc = '' }

function Save-State([bool]$Running) {
    $o = [ordered]@{
        schema = 1
        name = $(if ($seedObj) { $seedObj.name } else { $env:COMPUTERNAME })
        hypervisor = $(if ($seedObj) { $seedObj.hypervisor } else { '' })
        owner = $(if ($seedObj -and $seedObj.owner) { $seedObj.owner } else { 'you' })
        updatedUtc = (Get-Date).ToUniversalTime().ToString('o')
        running = $Running
        network = $network
        items = $items
        shared = $shared
        log = $log
    }
    $tmp = "$statePath.tmp"
    try {
        $o | ConvertTo-Json -Depth 6 | Set-Content -LiteralPath $tmp -Encoding UTF8
        Move-Item -LiteralPath $tmp -Destination $statePath -Force
    } catch { Write-Host "state: could not be written ($($_.Exception.Message))" }
}

function Update-Path {
    $m = [Environment]::GetEnvironmentVariable('Path', 'Machine'); $u = [Environment]::GetEnvironmentVariable('Path', 'User')
    $env:Path = "$m;$u;$env:APPDATA\npm"
}

# ---------------------------------------------------------------- per-tool output capture

$script:out = New-Object System.Collections.Generic.List[string]
$script:trail = New-Object System.Collections.Generic.List[string]
$script:code = $null
$script:attempts = 0
$script:route = ''
$script:current = ''

function Add-Out([string]$Line) {
    Write-Host $Line
    [void]$script:out.Add($Line)
}
function Add-Trail([string]$Text) { [void]$script:trail.Add($Text); Add-Out "-> $Text" }
function Set-Running([string]$Text) {
    if ($script:current) { $items[$script:current].detail = $Text; Save-State $true }
}

# Runs a native command, captures every line, returns its exit code.
function Invoke-Native([string]$Prefix, [string]$File, [string[]]$Arguments) {
    $script:attempts++
    $lines = @()
    try { $lines = @(& $File @Arguments 2>&1 | ForEach-Object { "$_" }) }
    catch { $lines = @("could not start: $($_.Exception.Message)"); $global:LASTEXITCODE = -1 }
    $c = $LASTEXITCODE
    foreach ($l in $lines) { if ("$l".Trim()) { Add-Out "${Prefix}: $l" } }
    $script:code = $c
    return $c
}

# Runs an installer process and waits; returns its exit code.
function Invoke-Installer([string]$Prefix, [string]$File, [string]$ArgumentText, [string]$LogFile) {
    $script:attempts++
    try {
        $p = Start-Process -FilePath $File -ArgumentList $ArgumentText -Wait -PassThru -WindowStyle Hidden
        $c = $p.ExitCode
    } catch { Add-Out "${Prefix}: could not start: $($_.Exception.Message)"; $c = -1 }
    Add-Out "${Prefix}: exit $c"
    if ($LogFile -and (Test-Path -LiteralPath $LogFile) -and $c -ne 0 -and $c -ne 3010) {
        $tail = @(Get-Content -LiteralPath $LogFile -ErrorAction SilentlyContinue | Where-Object { $_ -match '(?i)error|fail|return value 3|denied|cannot' } | Select-Object -Last 6)
        foreach ($l in $tail) { Add-Out "${Prefix} log: $l" }
    }
    $script:code = $c
    return $c
}

function Get-Download([string]$Uri, [string]$OutFile) {
    Invoke-WebRequest -UseBasicParsing -Uri $Uri -OutFile $OutFile -TimeoutSec 900 -Headers @{ 'User-Agent' = 'MaterialVmLabs-guest-tools' }
}
function Get-Json([string]$Uri) {
    $r = Invoke-WebRequest -UseBasicParsing -Uri $Uri -TimeoutSec 60 -Headers @{ 'User-Agent' = 'MaterialVmLabs-guest-tools'; 'Accept' = 'application/json' }
    return ($r.Content | ConvertFrom-Json)
}

# A downloaded installer runs only with a Valid Authenticode signature.
function Test-Signed([string]$Prefix, [string]$Path) {
    $s = Get-AuthenticodeSignature -LiteralPath $Path
    if ($s.Status -ne 'Valid') { Add-Out "${Prefix}: signature $($s.Status) ($($s.StatusMessage)); not run"; return $false }
    $who = if ($s.SignerCertificate) { $s.SignerCertificate.Subject } else { 'unknown signer' }
    Add-Out "${Prefix}: signature Valid ($who)"
    return $true
}

# ---------------------------------------------------------------- finding tools

function Get-ToolVersion([string]$Path, [string[]]$Arguments) {
    # Collect every line first: piping a native command into Select-Object -First stops it early and
    # leaves $LASTEXITCODE wrong, which marked installed tools as failed (seen 2026-11-19).
    try {
        $lines = @(& $Path @Arguments 2>$null)
        $c = $LASTEXITCODE
        $first = $lines | Where-Object { "$_".Trim() } | Select-Object -First 1
        if ($c -eq 0 -and $first) { return ([string]$first).Trim() }
    } catch { }
    return $null
}

# Returns @{ version; path; onPath } or $null. Looks on PATH first, then in the known folders.
function Find-Tool([string]$Key, [string]$Command, [string[]]$Arguments) {
    Update-Path
    $c = Get-Command $Command -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($c) {
        $v = Get-ToolVersion $c.Source $Arguments
        if ($v) { return @{ version = $v; path = $c.Source; onPath = $true } }
    }
    foreach ($p in Get-MvlKnownToolPaths $Key) {
        if (-not (Test-Path -LiteralPath $p)) { continue }
        $v = Get-ToolVersion $p $Arguments
        if ($v) {
            # Usable now in this script, and on PATH for new sessions once Windows refreshes it.
            $env:Path = (Split-Path -Parent $p) + ';' + $env:Path
            return @{ version = $v; path = $p; onPath = $false }
        }
    }
    return $null
}

$script:Probe = @{
    choco = { $f = Find-Tool 'choco' 'choco.exe' @('--version'); $f }
    git = { $f = Find-Tool 'git' 'git.exe' @('--version'); if ($f) { $f.version = $f.version -replace '^git version ', '' }; $f }
    node = { $f = Find-Tool 'node' 'node.exe' @('--version'); if ($f) { $f.version = $f.version.TrimStart('v') }; $f }
    gh = { $f = Find-Tool 'gh' 'gh.exe' @('--version'); if ($f) { $f.version = (($f.version -split ' ') | Select-Object -Index 2) }; $f }
    cli = { Find-Tool 'cli' 'codex.cmd' @('--version') }
    desktop = {
        # Judge by what is registered, not by what winget prints: the Store can report success and
        # still be finishing in its own queue.
        $pkg = Get-AppxPackage -ErrorAction SilentlyContinue | Where-Object { $_.Name -match 'Codex' } | Select-Object -First 1
        if ($pkg) { @{ version = "$($pkg.Name) $($pkg.Version)"; path = $pkg.InstallLocation; onPath = $true } }
    }
}

# ---------------------------------------------------------------- one tool

function Step([string]$Key, [scriptblock]$Install) {
    $it = $items[$Key]
    $found = & $script:Probe[$Key]
    if ($found) {
        $it.status = 'done'; $it.version = "$($found.version)"; $it.detail = 'already installed'; $it.exitCode = 0; $it.output = ''
        Save-State $true; return
    }
    $blocker = Get-MvlBlocker $Key $items
    if ($blocker) {
        $it.status = 'blocked'; $it.detail = "blocked: needs $($script:Names[$blocker]), which did not install"; $it.exitCode = $null; $it.output = ''
        Write-Host "$Key blocked by $blocker"
        Save-State $true; return
    }
    $script:out.Clear(); $script:trail.Clear(); $script:code = $null; $script:attempts = 0; $script:route = ''; $script:current = $Key
    $it.status = 'running'; $it.detail = 'installing'; $it.output = ''; Save-State $true
    try { & $Install } catch { Add-Trail "install stopped: $($_.Exception.Message.Split([char]10)[0])" }
    $found = & $script:Probe[$Key]
    $it.attempts = $script:attempts
    $it.route = $script:route
    if ($found) {
        $it.status = 'done'; $it.version = "$($found.version)"; $it.exitCode = $(if ($null -ne $script:code) { $script:code } else { 0 })
        $it.detail = $(if ($script:route) { "installed with $($script:route)" } else { 'installed' })
        if (-not $found.onPath) { $it.detail += "; found in $(Split-Path -Parent $found.path), which new windows pick up from PATH" }
        $it.output = ''
    } else {
        $it.status = 'failed'
        $it.exitCode = $script:code
        $it.detail = Format-MvlReason $script:trail
        $it.output = (@(Get-MvlMeaningfulLines $script:out 12 300) -join "`n")
        if ($it.detail.Length -gt 1200) { $it.detail = $it.detail.Substring(0, 1199) + [char]0x2026 }
    }
    $script:current = ''
    Save-State $true
}

# ---------------------------------------------------------------- routes

$choco = 'C:\ProgramData\chocolatey\bin\choco.exe'

# The Chocolatey feed sometimes fails a dependency lookup on a fresh host (seen 2026-11-19 with git);
# each package gets up to three attempts. Returns $true when the command reported success.
function Install-WithChoco([string]$Package) {
    if (-not (Test-Path -LiteralPath $choco)) { Add-Trail 'Chocolatey: not available, skipped'; return $false }
    $c = $null
    for ($i = 1; $i -le 3; $i++) {
        Set-Running "installing with Chocolatey (attempt $i of 3)"
        $c = Invoke-Native 'choco' $choco @('install', $Package, '-y', '--no-progress')
        if ($c -eq 0) { $script:route = 'Chocolatey'; return $true }
        if ($i -lt 3) { Start-Sleep -Seconds 20 }
    }
    Add-Trail "Chocolatey: choco install $Package exited $c after 3 attempts"
    return $false
}

# winget, when present and its source answers.
$script:WingetState = $null
function Test-Winget {
    if ($null -ne $script:WingetState) { return $script:WingetState }
    $wg = Get-Command winget.exe -ErrorAction SilentlyContinue
    if (-not $wg) { $script:WingetState = 'winget: not available in this guest'; return $script:WingetState }
    $lines = @(& $wg.Source source update --name winget --disable-interactivity 2>&1 | ForEach-Object { "$_" })
    if ($LASTEXITCODE -ne 0) {
        $last = @(Get-MvlMeaningfulLines $lines 2 200) -join ' '
        $script:WingetState = "winget: its source did not answer (exit $LASTEXITCODE) $last".Trim()
        return $script:WingetState
    }
    $script:WingetState = 'ok'
    return 'ok'
}
function Install-WithWinget([string]$Id) {
    $t = Test-Winget
    if ($t -ne 'ok') { Add-Trail $t; return $false }
    Set-Running 'installing with winget'
    $wg = (Get-Command winget.exe).Source
    $c = Invoke-Native 'winget' $wg @('install', '--id', $Id, '-e', '--source', 'winget', '--silent', '--accept-package-agreements', '--accept-source-agreements', '--disable-interactivity')
    # 0x8A15002B: already installed, no newer version.
    if ($c -eq 0 -or $c -eq -1978335189) { $script:route = 'winget'; return $true }
    Add-Trail ("winget: install {0} exited {1} (0x{2})" -f $Id, $c, ([int64]$c -band 0xFFFFFFFF).ToString('X8'))
    return $false
}

function Get-Work([string]$Name) {
    $p = Join-Path $env:TEMP "mvl-tools\$Name"
    New-Item -ItemType Directory -Force -Path $p | Out-Null
    return $p
}

# Git for Windows: the newest 64-bit installer from github.com/git-for-windows/git releases.
function Install-GitFromVendor {
    Set-Running 'downloading the Git for Windows installer'
    try {
        $rel = Get-Json 'https://api.github.com/repos/git-for-windows/git/releases/latest'
        $asset = @($rel.assets | Where-Object { $_.name -match '^Git-[\d.]+(\.windows\.\d+)?-64-bit\.exe$' }) | Select-Object -First 1
        if (-not $asset) { Add-Trail "Git for Windows installer: no 64-bit installer in release $($rel.tag_name)"; return $false }
        $file = Join-Path (Get-Work 'git') $asset.name
        Get-Download $asset.browser_download_url $file
        Add-Out "git: downloaded $($asset.name)"
    } catch { Add-Trail "Git for Windows installer: download failed ($($_.Exception.Message.Split([char]10)[0]))"; return $false }
    if (-not (Test-Signed 'git' $file)) { Add-Trail 'Git for Windows installer: signature not Valid, not run'; return $false }
    Set-Running 'running the Git for Windows installer'
    $logFile = Join-Path (Get-Work 'git') 'install.log'
    $c = Invoke-Installer 'git' $file "/VERYSILENT /NORESTART /NOCANCEL /SP- /SUPPRESSMSGBOXES /LOG=`"$logFile`"" $logFile
    if ($c -eq 0) { $script:route = 'the Git for Windows installer'; return $true }
    Add-Trail "Git for Windows installer: exit $c"
    return $false
}

# Node.js LTS MSI from nodejs.org, checked against the release's SHASUMS256.txt and its signature.
function Install-NodeFromVendor {
    Set-Running 'downloading the Node.js LTS installer'
    try {
        $index = Get-Json 'https://nodejs.org/dist/index.json'
        $lts = @($index | Where-Object { $_.lts -and $_.lts -ne $false -and ($_.files -contains 'win-x64-msi') }) | Select-Object -First 1
        if (-not $lts) { Add-Trail 'Node.js installer: no LTS release with a 64-bit MSI in nodejs.org/dist/index.json'; return $false }
        $ver = $lts.version
        $name = "node-$ver-x64.msi"
        $work = Get-Work 'node'
        $file = Join-Path $work $name
        $sums = Join-Path $work 'SHASUMS256.txt'
        Get-Download "https://nodejs.org/dist/$ver/SHASUMS256.txt" $sums
        Get-Download "https://nodejs.org/dist/$ver/$name" $file
        Add-Out "node: downloaded $name"
    } catch { Add-Trail "Node.js installer: download failed ($($_.Exception.Message.Split([char]10)[0]))"; return $false }
    $line = Get-Content -LiteralPath $sums | Where-Object { $_ -match ("\s" + [regex]::Escape($name) + '$') } | Select-Object -First 1
    $want = if ($line) { ($line -split '\s+')[0].ToLowerInvariant() } else { '' }
    $have = (Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash.ToLowerInvariant()
    if (-not $want -or $want -ne $have) { Add-Trail "Node.js installer: SHA-256 does not match SHASUMS256.txt for $name, not run"; return $false }
    Add-Out "node: SHA-256 matches SHASUMS256.txt"
    if (-not (Test-Signed 'node' $file)) { Add-Trail 'Node.js installer: signature not Valid, not run'; return $false }
    Set-Running "running the Node.js $ver installer"
    $logFile = Join-Path $work 'install.log'
    $c = Invoke-Installer 'node' 'msiexec.exe' "/i `"$file`" /qn /norestart /l*v `"$logFile`"" $logFile
    if ($c -eq 0 -or $c -eq 3010) { $script:route = "the Node.js $ver installer"; return $true }
    Add-Trail "Node.js installer: msiexec exit $c"
    return $false
}

# GitHub CLI MSI from github.com/cli/cli releases, checked against the release checksums and its signature.
function Install-GhFromVendor {
    Set-Running 'downloading the GitHub CLI installer'
    try {
        $rel = Get-Json 'https://api.github.com/repos/cli/cli/releases/latest'
        $asset = @($rel.assets | Where-Object { $_.name -match '^gh_[\d.]+_windows_amd64\.msi$' }) | Select-Object -First 1
        if (-not $asset) { Add-Trail "GitHub CLI installer: no 64-bit MSI in release $($rel.tag_name)"; return $false }
        $work = Get-Work 'gh'
        $file = Join-Path $work $asset.name
        Get-Download $asset.browser_download_url $file
        Add-Out "gh: downloaded $($asset.name)"
        $sumAsset = @($rel.assets | Where-Object { $_.name -match '_checksums\.txt$' }) | Select-Object -First 1
        if ($sumAsset) {
            $sums = Join-Path $work 'checksums.txt'
            Get-Download $sumAsset.browser_download_url $sums
            $line = Get-Content -LiteralPath $sums | Where-Object { $_ -match ("\s" + [regex]::Escape($asset.name) + '$') } | Select-Object -First 1
            $want = if ($line) { ($line -split '\s+')[0].ToLowerInvariant() } else { '' }
            $have = (Get-FileHash -LiteralPath $file -Algorithm SHA256).Hash.ToLowerInvariant()
            if (-not $want -or $want -ne $have) { Add-Trail "GitHub CLI installer: SHA-256 does not match the release checksums, not run"; return $false }
            Add-Out 'gh: SHA-256 matches the release checksums'
        }
    } catch { Add-Trail "GitHub CLI installer: download failed ($($_.Exception.Message.Split([char]10)[0]))"; return $false }
    if (-not (Test-Signed 'gh' $file)) { Add-Trail 'GitHub CLI installer: signature not Valid, not run'; return $false }
    Set-Running 'running the GitHub CLI installer'
    $logFile = Join-Path $work 'install.log'
    $c = Invoke-Installer 'gh' 'msiexec.exe' "/i `"$file`" /qn /norestart /l*v `"$logFile`"" $logFile
    if ($c -eq 0 -or $c -eq 3010) { $script:route = 'the GitHub CLI installer'; return $true }
    Add-Trail "GitHub CLI installer: msiexec exit $c"
    return $false
}

# Each route stops the chain once the tool is actually found.
function Install-Chain([string]$Key, [scriptblock[]]$Routes) {
    foreach ($r in $Routes) {
        $ok = & $r
        if (& $script:Probe[$Key]) { return }
        if ($ok) { Add-Trail "$($script:route): reported success but $($script:Names[$Key]) was not found afterwards on PATH or in its install folder" }
    }
}

# ---------------------------------------------------------------- network

# $null when the host resolves and answers HTTPS (any HTTP status counts), otherwise the reason.
function Test-HostReachable([string]$HostName) {
    try { $null = [Net.Dns]::GetHostAddresses($HostName) }
    catch { return "$HostName does not resolve (DNS: $($_.Exception.InnerException.Message))" }
    try {
        $req = [Net.HttpWebRequest]::Create("https://$HostName/")
        $req.Method = 'HEAD'; $req.Timeout = 15000; $req.AllowAutoRedirect = $false; $req.UserAgent = 'MaterialVmLabs-guest-tools'
        $resp = $req.GetResponse(); $resp.Close(); return $null
    } catch {
        # PowerShell wraps the .NET error; an HTTP answer of any status still proves DNS, TLS and routing.
        $e = $_.Exception
        while ($e -and -not ($e -is [Net.WebException]) -and $e.InnerException) { $e = $e.InnerException }
        if ($e -is [Net.WebException] -and $e.Response) { $e.Response.Close(); return $null }
        if ($e -is [Net.WebException]) { return "HTTPS to $HostName failed ($($e.Status): $($e.Message))" }
        return "HTTPS to $HostName failed ($($e.Message))"
    }
}

# Waits up to $Minutes for every download host, probing with backoff. Never fails the run: when the
# network stays down the tools are still tried, and each records its own reason.
function Wait-Network([int]$Minutes = 10) {
    $deadline = (Get-Date).AddMinutes($Minutes)
    $attempt = 0
    while ($true) {
        $attempt++
        $problems = @($script:NetworkHosts | ForEach-Object { Test-HostReachable $_ } | Where-Object { $_ })
        $network.checkedUtc = (Get-Date).ToUniversalTime().ToString('o')
        if (-not $problems.Count) {
            $network.status = 'ready'; $network.detail = "reached $($script:NetworkHosts -join ', ')"
            Write-Host "network: ready after $attempt probe(s)"
            Save-State $true; return $true
        }
        $network.detail = ($problems -join '; ')
        Write-Host "network: $($network.detail)"
        if ((Get-Date) -ge $deadline) {
            $network.status = 'unreachable'
            $network.detail = "still not reachable after $Minutes minutes: $($network.detail)"
            Save-State $true; return $false
        }
        $network.status = 'waiting'
        foreach ($k in $script:Order) { if ($items[$k].status -eq 'pending') { $items[$k].detail = 'waiting for the network' } }
        Save-State $true
        Start-Sleep -Seconds (Get-MvlNetworkBackoff $attempt)
    }
}

# ---------------------------------------------------------------- run

Update-Path
Save-State $true
$netOk = Wait-Network 10
foreach ($k in $script:Order) { if ($items[$k].status -eq 'pending') { $items[$k].detail = $(if ($netOk) { '' } else { 'network not reachable; trying anyway' }) } }
Save-State $true

Step 'choco' {
    # The official Chocolatey install script, over HTTPS. Its output is kept for the reason.
    Set-Running 'running the official Chocolatey install script'
    $script:attempts++
    try {
        $text = (New-Object Net.WebClient).DownloadString('https://community.chocolatey.org/install.ps1')
    } catch { Add-Trail "Chocolatey install script: download failed ($($_.Exception.Message.Split([char]10)[0]))"; return }
    Set-ExecutionPolicy Bypass -Scope Process -Force
    try {
        $lines = @(& ([scriptblock]::Create($text)) *>&1 | ForEach-Object { "$_" })
        foreach ($l in $lines) { if ("$l".Trim()) { Add-Out "choco setup: $l" } }
        $script:route = 'the official Chocolatey install script'
        $script:code = 0
    } catch { $script:code = 1; Add-Trail "Chocolatey install script: stopped ($($_.Exception.Message.Split([char]10)[0]))" }
    if (-not (& $script:Probe['choco'])) { Add-Trail 'Chocolatey install script: finished but choco.exe was not found in C:\ProgramData\chocolatey\bin' }
}
Step 'git' { Install-Chain 'git' @({ Install-WithChoco 'git' }, { Install-WithWinget 'Git.Git' }, { Install-GitFromVendor }) }
Step 'node' { Install-Chain 'node' @({ Install-WithChoco 'nodejs-lts' }, { Install-WithWinget 'OpenJS.NodeJS.LTS' }, { Install-NodeFromVendor }) }
Step 'gh' { Install-Chain 'gh' @({ Install-WithChoco 'gh' }, { Install-WithWinget 'GitHub.cli' }, { Install-GhFromVendor }) }
Step 'cli' {
    $npm = Get-Command npm.cmd -ErrorAction SilentlyContinue | Select-Object -First 1
    $npmPath = if ($npm) { $npm.Source } else { Get-MvlKnownToolPaths 'npm' | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1 }
    if (-not $npmPath) { Add-Trail 'npm: not found next to Node.js'; return }
    for ($i = 1; $i -le 2; $i++) {
        Set-Running "installing with npm (attempt $i of 2)"
        $c = Invoke-Native 'npm' $npmPath @('install', '-g', '@openai/codex', '--no-fund', '--no-audit')
        if ($c -eq 0) { $script:route = 'npm'; return }
        if ($i -lt 2) { Start-Sleep -Seconds 15 }
    }
    Add-Trail "npm: npm install -g @openai/codex exited $c after 2 attempts"
}
Step 'desktop' {
    # A fresh Windows image ships an App Installer whose winget cannot open the Store source
    # (0x8a15005e, certificate pinning). Update it from Microsoft's own release first: the frameworks
    # it needs, then App Installer itself, each checked for a valid signature.
    Set-Running 'updating App Installer (winget)'
    $tmp = Get-Work 'winget'
    try {
        $zip = Join-Path $tmp 'deps.zip'
        Get-Download 'https://github.com/microsoft/winget-cli/releases/latest/download/DesktopAppInstaller_Dependencies.zip' $zip
        Expand-Archive -LiteralPath $zip -DestinationPath $tmp -Force
        foreach ($d in Get-ChildItem -Path $tmp -Recurse -Include *.appx, *.msix | Where-Object { $_.FullName -match '\\x64\\' }) {
            if ((Get-AuthenticodeSignature $d.FullName).Status -ne 'Valid') { Add-Out "winget: skipped unsigned $($d.Name)"; continue }
            try { Add-AppxPackage -Path $d.FullName -ErrorAction Stop; Add-Out "winget: framework $($d.Name)" } catch { Add-Out "winget: framework $($d.Name): $($_.Exception.Message.Split([char]10)[0])" }
        }
        $bundle = Join-Path $tmp 'AppInstaller.msixbundle'
        Get-Download 'https://aka.ms/getwinget' $bundle
        if ((Get-AuthenticodeSignature $bundle).Status -eq 'Valid') { Add-AppxPackage -Path $bundle -ForceApplicationShutdown -ErrorAction Stop; Add-Out 'winget: App Installer updated' }
        else { Add-Out 'winget: App Installer bundle signature not Valid; not installed' }
    } catch { Add-Out "winget: App Installer update failed: $($_.Exception.Message.Split([char]10)[0])" }
    $script:WingetState = $null
    $wg = Get-Command winget.exe -ErrorAction SilentlyContinue
    if (-not $wg) { Add-Trail 'winget: not available in this guest, so the Store package cannot be requested; Setup can open the Microsoft Store page instead'; return }
    Set-Running 'requesting the Store package with winget'
    $c = Invoke-Native 'winget' $wg.Source @('install', '--id', '9PLM9XGG6VKS', '-s', 'msstore', '--accept-package-agreements', '--accept-source-agreements', '--silent', '--disable-interactivity')
    $script:route = 'winget and the Microsoft Store'
    # Give the Store a few minutes to finish what winget queued.
    Set-Running 'waiting for the Microsoft Store to finish'
    for ($i = 0; $i -lt 12 -and -not (& $script:Probe['desktop']); $i++) { Start-Sleep -Seconds 15 }
    if (-not (& $script:Probe['desktop'])) {
        Add-Trail ("winget: Store install exited {0} (0x{1}) and the Codex package is not registered after 3 minutes" -f $c, ([int64]$c -band 0xFFFFFFFF).ToString('X8'))
    }
}

# The shared folder shortcut on every user's desktop.
if ($shared) {
    try {
        $lnk = Join-Path ([Environment]::GetFolderPath('CommonDesktopDirectory')) 'Shared with host.lnk'
        $ws = New-Object -ComObject WScript.Shell
        $sc = $ws.CreateShortcut($lnk); $sc.TargetPath = $shared.guestPath; $sc.Save()
    } catch { $shared.shortcut = $false }
}
Save-State $false
Stop-Transcript | Out-Null
