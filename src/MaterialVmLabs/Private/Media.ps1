Set-StrictMode -Version 2.0

# Official Windows 11 evaluation media from the Microsoft Evaluation Center.
# Microsoft does not publish SHA-256 values for evaluation ISOs, so verification is:
#   1. the redirect chain ends on an HTTPS host under microsoft.com,
#   2. the byte count is compared with the Content-Length Microsoft served and any
#      difference is reported, but does not fail on its own (Microsoft refreshes these
#      images and the size it reports can lag); steps 3 and 4 decide,
#   3. setup.exe and sources\setup.exe inside the image carry a valid Microsoft
#      Authenticode signature, and the image holds sources\install.wim or install.esd,
#   4. the SHA-256 of the verified ISO is recorded, and every later use re-checks it.

$script:MvlMediaCatalog = @{
    'en-us' = 'https://go.microsoft.com/fwlink/?LinkId=2382600&clcid=0x409&culture=en-us&country=us'
    'en-gb' = 'https://go.microsoft.com/fwlink/?LinkId=2382700&clcid=0x409&culture=en-us&country=us'
}

# Official Windows Server 2025 evaluation media (180-day evaluation, build 26100) from the
# Microsoft Evaluation Center. Verified exactly like the Windows 11 media above.
$script:MvlServerMediaCatalog = @{
    'en-us' = 'https://go.microsoft.com/fwlink/?linkid=2293312&clcid=0x409&culture=en-us&country=us'
}

function Resolve-MvlMediaUrl {
    param([Parameter(Mandatory)][string]$Url)
    $current = $Url
    for ($i = 0; $i -lt 6; $i++) {
        $req = [System.Net.HttpWebRequest]::Create($current)
        $req.Method = 'HEAD'
        $req.AllowAutoRedirect = $false
        $resp = $null
        try { $resp = $req.GetResponse() } catch [System.Net.WebException] { $resp = $_.Exception.Response }
        if (-not $resp) { throw "No response from $current" }
        try {
            $code = [int]$resp.StatusCode
            if ($code -ge 300 -and $code -lt 400) { $current = $resp.Headers['Location']; continue }
            return [pscustomobject]@{ Url = $current; Length = [int64]$resp.ContentLength; Status = $code }
        } finally { $resp.Close() }
    }
    throw "Too many redirects resolving $Url"
}

function Test-MvlMicrosoftHost {
    param([Parameter(Mandatory)][string]$Url)
    $u = [Uri]$Url
    return ($u.Scheme -eq 'https' -and ($u.Host -eq 'microsoft.com' -or $u.Host.EndsWith('.microsoft.com')))
}

function Test-MvlMediaContents {
    param([Parameter(Mandatory)][string]$IsoPath, [switch]$Server)
    try { $existing = Get-DiskImage -ImagePath $IsoPath -ErrorAction Stop }
    catch {
        # Seen 2026-11-24: a process inside a packaged (MSIX) app has its AppData writes redirected into the
        # package's private folder, where the Windows disk-image service cannot find the file.
        if ((Test-Path -LiteralPath $IsoPath) -and $IsoPath -match '\\AppData\\') {
            throw "Windows could not open $IsoPath although the file exists. If this runs inside a packaged app's sandbox, its AppData files are redirected where the disk service cannot see them; choose a state folder outside AppData. ($($_.Exception.Message))"
        }
        throw
    }
    $ownsMount = -not $existing.Attached
    $mounted = if ($ownsMount) { Mount-DiskImage -ImagePath $IsoPath -PassThru -Access ReadOnly -StorageType ISO -ErrorAction Stop } else { $existing }
    try {
        $letter = ($mounted | Get-Volume).DriveLetter
        if (-not $letter) { Start-Sleep -Seconds 2; $letter = (Get-DiskImage -ImagePath $IsoPath | Get-Volume).DriveLetter }
        if (-not $letter) { throw 'The mounted installation ISO has no readable drive letter.' }
        $root = "${letter}:\"
        $checks = @()
        foreach ($rel in @('setup.exe', 'sources\setup.exe')) {
            $f = Join-Path $root $rel
            if (-not (Test-Path -LiteralPath $f)) { throw "Media is missing $rel" }
            $sig = Get-AuthenticodeSignature -LiteralPath $f
            $subject = if ($sig.SignerCertificate) { $sig.SignerCertificate.Subject } else { '' }
            $ok = ($sig.Status -eq 'Valid' -and $subject -match 'O=Microsoft Corporation')
            $checks += [pscustomobject]@{ file = $rel; status = "$($sig.Status)"; signer = $subject; ok = $ok }
            if (-not $ok) { throw "Authenticode check failed for ${rel}: $($sig.Status) $subject" }
        }
        $image = @('sources\install.wim', 'sources\install.esd') | Where-Object { Test-Path -LiteralPath (Join-Path $root $_) } | Select-Object -First 1
        if (-not $image) { throw 'Media holds no sources\install.wim or install.esd.' }
        $editions = @()
        if ($Server) {
            $imagePath = Join-Path $root $image
            $images = $null
            try {
                $images = @(foreach ($entry in (Get-WindowsImage -ImagePath $imagePath -ErrorAction Stop)) {
                    Get-WindowsImage -ImagePath $imagePath -Index $entry.ImageIndex -ErrorAction Stop
                })
            } catch {
                # Get-WindowsImage needs elevation; the image's own metadata needs none.
                $images = @(Read-MvlWimImageInfo -ImagePath $imagePath)
            }
            $editions = @(foreach ($detail in $images) { ConvertTo-MvlServerMediaEdition $detail })
            if (-not $editions.Count) { throw 'No supported Server 2025 x64 edition was found on the ISO.' }
        } else { try {
            $editions = @(Get-WindowsImage -ImagePath (Join-Path $root $image) -ErrorAction Stop | ForEach-Object { [pscustomobject]@{ index = $_.ImageIndex; name = $_.ImageName } })
        } catch {
            # Listing editions needs elevation; index 1 is used when it cannot be read.
            $editions = @([pscustomobject]@{ index = 1; name = 'unread (listing editions needs elevation)' })
        } }
        return [pscustomobject]@{ signatures = $checks; image = $image; editions = $editions }
    } finally {
        if ($ownsMount) { Dismount-DiskImage -ImagePath $IsoPath | Out-Null }
    }
}

