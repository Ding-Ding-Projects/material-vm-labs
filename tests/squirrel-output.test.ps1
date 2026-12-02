# Tests the package inventory and integrity checks without running Setup.
$ErrorActionPreference = 'Stop'
$validate = Join-Path $PSScriptRoot '../scripts/validate-squirrel-output.ps1'
$directory = Join-Path ([IO.Path]::GetTempPath()) ([guid]::NewGuid().ToString())
New-Item -ItemType Directory -Path $directory | Out-Null
try {
    $version = '0.1.0-build00031'
    $setup = Join-Path $directory 'MaterialVmLabsSetup.exe'
    $feed = Join-Path $directory 'RELEASES'
    $full = "MaterialVmLabs-$version-full.nupkg"
    $delta = "MaterialVmLabs-$version-delta.nupkg"
    [IO.File]::WriteAllText($setup, 'setup fixture')
    [IO.File]::WriteAllText((Join-Path $directory $full), 'full fixture')
    [IO.File]::WriteAllText((Join-Path $directory $delta), 'delta fixture')

    function Get-FeedEntry([string]$Name) {
        $file = Get-Item -LiteralPath (Join-Path $directory $Name)
        $digest = Get-FileHash -LiteralPath $file.FullName -Algorithm SHA1
        "$($digest.Hash) $Name $($file.Length)"
    }

    function Assert-Rejected([string[]]$Entries, [string]$Expected) {
        Set-Content -LiteralPath $feed -Value $Entries -Encoding ascii
        try {
            & $validate -Directory $directory -Version $version | Out-Null
        } catch {
            if ($_.Exception.Message -like "*$Expected*") { return }
            throw
        }
        throw "Expected validation to reject the feed: $Expected"
    }

    $fullEntry = Get-FeedEntry $full
    $deltaEntry = Get-FeedEntry $delta
    Set-Content -LiteralPath $feed -Value $fullEntry, $deltaEntry -Encoding ascii
    if (@(& $validate -Directory $directory -Version $version).Count -ne 4) {
        throw 'A valid full and delta feed must return four files.'
    }
    Assert-Rejected @($deltaEntry) 'no full Squirrel package'
    Assert-Rejected @($fullEntry, $fullEntry) 'more than once'
    Assert-Rejected @($fullEntry.Replace($version, '0.1.0-build00030')) 'outside version'
    Assert-Rejected @($fullEntry.Replace($full, "../$full")) 'malformed entry'
    Assert-Rejected @(($fullEntry -replace '\d+$', '1')) 'size does not match'
    Assert-Rejected @((('0' * 40) + $fullEntry.Substring(40))) 'SHA-1 does not match'
    Remove-Item -LiteralPath (Join-Path $directory $delta)
    Assert-Rejected @($fullEntry, $deltaEntry) $delta
    Write-Host 'Squirrel output validation scenarios passed.'
} finally {
    Get-ChildItem -LiteralPath $directory -File | Remove-Item
    Remove-Item -LiteralPath $directory
}
