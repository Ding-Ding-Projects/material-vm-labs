# download-dependencies.ps1: the worker behind download-dependencies.bat.
# Reads dependencies.json, fetches every pinned dependency for this platform into a per-user
# folder, verifies its SHA-256 before extracting, and activates it with a staged, locked and
# journaled swap that keeps the last good copy. A missing pin stops acquisition.
# Phases print "[..]" when starting, "[ok]" when done and "problem:" on the first real failure.
param(
    [switch]$Silent,
    [string]$PathFile = '',
    [switch]$SkipPackages,
    [switch]$Offline = ($env:MVL_DEPENDENCIES_OFFLINE -eq '1')
)
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
# PowerShell 7 callers may export module paths that are incompatible with this Windows
# PowerShell process. The worker uses only modules shipped with its own PowerShell.
$env:PSModulePath = Join-Path $PSHOME 'Modules'
$root = Split-Path -Parent $PSScriptRoot
$t0 = Get-Date
function Phase([string]$m) { Write-Host ("{0} [..] {1}" -f (Get-Date).ToString('HH:mm:ss'), $m) }
function Done([string]$m) { Write-Host ("{0} [ok] {1}" -f (Get-Date).ToString('HH:mm:ss'), $m) }
function Note([string]$m) { Write-Host ("{0} [--] {1}" -f (Get-Date).ToString('HH:mm:ss'), $m) }
function Sha256([string]$p) { (Get-FileHash -LiteralPath $p -Algorithm SHA256).Hash.ToLowerInvariant() }

$manifestPath = Join-Path $root 'dependencies.json'
$manifest = Get-Content -LiteralPath $manifestPath -Raw | ConvertFrom-Json
if ($manifest.schemaVersion -ne 1) { Write-Host 'problem: dependencies.json has an unknown schemaVersion.'; exit 2 }
$platform = if ([Environment]::Is64BitOperatingSystem) { 'win-x64' } else { 'win-x86' }
$depsRoot = if ($env:MVL_DEPENDENCY_ROOT) {
    $env:MVL_DEPENDENCY_ROOT
} else {
    Join-Path $env:LOCALAPPDATA 'MaterialVmLabs\deps'
}
New-Item -ItemType Directory -Path $depsRoot -Force | Out-Null
$journal = Join-Path $depsRoot 'activation.journal.json'
$lockPath = Join-Path $depsRoot 'activation.lock'
$pathEntries = New-Object System.Collections.Generic.List[string]
$entries = @($manifest.dependencies | Where-Object { $_.platform -eq $platform })
if (-not $entries.Count) { Write-Host "problem: No pinned dependencies for $platform."; exit 2 }
$byActivePath = @{}
foreach ($d in $entries) {
    if ($d.name -cnotmatch '^[a-z0-9-]+$' -or $d.version -notmatch '^\d+\.\d+\.\d+$' -or
        $d.source -notmatch '^https://' -or $d.sha256 -cnotmatch '^[a-f0-9]{64}$' -or
        $d.archive -ne 'zip' -or $d.root -notmatch '^(?:\.|[a-zA-Z0-9_-][a-zA-Z0-9_.-]*)$' -or
        $d.pathEntry -notmatch '^(?:\.|[a-zA-Z0-9_-]+)$' -or -not $d.provides.Count -or
        @($d.provides | Where-Object { $_ -notmatch '^[a-zA-Z0-9_.-]+(?:/[a-zA-Z0-9_.-]+)*$' -or $_ -match '(^|/)\.\.?(/|$)' }).Count) {
        Write-Host "problem: Invalid Windows dependency pin for $($d.name) in dependencies.json."; exit 2
    }
    $key = Join-Path $depsRoot "$($d.name)-$($d.version)"
    if ($byActivePath.ContainsKey($key)) { Write-Host "problem: Duplicate dependency pin for $($d.name)."; exit 2 }
    $byActivePath[$key] = $d
}

# The operating system releases this exclusive handle when the process exits or is cancelled.
$deadline = (Get-Date).AddMinutes(10)
while ($true) {
    try { $activationLock = [IO.File]::Open($lockPath, 'OpenOrCreate', 'ReadWrite', 'None'); break }
    catch {
        if ((([int]$_.Exception.InnerException.HResult) -band 0xffff) -ne 32) { throw }
        if ((Get-Date) -gt $deadline) { Write-Host "problem: another dependency fetch has held $lockPath for 10 minutes."; exit 3 }
        Start-Sleep -Seconds 1
    }
}