function Read-MvlWimImageInfo {
    <#
      Reads the image list from a WIM or ESD file's own XML metadata, which needs no elevation.
      Header layout: the XML resource header sits at byte 72 (7-byte stored size, 1 flag byte,
      8-byte offset, 8-byte original size); the XML itself is stored uncompressed as UTF-16LE.
      Returns objects shaped like Get-WindowsImage detail output for the fields used here.
    #>
    param([Parameter(Mandatory)][string]$ImagePath)
    $stream = [IO.File]::Open($ImagePath, 'Open', 'Read', 'Read')
    try {
        $reader = [IO.BinaryReader]::new($stream)
        $magic = [Text.Encoding]::ASCII.GetString($reader.ReadBytes(8))
        if ($magic -ne "MSWIM`0`0`0") { throw 'The installation image is not a WIM or ESD file.' }
        $stream.Position = 72
        $size = $reader.ReadUInt64() -band 0x00FFFFFFFFFFFFFF
        $offset = $reader.ReadInt64()
        if ($size -lt 2 -or $size -gt 64MB -or $offset -le 0 -or ($offset + [int64]$size) -gt $stream.Length) {
            throw 'The installation image has no readable metadata.'
        }
        $stream.Position = $offset
        $text = [Text.Encoding]::Unicode.GetString($reader.ReadBytes([int]$size)).TrimStart([char]0xFEFF).TrimEnd([char]0)
    } finally { $stream.Dispose() }
    $settings = [Xml.XmlReaderSettings]::new()
    $settings.DtdProcessing = 'Prohibit'
    $settings.XmlResolver = $null
    $doc = [Xml.XmlDocument]::new()
    $doc.XmlResolver = $null
    $doc.Load([Xml.XmlReader]::Create([IO.StringReader]::new($text), $settings))
    foreach ($image in $doc.SelectNodes('/WIM/IMAGE')) {
        $windows = $image.SelectSingleNode('WINDOWS')
        if (-not $windows) { continue }
        $v = $windows.SelectSingleNode('VERSION')
        $field = { param($node, $name) $n = $node.SelectSingleNode($name); if ($n) { $n.InnerText } else { '' } }
        $version = '{0}.{1}.{2}.{3}' -f (& $field $v 'MAJOR'), (& $field $v 'MINOR'), (& $field $v 'BUILD'), (& $field $v 'SPBUILD')
        [pscustomobject]@{
            ImageIndex = [int]$image.GetAttribute('INDEX')
            ImageName = [string](& $field $image 'NAME')
            Architecture = [string](& $field $windows 'ARCH')
            Version = $version
            EditionId = [string](& $field $windows 'EDITIONID')
            InstallationType = [string](& $field $windows 'INSTALLATIONTYPE')
        }
    }
}

function ConvertTo-MvlServerMediaEdition {
    param([Parameter(Mandatory)]$Image)
    if ($Image.Architecture -notin @('9', 'x64', 'amd64') -or ([version]$Image.Version).Build -ne 26100 -or
        $Image.EditionId -notmatch '\AServer(?:Standard|Datacenter)(?:Eval)?\z' -or
        $Image.InstallationType -notin @('Server', 'Server Core')) { return }
    [pscustomobject]@{
        index = [int]$Image.ImageIndex
        name = [string]$Image.ImageName
        edition = [string]$Image.EditionId
        installation = if ($Image.InstallationType -eq 'Server Core') { 'Server Core' } else { 'Desktop Experience' }
    }
}

