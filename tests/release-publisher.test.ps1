$ErrorActionPreference = 'Stop'
. "$PSScriptRoot/../scripts/release-publisher.ps1"

function Assert-Throws([scriptblock]$Action, [string]$Message) {
    try { & $Action } catch {
        if ($_.Exception.Message -like $Message) { return }
        throw
    }
    throw "Expected rejection: $Message"
}

$directory = New-Item -ItemType Directory -Path (Join-Path ([IO.Path]::GetTempPath()) ([guid]::NewGuid().Guid))
try {
    New-Item -ItemType Directory -Path (Join-Path $directory 'installer') | Out-Null
    $version = '1.0.0-build00001'
    $names = @(
        "material-vm-labs-$version.zip", "MaterialVmLabs-$version.exe",
        "MaterialVmLabs-Docs-$version.exe", "MaterialVmLabs-Build-$version.exe",
        'material-vm-labs-docs.pdf', 'installer/MaterialVmLabsSetup.exe',
        'installer/RELEASES', 'installer/MaterialVmLabs-full.nupkg',
        'installer/MaterialVmLabs-delta.nupkg'
    )
    foreach ($name in $names) { Set-Content -LiteralPath (Join-Path $directory $name) -Value $name }
    $files = @(Get-ReleaseFiles $directory $version | ForEach-Object {
        @{ Name = $_.Name; Length = $_.Length; Hash = (Get-FileHash -LiteralPath $_.FullName).Hash.ToLowerInvariant() }
    })
    if ($files.Count -ne 9) { throw 'Unexpected complete fixture inventory.' }

    $tag = 'v1.0.0-build00001-build.1'
    $release = @{
        tag_name = $tag; draft = $false; prerelease = $false
        assets = @($files | ForEach-Object {
            @{ name = $_.Name; size = $_.Length; state = 'uploaded'; digest = "sha256:$($_.Hash)"
               browser_download_url = "https://github.com/example/example/releases/download/$tag/$($_.Name)" }
        })
    }
    Assert-ReleaseAssets $release $tag $files
    $release.prerelease = $true
    Assert-Throws { Assert-ReleaseAssets $release $tag $files } '*not a normal release*'
    $release.prerelease = $false
    $release.assets[0].digest = 'sha256:wrong'
    Assert-Throws { Assert-ReleaseAssets $release $tag $files } '*invalid size, digest or download URL*'
    $release.assets = $release.assets[1..8]
    Assert-Throws { Assert-ReleaseAssets $release $tag $files } '*Unexpected asset inventory*'

    Remove-Item -LiteralPath (Join-Path $directory 'installer/MaterialVmLabs-full.nupkg')
    Assert-Throws { Get-ReleaseFiles $directory $version | Out-Null } '*No full Squirrel.Windows package*'
    Set-Content -LiteralPath (Join-Path $directory 'installer/MaterialVmLabsSetup.exe') -Value '' -NoNewline
    Assert-Throws { Get-ReleaseFiles $directory $version | Out-Null } '*Invalid release file*'
} finally {
    Remove-Item -LiteralPath (Join-Path $directory 'installer/MaterialVmLabs-delta.nupkg')
    foreach ($name in $names[0..6]) { Remove-Item -LiteralPath (Join-Path $directory $name) }
    Remove-Item -LiteralPath (Join-Path $directory 'installer')
    Remove-Item -LiteralPath $directory
}

$source = 'a' * 40
function Invoke-ReleaseApi([string]$Endpoint, [switch]$AllowMissing) {
    if ($Endpoint -like '*/git/ref/tags/*') { return @{ object = $script:object } }
    if ($Endpoint -like '*/git/tags/*') { return @{ object = $script:peeled } }
    throw "Unexpected fixture endpoint $Endpoint"
}
$object = @{ type = 'commit'; sha = $source }
Assert-ReleaseTag 'example/example' $tag $source
$object = @{ type = 'tag'; sha = 'b' * 40 }
$peeled = @{ type = 'commit'; sha = $source }
Assert-ReleaseTag 'example/example' $tag $source
$peeled.sha = 'c' * 40
Assert-Throws { Assert-ReleaseTag 'example/example' $tag $source } '*does not resolve to commit*'
$peeled = $object
Assert-Throws { Assert-ReleaseTag 'example/example' $tag $source } '*cannot be resolved*'
Write-Host 'Release publisher fixtures passed.'
