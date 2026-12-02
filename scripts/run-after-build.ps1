# Launch the exact portable executable produced by the successful package run.
param([string]$Target = '')
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
. (Join-Path $PSScriptRoot 'build-identity.ps1')

try {
    $manifest = Read-BuildManifest
    $lock = [IO.File]::Open((Get-BuildPath 'dist/package.lock'), 'OpenOrCreate', 'ReadWrite', 'None')
    $source = Get-BuildSource
    $selected = @(if ($Target) { $manifest.build.targets | Where-Object { $_.name -ceq $Target } }
        else { $manifest.build.targets | Where-Object { $_.default -eq $true } })
    if ($selected.Count -ne 1) { throw "Build target '$Target' must select exactly one portable executable." }
    $targetPaths = Get-PortableTargetPaths $selected[0] $source.version
    $receipt = Get-Content -LiteralPath (Get-BuildPath $manifest.build.receipt) -Raw | ConvertFrom-Json
    if ($receipt.schemaVersion -ne 1 -or $receipt.packageCommand -cne $manifest.build.packageCommand) {
        throw 'Unsupported package receipt.'
    }
    Assert-BuildSource $receipt.source $source
    $recorded = @($receipt.targets | Where-Object { $_.name -ceq $selected[0].name })
    if ($recorded.Count -ne 1 -or $recorded[0].output -cne $targetPaths.output -or $recorded[0].asar -cne $targetPaths.asar) {
        throw 'Build target does not match the package receipt.'
    }
    if ((Get-BuildFileHash $targetPaths.output) -cne $recorded[0].exeSha256 -or
        (Get-BuildFileHash $targetPaths.asar) -cne $recorded[0].asarSha256) {
        throw 'The executable or application resources changed after packaging.'
    }
    $exe = Get-BuildPath $targetPaths.output
    Write-Host "Launching $exe (version $($source.version), commit $($source.commit)). It is not code-signed, so Windows may show an unknown-publisher warning."
    Start-Process -FilePath $exe -WorkingDirectory (Split-Path -Parent $exe) -ErrorAction Stop
    exit 0
} catch {
    Write-Host "problem: $($_.Exception.Message) Launch did not complete."
    exit 6
} finally {
    if ($lock) { $lock.Dispose() }
}
