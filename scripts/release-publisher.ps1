function Get-ReleaseFiles([string]$Directory, [string]$Version) {
    $required = @(
        "material-vm-labs-$Version.zip",
        "MaterialVmLabs-$Version.exe",
        "MaterialVmLabs-Docs-$Version.exe",
        "MaterialVmLabs-Build-$Version.exe",
        'material-vm-labs-docs.pdf',
        'installer/MaterialVmLabsSetup.exe',
        'installer/RELEASES'
    )
    foreach ($name in $required) {
        $file = Get-Item -LiteralPath (Join-Path $Directory $name) -ErrorAction Stop
        if ($file.PSIsContainer -or $file.Length -eq 0) { throw "Invalid release file: $name" }
        $file
    }

    $installer = Join-Path $Directory 'installer'
    $packages = @(Get-ChildItem -LiteralPath $installer -File -Filter '*.nupkg')
    if (-not ($packages | Where-Object { $_.Name -like '*-full.nupkg' })) {
        throw 'No full Squirrel.Windows package was produced.'
    }
    foreach ($package in $packages) {
        if ($package.Length -eq 0) { throw "Empty Squirrel.Windows package: $($package.Name)" }
        $package
    }
}

function Invoke-ReleaseApi([string]$Endpoint, [switch]$AllowMissing) {
    $PSNativeCommandUseErrorActionPreference = $false
    $response = & gh api $Endpoint 2>&1
    if ($LASTEXITCODE -eq 0) { return (($response -join "`n") | ConvertFrom-Json) }
    if ($AllowMissing -and ($response -join "`n") -match '\(HTTP 404\)') { return $null }
    throw "GitHub API request failed for $Endpoint (exit $LASTEXITCODE)."
}

function Assert-ReleaseTag([string]$Repository, [string]$Tag, [string]$Source, [switch]$AllowMissing) {
    $ref = Invoke-ReleaseApi "repos/$Repository/git/ref/tags/$Tag" -AllowMissing:$AllowMissing
    if ($null -eq $ref) { return }
    $object = $ref.object
    $seen = [System.Collections.Generic.HashSet[string]]::new()
    while ($object.type -ceq 'tag') {
        if ($object.sha -cnotmatch '^[0-9a-f]{40}$' -or $seen.Count -ge 5 -or -not $seen.Add($object.sha)) {
            throw "Tag $Tag cannot be resolved through its annotated tag objects."
        }
        $object = (Invoke-ReleaseApi "repos/$Repository/git/tags/$($object.sha)").object
    }
    if ($object.type -cne 'commit' -or $object.sha -cne $Source) {
        throw "Tag $Tag does not resolve to commit $Source."
    }
}

function Assert-ReleaseAssets($Release, [string]$Tag, [array]$Files) {
    if ($Release.tag_name -cne $Tag -or $Release.draft -ne $false -or $Release.prerelease -ne $false) {
        throw "Release $Tag is missing or is not a normal release."
    }
    if (@($Release.assets).Count -ne $Files.Count) { throw "Unexpected asset inventory for release $Tag." }
    foreach ($file in $Files) {
        $matching = @($Release.assets | Where-Object { $_.name -ceq $file.Name })
        if ($matching.Count -ne 1) { throw "Missing or duplicate release file: $($file.Name)" }
        $asset = $matching[0]
        if ($asset.state -cne 'uploaded' -or $asset.size -ne $file.Length -or
            $asset.digest -cne "sha256:$($file.Hash)" -or $asset.browser_download_url -notlike 'https://github.com/*') {
            throw "GitHub reported an invalid size, digest or download URL for $($file.Name)."
        }
    }
}

function Publish-Release([string]$Repository, [string]$Tag, [string]$Source, [string]$Title,
    [string]$Notes, [array]$Files) {
    if ($Source -cnotmatch '^[0-9a-f]{40}$' -or (git rev-parse HEAD) -cne $Source) {
        throw 'Release source must be the full SHA of the checked-out commit.'
    }
    $main = (Invoke-ReleaseApi "repos/$Repository/git/ref/heads/main").object.sha
    if ($main -cnotmatch '^[0-9a-f]{40}$') { throw "Could not resolve main for $Repository." }
    if ($Source -cne $main) {
        $comparison = Invoke-ReleaseApi "repos/$Repository/compare/$Source...${main}?per_page=1"
        if ($comparison.status -cne 'ahead' -or $comparison.merge_base_commit.sha -cne $Source) {
            throw "Commit $Source is outside the verified main history at $main."
        }
    }

    $endpoint = "repos/$Repository/releases/tags/$Tag"
    $release = Invoke-ReleaseApi $endpoint -AllowMissing
    Assert-ReleaseTag $Repository $Tag $Source -AllowMissing:($null -eq $release)
    if ($null -eq $release) {
        # An older run can finish after main has advanced. Keep it out of the update feed.
        $latest = if ($Source -ceq $main) { 'true' } else { 'false' }
        $paths = @($Files.Path)
        & gh release create $Tag --repo $Repository --target $Source --title $Title --notes-file $Notes "--latest=$latest" @paths
        if ($LASTEXITCODE -ne 0) { throw "GitHub could not publish release $Tag (exit $LASTEXITCODE)." }
        $release = Invoke-ReleaseApi $endpoint
        Assert-ReleaseTag $Repository $Tag $Source
    }
    Assert-ReleaseAssets $release $Tag $Files
    Write-Host "Verified normal release $Tag at $Source with $($Files.Count) assets."
}
