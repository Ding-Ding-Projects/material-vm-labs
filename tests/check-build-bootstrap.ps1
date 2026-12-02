# Runs locally on Windows. Downloads only the pinned Node.js archive into a new directory.
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
# Every build job must have an explicit entry in the adjacent inventory.
$expectedJobs = @('windows')
$workflow = Get-Content (Join-Path $root '.github/workflows/build.yml') -Raw
$jobSection = ($workflow -split '(?m)^jobs:\s*$', 2)[1]
$actualJobs = @([regex]::Matches($jobSection, '(?m)^  ([A-Za-z][\w-]*):\s*$') | ForEach-Object { $_.Groups[1].Value })
if (Compare-Object $expectedJobs $actualJobs) {
    throw "Build job inventory drifted. Expected: $expectedJobs. Found: $actualJobs."
}
$inventory = Get-Content (Join-Path $root '.github/workflows/build-dependencies.md') -Raw
foreach ($job in $expectedJobs) {
    if (-not $inventory.Contains(('`{0}` job' -f $job))) { throw "Build job $job has no dependency inventory." }
}
$manifest = Get-Content (Join-Path $root 'dependencies.json') -Raw | ConvertFrom-Json
$node = $manifest.dependencies | Where-Object { $_.name -eq 'nodejs' -and $_.platform -eq 'win-x64' }
$fixture = Join-Path ([IO.Path]::GetTempPath()) ('mvl-bootstrap-' + [guid]::NewGuid())
New-Item -ItemType Directory -Path $fixture | Out-Null
$previous = $env:MVL_DEPENDENCY_ROOT
try {
    $env:MVL_DEPENDENCY_ROOT = $fixture
    $fetcher = Join-Path $root 'scripts/download-dependencies.ps1'
    $pathFile = Join-Path $fixture 'path.txt'
    $powershell = Join-Path $env:SystemRoot 'System32/WindowsPowerShell/v1.0/powershell.exe'
    & $powershell -NoProfile -ExecutionPolicy Bypass -File $fetcher -SkipPackages -PathFile $pathFile
    if ($LASTEXITCODE -ne 0) { throw "Cold Node.js bootstrap failed with exit $LASTEXITCODE." }
    $entry = (Get-Content -LiteralPath $pathFile -Raw).Trim()
    if ($entry -ne (Join-Path $fixture "nodejs-$($node.version)")) {
        throw "The Node.js path did not point into the empty fixture: $entry"
    }
    $version = & (Join-Path $entry 'node.exe') --version
    if ($LASTEXITCODE -ne 0 -or $version -ne "v$($node.version)") { throw "Unexpected Node.js version: $version" }
    $receipt = Join-Path $entry '.mvl-receipt.json'
    $initial = Get-Content -LiteralPath $receipt -Raw
    if (($initial | ConvertFrom-Json).archiveSha256 -ne $node.sha256) { throw 'The bootstrap receipt did not match the archive pin.' }
    & $powershell -NoProfile -ExecutionPolicy Bypass -File $fetcher -SkipPackages -PathFile $pathFile
    if ($LASTEXITCODE -ne 0 -or (Get-Content -LiteralPath $receipt -Raw) -cne $initial) {
        throw 'The second bootstrap did not reuse the verified installation.'
    }
    Write-Host 'Passed: cold Node.js archive verification, executable version, and warm reuse.'
} finally {
    $env:MVL_DEPENDENCY_ROOT = $previous
    # Only remove the unique directory created for this test.
    $resolved = (Resolve-Path -LiteralPath $fixture).Path
    if ($resolved -eq [IO.Path]::GetFullPath($fixture)) {
        Remove-Item -LiteralPath $resolved -Recurse -Force
    }
}
