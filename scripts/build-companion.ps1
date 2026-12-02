# build-companion.ps1: builds the lab machine companions (Electron).
#   -Mode portable  -> MaterialVmLabs-<ver>.exe (the manager), MaterialVmLabs-Docs-<ver>.exe and MaterialVmLabs-Build-<ver>.exe (single portable exes) in dist\
#   -Mode installer -> unsigned Squirrel.Windows installer of the manager (it contains the docs reader and the build bay) in dist\installer\
# Node.js is installed with Chocolatey when missing. Nothing is ever signed or published.
param([ValidateSet('portable', 'installer')][string]$Mode = 'portable')
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$companion = Join-Path $root 'companion'
$dist = Join-Path $root 'dist'
function Phase([string]$m) { Write-Host ("{0} [..] {1}" -f (Get-Date).ToString('HH:mm:ss'), $m) }
function Done([string]$m) { Write-Host ("{0} [ok] {1}" -f (Get-Date).ToString('HH:mm:ss'), $m) }
function Refresh-Path {
    $machine = [Environment]::GetEnvironmentVariable('Path', 'Machine')
    $user = [Environment]::GetEnvironmentVariable('Path', 'User')
    $env:Path = (@($machine, $user) | Where-Object { $_ }) -join ';'
}

if ($Mode -eq 'portable' -and $env:MVL_BUILD_FROM_GUI -eq '1') {
    Done 'Companion build skipped: this build was started from the build GUI, which must not rebuild the exe that is running it. Run build.bat from a console to rebuild the companions.'
    exit 0
}
if (-not (Test-Path -LiteralPath (Join-Path $companion 'package.json'))) { Write-Host 'problem: companion\package.json is missing.'; exit 3 }

