# Exercises the real launch checks with an embedded-source fixture and a launch recorder.
$ErrorActionPreference = 'Stop'
$repo = Split-Path -Parent $PSScriptRoot
$fixture = Join-Path ([IO.Path]::GetTempPath()) ("mvl-build-run-" + [guid]::NewGuid())
New-Item -ItemType Directory -Path (Join-Path $fixture 'scripts') -Force | Out-Null

try {
    Copy-Item -LiteralPath @((Join-Path $repo 'scripts/build-identity.ps1'), (Join-Path $repo 'scripts/run-after-build.ps1')) -Destination (Join-Path $fixture 'scripts')
    Copy-Item -LiteralPath @((Join-Path $repo 'dependencies.json'), (Join-Path $repo 'VERSION')) -Destination $fixture
    $root = $fixture
    . (Join-Path $repo 'scripts/build-identity.ps1')
    function Write-Json($Value, [string]$Path) {
        $Value | ConvertTo-Json -Depth 6 | Set-Content -LiteralPath (Join-Path $root $Path) -Encoding UTF8
    }
    $manifest = Read-BuildManifest
    $version = (Get-Content -LiteralPath (Join-Path $root 'VERSION') -Raw).Trim()
    $files = foreach ($path in 'dependencies.json', 'VERSION', 'scripts/build-identity.ps1', 'scripts/run-after-build.ps1') {
        @{ path = $path; sha256 = Get-BuildFileHash $path }
    }
    Write-Json @{ product = 'material-vm-labs'; version = $version; commit = ('1' * 40); files = @($files) } 'source-manifest.json'
    $source = Get-BuildSource
    $target = $manifest.build.targets | Where-Object default
    $paths = Get-PortableTargetPaths $target $version
    foreach ($path in @($paths.output, $paths.asar)) {
        $fullPath = Join-Path $root $path
        New-Item -ItemType Directory -Path (Split-Path -Parent $fullPath) -Force | Out-Null
        Set-Content -LiteralPath $fullPath -Value 'fixture build contents'
    }
    $record = @{ name = $target.name; output = $paths.output; asar = $paths.asar
        exeSha256 = Get-BuildFileHash $paths.output; asarSha256 = Get-BuildFileHash $paths.asar }
    $receipt = @{ schemaVersion = 1; packageCommand = $manifest.build.packageCommand; source = $source; targets = @($record) }
    $originalFiles = @($manifest.build.receipt, $paths.output, $paths.asar, 'VERSION')
    $launch = Join-Path $fixture 'launch.ps1'
    @"
function Start-Process {
    param([string]`$FilePath, [string]`$WorkingDirectory, [string]`$ErrorAction)
    Set-Content -LiteralPath (Join-Path `$PSScriptRoot 'launched.txt') -Value `$FilePath
}
& (Join-Path `$PSScriptRoot 'scripts/run-after-build.ps1')
exit `$LASTEXITCODE
"@ | Set-Content -LiteralPath $launch -Encoding ASCII
    $marker = Join-Path $fixture 'launched.txt'

    function Assert-Launch([bool]$Expected) {
        if (Test-Path -LiteralPath $marker) { Remove-Item -LiteralPath $marker -Force }
        & (Join-Path $PSHOME 'powershell.exe') -NoProfile -File $launch
        if ($Expected) {
            if ($LASTEXITCODE -ne 0 -or (Get-Content -LiteralPath $marker) -cne (Join-Path $fixture $paths.output)) {
                throw 'The verified package did not reach the exact launch target.'
            }
        } elseif ($LASTEXITCODE -ne 6 -or (Test-Path -LiteralPath $marker)) {
            throw 'An invalid package did not stop before launch.'
        }
    }

    Write-Json $receipt $manifest.build.receipt
    Assert-Launch $true
    foreach ($relative in $originalFiles) {
        $absolute = Join-Path $fixture $relative
        $bytes = [IO.File]::ReadAllBytes($absolute)
        try {
            Add-Content -LiteralPath $absolute -Value 'tampered'
            Assert-Launch $false
        } finally { [IO.File]::WriteAllBytes($absolute, $bytes) }
    }
    $receipt.source.tree = 'wrong tree'
    Write-Json $receipt $manifest.build.receipt
    Assert-Launch $false
    $receipt.source.tree = (Get-BuildSource).tree
    $record.output = 'dist/another.exe'
    Write-Json $receipt $manifest.build.receipt
    Assert-Launch $false
    $record.output = $paths.output
    Write-Json $receipt $manifest.build.receipt
    Assert-Launch $true
    $heldLock = [IO.File]::Open((Get-BuildPath 'dist/package.lock'), 'OpenOrCreate', 'ReadWrite', 'None')
    try { Assert-Launch $false } finally { $heldLock.Dispose() }
    Assert-Launch $true

    # Exercise the real batch dispatcher separately without installing dependencies or opening a window.
    $batch = Join-Path $fixture 'batch'
    $batchScripts = Join-Path $batch 'scripts'
    New-Item -ItemType Directory -Path $batchScripts -Force | Out-Null
    Copy-Item -LiteralPath (Join-Path $repo 'build.bat') -Destination $batch
    Set-Content -LiteralPath (Join-Path $batch 'download-dependencies.bat') -Value '@exit /b %MVL_TEST_FETCH_EXIT%'
    Set-Content -LiteralPath (Join-Path $batchScripts 'build.ps1') -Value 'exit $env:MVL_TEST_BUILD_EXIT'
    Set-Content -LiteralPath (Join-Path $batchScripts 'run-after-build.ps1') -Value 'exit 37'
    function Assert-Dispatch([int]$Expected, [string[]]$Flags) {
        & (Join-Path $batch 'build.bat') @Flags
        if ($LASTEXITCODE -ne $Expected) { throw "Batch exit was $LASTEXITCODE, expected $Expected for $Flags." }
    }
    $env:MVL_TEST_FETCH_EXIT = 0
    $env:MVL_TEST_BUILD_EXIT = 0
    $env:RUN_AFTER_BUILD = 0
    Assert-Dispatch 0 @('/s')
    Assert-Dispatch 37 @('/s','/run')
    Assert-Dispatch 37 @('--run','--silent')
    $env:RUN_AFTER_BUILD = 1
    Assert-Dispatch 37 @('/s')
    $env:MVL_TEST_BUILD_EXIT = 23
    Assert-Dispatch 23 @('/s','/run')
    $env:MVL_TEST_FETCH_EXIT = 22
    Assert-Dispatch 22 @('/s','/run')
    Write-Host 'Package launch and batch dispatch verification passed.'
} finally {
    if ((Split-Path -Parent (Get-Item -LiteralPath $fixture).FullName) -eq [IO.Path]::GetTempPath().TrimEnd('\')) {
        Remove-Item -LiteralPath $fixture -Recurse -Force
    }
}