function Get-MvlServerMedia {
    param([Parameter(Mandatory)][string]$IsoPath)
    $file = Get-Item -LiteralPath $IsoPath -ErrorAction Stop
    if ($file.PSIsContainer -or $file.Extension -ine '.iso') { throw 'Choose a Server 2025 installation ISO.' }
    # Keep the image stable while its signatures, edition inventory and digest are read.
    $lock = [IO.File]::Open($file.FullName, 'Open', 'Read', 'Read')
    try {
        $contents = Test-MvlMediaContents -IsoPath $file.FullName -Server
        [pscustomobject]@{
            path = $file.FullName
            sha256 = (Get-FileHash -InputStream $lock -Algorithm SHA256).Hash.ToLowerInvariant()
            editions = $contents.editions
        }
    } finally { $lock.Dispose() }
}

function Get-MvlMedia {
    <#
      Ensures a verified ISO is present under <home>\media. Reuses a verified file when its
      recorded SHA-256 still matches; otherwise downloads from Microsoft and verifies.
    #>
    param([string]$Language = 'en-us', [switch]$Force, [switch]$Server)
    $catalog = if ($Server) { $script:MvlServerMediaCatalog } else { $script:MvlMediaCatalog }
    if (-not $catalog.ContainsKey($Language)) { throw "Unsupported media language '$Language'." }
    $mediaDir = Join-Path (Get-MvlHome) 'media'
    $receiptPath = Join-Path $mediaDir $(if ($Server) { "media-server-$Language.json" } else { "media-$Language.json" })
    if ((Test-Path -LiteralPath $receiptPath) -and -not $Force) {
        $rec = Get-Content -LiteralPath $receiptPath -Raw | ConvertFrom-Json
        if (Test-Path -LiteralPath $rec.path) {
            Write-MvlPhase "Re-checking recorded SHA-256 of $([IO.Path]::GetFileName($rec.path))"
            if ((Get-MvlFileSha256 $rec.path) -eq $rec.sha256) { Write-MvlPhase 'Media SHA-256 matches the verified record.' ok; return $rec }
            Write-MvlPhase 'Recorded media hash no longer matches; verifying again.' warn
        }
    }

    $resolved = Resolve-MvlMediaUrl $catalog[$Language]
    if (-not (Test-MvlMicrosoftHost $resolved.Url)) { throw "Media link resolved outside Microsoft: $($resolved.Url)" }
    $fileName = [IO.Path]::GetFileName(([Uri]$resolved.Url).AbsolutePath)
    $isoPath = Join-Path $mediaDir $fileName
    $existing = if (Test-Path -LiteralPath $isoPath) { (Get-Item -LiteralPath $isoPath).Length } else { 0 }
    if ($existing -lt $resolved.Length) {
        Write-MvlPhase "Downloading $fileName ($([math]::Round($resolved.Length / 1GB, 2)) GB) from $(([Uri]$resolved.Url).Host)"
        $curl = Join-Path $env:SystemRoot 'System32\curl.exe'
        Invoke-MvlNative -FilePath $curl -ArgumentList @('-fL', '--retry', '5', '-C', '-', '-o', $isoPath, $resolved.Url) -Display 'curl' | Out-Null
    } else {
        Write-MvlPhase "Reusing downloaded $fileName ($existing bytes)." ok
    }
    $len = (Get-Item -LiteralPath $isoPath).Length
    $lengthMatches = ($len -eq $resolved.Length)
    if (-not $lengthMatches) {
        # The size alone does not decide: the signatures inside the image do.
        Write-MvlPhase "Downloaded length $len differs from Microsoft's reported $($resolved.Length); checking the image contents instead." warn
    }

    Write-MvlPhase 'Verifying Microsoft Authenticode signatures inside the image.'
    try { $contents = Test-MvlMediaContents $isoPath -Server:$Server }
    catch {
        if ($lengthMatches) { throw }
        throw "$($_.Exception.Message) The file is also a different size from Microsoft's, so it may be damaged; run 'mvl media --force' to download it again."
    }
    Write-MvlPhase 'Computing SHA-256 of the verified image.'
    $sha = Get-MvlFileSha256 $isoPath
    $rec = [pscustomobject]@{
        language        = $Language
        source          = $catalog[$Language]
        kind            = $(if ($Server) { 'server' } else { 'client' })
        resolvedUrl     = $resolved.Url
        host            = ([Uri]$resolved.Url).Host
        length          = $len
        reportedLength  = $resolved.Length
        lengthMatchesReported = $lengthMatches
        sha256          = $sha
        path            = $isoPath
        build           = ($fileName -split '\.')[0..1] -join '.'
        signatures      = $contents.signatures
        image           = $contents.image
        editions        = $contents.editions
        microsoftPublishesHash = $false
        verifiedAtUtc   = (Get-Date).ToUniversalTime().ToString('o')
    }
    $rec | ConvertTo-Json -Depth 6 | Set-Content -LiteralPath $receiptPath -Encoding UTF8
    Write-MvlPhase "Media verified: $fileName sha256 $sha" ok
    return $rec
}
