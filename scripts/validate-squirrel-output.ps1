# Validate the exact Squirrel output before copying it or publishing a release.
[CmdletBinding()]
param(
    [Parameter(Mandatory)][string]$Directory,
    [Parameter(Mandatory)][string]$Version
)
$ErrorActionPreference = 'Stop'

$setup = Get-Item -LiteralPath (Join-Path $Directory 'MaterialVmLabsSetup.exe')
$feed = Get-Item -LiteralPath (Join-Path $Directory 'RELEASES')
if ($setup.PSIsContainer -or $setup.Length -eq 0 -or $feed.PSIsContainer) {
    throw 'Squirrel Setup or RELEASES is invalid.'
}

$packageName = 'MaterialVmLabs-' + [regex]::Escape($Version)
$packagePattern = "^(?<hash>[0-9a-fA-F]{40})[ \t]+(?<name>${packageName}-(?:full|delta)\.nupkg)[ \t]+(?<size>[1-9][0-9]*)\z"
$packages = @{}
foreach ($line in Get-Content -LiteralPath $feed.FullName) {
    if ([string]::IsNullOrWhiteSpace($line)) { continue }
    if ($line -cnotmatch $packagePattern) {
        throw "RELEASES contains a malformed entry or a package outside version $Version."
    }
    $name = $Matches.name
    $expectedHash = $Matches.hash
    $expectedLength = $Matches.size
    if ($packages.ContainsKey($name)) { throw "RELEASES lists $name more than once." }
    $package = Get-Item -LiteralPath (Join-Path $Directory $name)
    if ($package.PSIsContainer -or $package.Name -cne $name -or [string]$package.Length -ne $expectedLength) {
        throw "Squirrel package size does not match RELEASES for $name."
    }
    if ((Get-FileHash -LiteralPath $package.FullName -Algorithm SHA1).Hash -ne $expectedHash) {
        throw "Squirrel package SHA-1 does not match RELEASES for $name."
    }
    $packages[$name] = $package
}
if (-not $packages.ContainsKey("MaterialVmLabs-$Version-full.nupkg")) {
    throw "RELEASES has no full Squirrel package for version $Version."
}

$setup
$feed
$packages.Values | Sort-Object Name