# A tree is valid when its receipt exists and every file it lists still has the recorded SHA-256.
# A receipt alone is never trusted: a changed executable beside an unchanged receipt is refetched.
function Test-Tree([string]$dir, $d) {
    $r = Join-Path $dir '.mvl-receipt.json'
    if (-not (Test-Path -LiteralPath $r)) { return $false }
    try { $rec = Get-Content -LiteralPath $r -Raw | ConvertFrom-Json } catch { return $false }
    if ($rec.name -ne $d.name -or $rec.version -ne $d.version -or $rec.source -ne $d.source -or
        $rec.archiveSha256 -ne $d.sha256) { return $false }
    foreach ($name in $d.provides) {
        $f = $rec.files.PSObject.Properties[$name]
        if (-not $f) { return $false }
        $p = Join-Path $dir $name
        if (-not (Test-Path -LiteralPath $p)) { return $false }
        if ((Sha256 $p) -ne $f.Value) { return $false }
    }
    return $true
}

function Write-Journal($obj) {
    $tmp = "$journal.$PID.tmp"
    $obj | ConvertTo-Json | Set-Content -LiteralPath $tmp -Encoding UTF8
    Move-Item -LiteralPath $tmp -Destination $journal -Force
}

# ---------- recover an interrupted activation ----------
function Restore-FromJournal {
    if (-not (Test-Path -LiteralPath $journal)) { return }
    Phase 'Found an activation journal from an interrupted run; recovering before anything reads the folders.'
    $j = $null
    try { $j = Get-Content -LiteralPath $journal -Raw | ConvertFrom-Json } catch { $j = $null }
    $stamp = [guid]::NewGuid().ToString('N')
    $validJournal = $j -and ($j.active -is [string]) -and $byActivePath.ContainsKey($j.active) -and
        ($j.backup -ceq "$($j.active).bak")
    # Recover only exact manifest-owned paths. Journal-supplied staging paths are never deleted.
    $candidates = if ($validJournal) { @($j.active) } else { @($byActivePath.Keys) }
    foreach ($active in $candidates) {
        $backup = "$active.bak"
        $d = $byActivePath[$active]
        if (Test-Tree $active $d) { continue }
        if (Test-Tree $backup $d) {
            if (Test-Path -LiteralPath $active) { Move-Item -LiteralPath $active -Destination "$active.quarantine-$stamp" }
            Move-Item -LiteralPath $backup -Destination $active
            Note "Restored $(Split-Path $active -Leaf) from its verified backup."
        } elseif (Test-Path -LiteralPath $active) {
            Note "$(Split-Path $active -Leaf) does not verify; it can be replaced by a verified download."
        }
    }
    if ($validJournal) { Remove-Item -LiteralPath $journal -Force }
    else { Move-Item -LiteralPath $journal -Destination "$journal.quarantine-$stamp" }
    Done 'Interrupted activation checked against the dependency manifest.'
}

function Expand-Into([string]$archive, [string]$kind, [string]$dest) {
    if ($kind -eq 'zip') { Expand-Archive -LiteralPath $archive -DestinationPath $dest -Force; return }
    & tar.exe -xf $archive -C $dest
    if ($LASTEXITCODE -ne 0) { throw "tar could not extract $archive (exit $LASTEXITCODE)." }
}

