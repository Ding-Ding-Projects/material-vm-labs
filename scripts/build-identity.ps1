# Shared source and file identity checks for packaging and the explicit run command.
function Get-BuildPath([string]$RelativePath) {
    if ($RelativePath -notmatch '^[^/:\\]+(?:[/\\][^/:\\]+)*$') {
        throw "Invalid build path: $RelativePath"
    }
    $path = $root
    foreach ($part in ($RelativePath -split '[/\\]')) {
        if ($part -in '.', '..' -or $part -match '[. ]$') { throw "Invalid build path: $RelativePath" }
        $path = Join-Path $path $part
        $item = Get-Item -LiteralPath $path -Force -ErrorAction SilentlyContinue
        if ($item -and ($item.Attributes -band [IO.FileAttributes]::ReparsePoint)) {
            throw "Build paths cannot traverse links: $RelativePath"
        }
    }
    $path
}

function Get-BuildFileHash([string]$RelativePath) {
    $path = Get-BuildPath $RelativePath
    $item = Get-Item -LiteralPath $path -ErrorAction Stop
    if ($item.PSIsContainer -or $item.Length -eq 0) { throw "Expected a nonempty file at $RelativePath." }
    (Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash.ToLowerInvariant()
}

function Read-BuildManifest {
    $manifest = Get-Content -LiteralPath (Get-BuildPath 'dependencies.json') -Raw | ConvertFrom-Json
    if ($manifest.schemaVersion -ne 1 -or $manifest.build.entrypoint -cne 'build.bat' -or
        $manifest.build.packageCommand -cne 'scripts/build-companion.ps1 -Mode portable' -or
        $manifest.build.installer.command -cne 'build-installer.bat' -or
        @($manifest.build.targets | Where-Object { $_.default -eq $true }).Count -ne 1) {
        throw 'dependencies.json has an unsupported build definition.'
    }
    $manifest
}

function Get-BuildSource {
    $manifest = Read-BuildManifest
    $version = (Get-Content -LiteralPath (Get-BuildPath $manifest.build.versionFile) -Raw).Trim()
    if ($version -notmatch '^\d+\.\d+\.\d+(?:[-+][a-zA-Z0-9.-]+)?$') { throw 'Invalid build version.' }
    $gitCommand = Get-Command git.exe -ErrorAction SilentlyContinue
    if (Test-Path -LiteralPath (Join-Path $root '.git')) {
        if (-not $gitCommand) { throw 'Git is required to verify this checkout.' }
        $top = & $gitCommand.Source -C $root rev-parse --show-toplevel
        if ($LASTEXITCODE -ne 0 -or [IO.Path]::GetFullPath($top) -ne $root) { throw 'Cannot verify checkout root.' }
        $dirty = @(& $gitCommand.Source -C $root status --porcelain=v1 --untracked-files=all)
        if ($LASTEXITCODE -ne 0) { throw 'Cannot verify checkout status.' }
        if ($dirty.Count) { throw "Packaging and launch require committed source. First change: $($dirty[0])" }
        $commit = & $gitCommand.Source -C $root rev-parse HEAD
        if ($LASTEXITCODE -ne 0) { throw 'Cannot verify checkout commit.' }
        $tree = & $gitCommand.Source -C $root rev-parse 'HEAD^{tree}'
        if ($LASTEXITCODE -ne 0) { throw 'Cannot verify source tree.' }
        $index = & $gitCommand.Source -C $root write-tree
        if ($LASTEXITCODE -ne 0 -or $index -ne $tree) { throw 'Cannot verify matching index tree.' }
    } else {
        $archive = Get-Content -LiteralPath (Get-BuildPath 'source-manifest.json') -Raw | ConvertFrom-Json
        $commit = $archive.commit
        if ($archive.product -cne 'material-vm-labs' -or $archive.version -cne $version -or
            -not $archive.files -or $archive.files.path -notcontains 'dependencies.json' -or
            $archive.files.path -notcontains $manifest.build.versionFile) {
            throw 'Embedded source manifest is incomplete or incompatible.'
        }
        foreach ($file in $archive.files) {
            $path = Get-BuildPath $file.path
            if ($file.sha256 -notmatch '^[0-9a-f]{64}$' -or
                (Get-FileHash -LiteralPath $path -Algorithm SHA256).Hash -ine $file.sha256) {
                throw "Embedded source changed: $($file.path)"
            }
        }
        $tree = Get-BuildFileHash 'source-manifest.json'
        $index = $null
    }
    if ($commit -notmatch '^[0-9a-f]{40}$') { throw 'Invalid source commit.' }
    [pscustomobject]@{
        commit = $commit
        tree = $tree
        index = $index
        version = $version
        manifestSha256 = Get-BuildFileHash 'dependencies.json'
        manifestSchema = $manifest.schemaVersion
    }
}

function Assert-BuildSource($Expected, $Actual) {
    foreach ($property in 'commit', 'tree', 'index', 'version', 'manifestSha256', 'manifestSchema') {
        if ($Expected.PSObject.Properties.Name -notcontains $property -or $Expected.$property -cne $Actual.$property) {
            throw "Build source mismatch: $property."
        }
    }
}

function Get-PortableTargetPaths($Target, [string]$Version) {
    $output = $Target.output.Replace('{version}', $Version)
    $start = $Target.start.Replace('{version}', $Version)
    $asar = "$($Target.unpacked)/resources/app.asar"
    if ($Target.name -notmatch '^[a-z]+$' -or $output -cne $start -or
        $Target.asar -cne $asar -or $Target.unpacked -cne "companion/out/$($Target.name)/win-unpacked" -or
        $output -notmatch '^dist/[^/\\]+\.exe$') {
        throw "Invalid output definition for $($Target.name)."
    }
    [pscustomobject]@{
        output = $output
        asar = $asar
        packagedExe = "companion/out/$($Target.name)/$([IO.Path]::GetFileName($output))"
    }
}