function Install-ChocoDependency([string]$Command, [string]$Package) {
    # Detect first; install only what is missing, through Chocolatey.
    if (Get-Command $Command -ErrorAction SilentlyContinue) { return }
    if (-not (Get-Command choco -ErrorAction SilentlyContinue)) {
        Phase 'Chocolatey is missing; installing it from https://community.chocolatey.org/install.ps1 (needs a administrator shell).'
        Set-ExecutionPolicy Bypass -Scope Process -Force
        [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor 3072
        Invoke-Expression ((New-Object Net.WebClient).DownloadString('https://community.chocolatey.org/install.ps1'))
        Refresh-Path
        if (-not (Get-Command choco -ErrorAction SilentlyContinue)) { throw 'Chocolatey did not install (a cancelled or missing UAC prompt leaves it incomplete).' }
    }
    Phase "Installing $Package with Chocolatey."
    & choco install $Package -y --no-progress
    if ($LASTEXITCODE -ne 0) { throw "choco install $Package failed (exit $LASTEXITCODE)." }
    Refresh-Path
    if (-not (Get-Command $Command -ErrorAction SilentlyContinue)) { throw "$Command is still not on PATH after installing $Package." }
}

try {
    . (Join-Path $PSScriptRoot 'build-identity.ps1')
    Phase 'Checking dependencies: Node.js and Git.'
    Install-ChocoDependency 'node' 'nodejs-lts'
    # Git embeds the exact commit's source into the build GUI; a fresh host has none (seen on the self-hosted runner 2026-11-17).
    Install-ChocoDependency 'git' 'git'
    Done ("Node.js {0}, npm {1}, {2}." -f (& node -v), (& npm -v), (& git --version))

    $manifest = Read-BuildManifest
    $source = Get-BuildSource
    New-Item -ItemType Directory -Path $dist -Force | Out-Null
    $lock = [IO.File]::Open((Get-BuildPath 'dist/package.lock'), 'OpenOrCreate', 'ReadWrite', 'None')
    $targets = @()
    if ($Mode -eq 'portable') {
        $receiptPath = Get-BuildPath $manifest.build.receipt
        Remove-Item -LiteralPath $receiptPath -Force -ErrorAction SilentlyContinue
        foreach ($target in $manifest.build.targets) {
            $paths = Get-PortableTargetPaths $target $source.version
            foreach ($path in @($paths.packagedExe, $paths.asar)) {
                $fullPath = Get-BuildPath $path
                if (Test-Path -LiteralPath $fullPath) { Remove-Item -LiteralPath $fullPath -Force }
            }
            $targets += [pscustomobject]@{ name = $target.name; paths = $paths }
        }
    }

    Push-Location $companion
    try {
        Phase 'Installing companion dependencies with npm ci.'
        & npm ci --no-audit --no-fund
        if ($LASTEXITCODE -ne 0) { throw "npm ci failed (exit $LASTEXITCODE)." }
        $script = if ($Mode -eq 'installer') { 'dist:installer' } else { 'dist:portable' }
        Phase "Running npm run $script (unsigned)."
        & npm run $script
        if ($LASTEXITCODE -ne 0) { throw "npm run $script failed (exit $LASTEXITCODE)." }
    } finally { Pop-Location }

    Assert-BuildSource $source (Get-BuildSource)
    $packagedSource = Get-Content -LiteralPath (Get-BuildPath 'companion/generated/source-manifest.json') -Raw | ConvertFrom-Json
    if ($packagedSource.commit -cne $source.commit -or $packagedSource.version -cne $source.version) {
        throw 'The embedded source does not match the package inputs.'
    }
    $outputs = @()
    if ($Mode -eq 'portable') {
        $records = foreach ($target in $targets) {
            $paths = $target.paths
            $expectedExe = Get-BuildFileHash $paths.packagedExe
            $asarHash = Get-BuildFileHash $paths.asar
            $output = Get-BuildPath $paths.output
            Copy-Item -LiteralPath (Get-BuildPath $paths.packagedExe) -Destination $output -Force
            if ((Get-BuildFileHash $paths.output) -cne $expectedExe) { throw "Copy verification failed: $output" }
            $outputs += $output
            [pscustomobject]@{ name = $target.name; output = $paths.output; asar = $paths.asar
                exeSha256 = $expectedExe; asarSha256 = $asarHash }
        }
    } else {
        $inst = Join-Path $dist 'installer'
        $src = Join-Path $companion 'out\installer\squirrel-windows'
        $version = (Get-Content -LiteralPath (Join-Path $root 'VERSION') -Raw).Trim()
        $installerFiles = & (Join-Path $PSScriptRoot 'validate-squirrel-output.ps1') -Directory $src -Version $version
        if (Test-Path -LiteralPath $inst) { Remove-Item -LiteralPath $inst -Recurse -Force }
        New-Item -ItemType Directory -Path $inst -Force | Out-Null
        foreach ($file in $installerFiles) {
            Copy-Item -LiteralPath $file.FullName -Destination (Join-Path $inst $file.Name)
            $outputs += (Join-Path $inst $file.Name)
        }
        Write-Host 'The installer is UNSIGNED Squirrel.Windows output (Windows will show an unknown-publisher warning).'
    }
    foreach ($o in $outputs) {
        $i = Get-Item -LiteralPath $o
        $h = (Get-FileHash -LiteralPath $o -Algorithm SHA256).Hash.ToLowerInvariant()
        Done ("{0} ({1:N1} MB) sha256 {2}" -f $o, ($i.Length / 1MB), $h)
    }
    Assert-BuildSource $source (Get-BuildSource)
    if ($Mode -eq 'portable') {
        $receiptTemp = "$receiptPath.$PID.tmp"
        try {
            @{ schemaVersion = 1; packageCommand = $manifest.build.packageCommand; source = $source; targets = @($records) } |
                ConvertTo-Json -Depth 5 | Set-Content -LiteralPath $receiptTemp -Encoding UTF8
            Move-Item -LiteralPath $receiptTemp -Destination $receiptPath
        } finally {
            if (Test-Path -LiteralPath $receiptTemp) { Remove-Item -LiteralPath $receiptTemp -Force }
        }
    }
    Done "Companion $Mode build finished."
    exit 0
} catch {
    Write-Host "problem: $($_.Exception.Message)"
    exit 1
} finally {
    if ($lock) { $lock.Dispose() }
}