function Install-Pinned($d) {
    $active = Join-Path $depsRoot "$($d.name)-$($d.version)"
    $entry = if ($d.pathEntry -and $d.pathEntry -ne '.') { Join-Path $active $d.pathEntry } else { $active }
    if (Test-Tree $active $d) { Done "$($d.name) $($d.version) already present and verified in $active."; $pathEntries.Add($entry); return }
    if ($Offline) { throw "Offline: $($d.name) $($d.version) has no verified copy in $active. Online source: $($d.source)." }
    $p0 = Get-Date
    $staging = Join-Path $depsRoot (".staging-{0}-{1}" -f $PID, [guid]::NewGuid().ToString('N'))
    New-Item -ItemType Directory -Path $staging -Force | Out-Null
    try {
        $file = Join-Path $staging ([IO.Path]::GetFileName(([uri]$d.source).AbsolutePath))
        Phase "Downloading $($d.name) $($d.version) from $($d.source)."
        [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor 3072
        try { Invoke-WebRequest -Uri $d.source -OutFile $file -UseBasicParsing -TimeoutSec 600 }
        catch { throw "could not download $($d.name) $($d.version) from $($d.source): $($_.Exception.Message)" }
        $got = Sha256 $file
        if ($got -ne $d.sha256) { throw "$($d.name) $($d.version) from $($d.source) has SHA-256 $got; dependencies.json records $($d.sha256). Nothing was extracted." }
        Done "SHA-256 verified for $([IO.Path]::GetFileName($file))."
        $out = Join-Path $staging 'x'
        New-Item -ItemType Directory -Path $out | Out-Null
        Expand-Into $file $d.archive $out
        $tree = if ($d.root -eq '.') { $out } else { Join-Path $out $d.root }
        if (-not (Test-Path -LiteralPath $tree)) { throw "$($d.name) archive has no $($d.root) folder." }
        $files = [ordered]@{}
        foreach ($p in $d.provides) {
            $f = Join-Path $tree $p
            if (-not (Test-Path -LiteralPath $f) -or (Get-Item -LiteralPath $f).Length -eq 0) { throw "$($d.name) archive is missing $p." }
            $files[$p] = Sha256 $f
        }
        @{ name = $d.name; version = $d.version; source = $d.source; archiveSha256 = $got; files = $files; fetchedUtc = (Get-Date).ToUniversalTime().ToString('o') } |
            ConvertTo-Json | Set-Content -LiteralPath (Join-Path $tree '.mvl-receipt.json') -Encoding UTF8
        if (-not (Test-Tree $tree $d)) { throw "$($d.name) did not verify after extraction." }
        # Journaled swap: active -> backup, staged -> active; the backup is removed only after success.
        $backup = "$active.bak"
        if (Test-Path -LiteralPath $backup) { Remove-Item -LiteralPath $backup -Recurse -Force }
        Write-Journal @{ name = $d.name; active = $active; backup = $backup; staging = $staging; phase = 'swap' }
        $installed = $false
        try {
            if (Test-Path -LiteralPath $active) { Move-Item -LiteralPath $active -Destination $backup }
            Move-Item -LiteralPath $tree -Destination $active
            $installed = $true
            if (-not (Test-Tree $active $d)) { throw 'the activated folder does not verify' }
        } catch {
            if ($installed) { Move-Item -LiteralPath $active -Destination "$active.quarantine-$PID" }
            if (Test-Path -LiteralPath $backup) { Move-Item -LiteralPath $backup -Destination $active }
            Remove-Item -LiteralPath $journal -Force -ErrorAction SilentlyContinue
            throw "activating $($d.name) failed ($($_.Exception.Message)); the previous copy was restored."
        }
        if (Test-Path -LiteralPath $backup) { Remove-Item -LiteralPath $backup -Recurse -Force }
        Remove-Item -LiteralPath $journal -Force
        Done ("{0} {1} installed in {2} ({3:N0} s)." -f $d.name, $d.version, $active, ((Get-Date) - $p0).TotalSeconds)
        $pathEntries.Add($entry)
    } finally {
        if (Test-Path -LiteralPath $staging) { Remove-Item -LiteralPath $staging -Recurse -Force -ErrorAction SilentlyContinue }
    }
}

$code = 0
try {
    Restore-FromJournal
    Phase "Platform $platform; dependencies go to $depsRoot (per user, no administrator rights)."
    foreach ($d in $entries) { Install-Pinned $d }
    if ($pathEntries.Count) { $env:Path = "$($pathEntries -join ';');$env:Path" }
    if (-not $SkipPackages) {
        foreach ($p in $manifest.packages) {
            if ($p.platforms -and ($p.platforms -notcontains 'win')) { continue }
            $dir = Join-Path $root $p.dir
            $lock = Join-Path $root $p.lockfile
            if (-not (Test-Path -LiteralPath $lock)) { throw "$($p.name): required lockfile $($p.lockfile) is missing." }
            $marker = Join-Path $dir 'node_modules\.mvl-lock.sha256'
            $want = Sha256 $lock
            if ((Test-Path -LiteralPath $marker) -and ((Get-Content -LiteralPath $marker -Raw).Trim() -eq $want) -and (Test-Path -LiteralPath (Join-Path $dir 'node_modules\.package-lock.json'))) {
                Done "$($p.name): packages match $($p.lockfile)."
                continue
            }
            Phase "$($p.name): $($p.command) (checked against $($p.verifiedBy))."
            Push-Location $dir
            try {
                $options = @('ci', '--no-audit', '--no-fund')
                if ($Offline) { $options += '--offline' }
                $previous = $env:npm_config_offline
                try {
                    if ($Offline) { $env:npm_config_offline = 'true' }
                    & "$($pathEntries[0])\npm.cmd" @options
                } finally { $env:npm_config_offline = $previous }
                if ($LASTEXITCODE -ne 0) { throw "$($p.name): npm ci failed (exit $LASTEXITCODE) using $($p.lockfile)." }
            } finally { Pop-Location }
            Set-Content -LiteralPath $marker -Value $want
            Done "$($p.name): packages installed."
        }
    }
    # One line, so the calling batch file prepends it with a single set and never re-parses PATH.
    if ($PathFile) { (@($pathEntries) -join ';') | Set-Content -LiteralPath $PathFile -Encoding ASCII }
    Done ("Dependencies ready in {0:N0} s." -f ((Get-Date) - $t0).TotalSeconds)
} catch {
    Write-Host "problem: $($_.Exception.Message)"
    $code = 1
} finally {
    $activationLock.Dispose()
}
exit $code
