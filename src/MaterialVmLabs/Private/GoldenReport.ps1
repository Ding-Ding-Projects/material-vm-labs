Set-StrictMode -Version 2.0

# The full report of a golden image build, opened on this PC: downloaded and decrypted with this PC's key,
# then shown as a web page in its own container on the local network, or as a desktop app.

$script:MvlReportLabel = 'com.materialvmlabs.golden-report'

function Get-MvlLanAddress {
    # The address other devices on the local network use. A VPN often owns the default route, so a real
    # adapter with a gateway comes first (seen 2026-12-01: the VPN's own address was chosen).
    param($Configurations)
    $all = if ($PSBoundParameters.ContainsKey('Configurations')) { @($Configurations) } else {
        @(Get-NetIPConfiguration | Where-Object { $_.IPv4Address -and $_.IPv4DefaultGateway } | ForEach-Object {
                $a = Get-NetAdapter -InterfaceIndex $_.InterfaceIndex -ErrorAction SilentlyContinue
                [pscustomobject]@{ Address = [string]@($_.IPv4Address)[0].IPAddress; Physical = [bool]($a -and $a.HardwareInterface) }
            })
    }
    $pick = @($all | Where-Object { $_.Physical }) + @($all | Where-Object { -not $_.Physical }) | Where-Object { $_.Address -notlike '169.254.*' } | Select-Object -First 1
    if ($pick) { return $pick.Address }
    return '127.0.0.1'
}

function Get-MvlReportDir { param([Parameter(Mandatory)][string]$Kind) return (Join-Path (Join-Path (Get-MvlGoldenDir) $Kind) 'report') }

function Get-MvlDocker {
    $cmd = Get-Command docker.exe -ErrorAction SilentlyContinue
    if (-not $cmd) { throw 'Docker is not installed. Install Docker Desktop to host the report, or open the desktop report instead.' }
    $r = Invoke-MvlNative -FilePath $cmd.Source -ArgumentList @('version', '--format', '{{.Server.Version}}') -AllowFailure -TimeoutSeconds 60
    if ($r.ExitCode -ne 0) { throw 'Docker is not running. Start Docker Desktop and try again, or open the desktop report instead.' }
    return $cmd.Source
}

function Save-MvlGoldenReport {
    # Downloads the latest report of a kind (or opens a downloaded folder or zip) and decrypts it.
    param([Parameter(Mandatory)][ValidateSet('test', 'configmgr', 'exchange')][string]$Kind, [string]$From)
    $dir = Get-MvlReportDir $Kind
    $work = Join-Path $dir 'incoming'
    if (Test-Path -LiteralPath $work) { Remove-Item -LiteralPath $work -Recurse -Force }
    New-Item -ItemType Directory -Path $work -Force | Out-Null
    try {
        if ($From) {
            if (-not (Test-Path -LiteralPath $From)) { throw "There is nothing at $From." }
            if ((Get-Item -LiteralPath $From).PSIsContainer) { $parts = $From }
            else { Expand-Archive -LiteralPath $From -DestinationPath (Join-Path $work 'parts'); $parts = Join-Path $work 'parts' }
        } else {
            $s = Get-MvlGoldenState
            if (-not $s) { throw 'Set up golden image builds first (mvl golden setup).' }
            $ref = "ghcr.io/$($s.repo.ToLowerInvariant())/golden-report-$Kind`:latest"
            $parts = Join-Path $work 'parts'
            New-Item -ItemType Directory -Path $parts -Force | Out-Null
            Write-MvlPhase "Downloading $ref."
            (Invoke-MvlNodeScript -Script 'golden-oci.mjs' -Arguments @('pull', $ref, $parts)).Trim() -split "`n" | ForEach-Object { if ($_.Trim()) { Write-MvlPhase $_.Trim() } }
        }
        $manifest = Join-Path $parts 'golden.manifest.json'
        if (-not (Test-Path -LiteralPath $manifest)) { throw "No golden.manifest.json in $parts. Download every file of the report into one folder." }
        $tar = Join-Path $work 'report.tar'
        $null = Unprotect-MvlGoldenImage -Manifest $manifest -Output $tar
        $open = Join-Path $work 'open'
        New-Item -ItemType Directory -Path $open -Force | Out-Null
        Invoke-MvlNative -FilePath "$env:SystemRoot\System32\tar.exe" -ArgumentList @('-xf', $tar, '-C', $open) -Display 'tar' | Out-Null
        $info = Get-Content -LiteralPath (Join-Path $open 'bundle.json') -Raw | ConvertFrom-Json
        if ($info.kind -ne $Kind) { throw "This report is for the $($info.kind) image, not $Kind." }
        $current = Join-Path $dir 'current'
        if (Test-Path -LiteralPath $current) { Remove-Item -LiteralPath $current -Recurse -Force }
        Move-Item -LiteralPath $open -Destination $current
        Write-MvlPhase "The report of run $($info.runId) is decrypted on this PC." ok
        return [pscustomobject]@{ kind = $Kind; runId = $info.runId; folder = $current }
    } finally { Remove-Item -LiteralPath $work -Recurse -Force -ErrorAction SilentlyContinue }
}

function Get-MvlGoldenReport {
    # The decrypted report on this PC, or nothing.
    param([Parameter(Mandatory)][string]$Kind)
    $f = Join-Path (Join-Path (Get-MvlReportDir $Kind) 'current') 'bundle.json'
    if (-not (Test-Path -LiteralPath $f)) { return $null }
    try { $i = Get-Content -LiteralPath $f -Raw | ConvertFrom-Json } catch { return $null }
    [pscustomobject]@{ kind = $Kind; runId = $i.runId; image = $i.image; desktop = $i.desktop; folder = (Split-Path -Parent $f) }
}

function Start-MvlGoldenReportHost {
    param([Parameter(Mandatory)][ValidateSet('test', 'configmgr', 'exchange')][string]$Kind)
    $rep = Get-MvlGoldenReport $Kind
    if (-not $rep) { $null = Save-MvlGoldenReport -Kind $Kind; $rep = Get-MvlGoldenReport $Kind }
    if ($rep.image -notmatch '\Agolden-report-[a-z]+:run-\d+\z') { throw "The report names an unexpected image: $($rep.image)" }
    $docker = Get-MvlDocker
    Stop-MvlGoldenReportHost -Kind $Kind -Quiet
    Write-MvlPhase 'Loading the report into Docker.'
    Invoke-MvlNative -FilePath $docker -ArgumentList @('load', '-i', (Join-Path $rep.folder 'report-image.tar.gz')) -Display 'docker load' | Out-Null
    $used = @([Net.NetworkInformation.IPGlobalProperties]::GetIPGlobalProperties().GetActiveTcpListeners() | ForEach-Object { $_.Port })
    $port = 8791..8891 | Where-Object { $used -notcontains $_ } | Select-Object -First 1
    if (-not $port) { throw 'No free port between 8791 and 8891.' }
    Invoke-MvlNative -FilePath $docker -ArgumentList @('run', '-d', '--name', "mvl-golden-report-$Kind", '--label', "$script:MvlReportLabel=$Kind", '--read-only', '--tmpfs', '/tmp', '--cap-drop', 'ALL', '-p', "$port`:8080", $rep.image) -Display 'docker run' | Out-Null
    $url = "http://$(Get-MvlLanAddress):$port/"
    try {
        Wait-MvlCondition -TimeoutMinutes 2 -IntervalSeconds 2 -Waiting 'the report to answer' -Condition { try { (Invoke-WebRequest -UseBasicParsing -Uri $url -TimeoutSec 10).StatusCode -eq 200 } catch { $false } } | Out-Null
    } catch {
        Stop-MvlGoldenReportHost -Kind $Kind -Quiet
        throw "The report did not answer at $url within two minutes, so it was stopped."
    }
    Write-MvlPhase "The report is at $url" ok
    return [pscustomobject]@{ kind = $Kind; url = $url; runId = $rep.runId; running = $true }
}

function Stop-MvlGoldenReportHost {
    # Removes only the container this app made for this kind.
    param([Parameter(Mandatory)][string]$Kind, [switch]$Quiet)
    $docker = Get-MvlDocker
    $r = Invoke-MvlNative -FilePath $docker -ArgumentList @('ps', '-aq', '--filter', "label=$script:MvlReportLabel=$Kind") -AllowFailure
    $ids = @($r.StdOut -split '\s+' | Where-Object { $_ -match '\A[0-9a-f]{6,}\z' })
    foreach ($id in $ids) { Invoke-MvlNative -FilePath $docker -ArgumentList @('rm', '-f', $id) -AllowFailure | Out-Null }
    if (-not $Quiet) { Write-MvlPhase $(if ($ids.Count) { 'The report is stopped.' } else { 'The report was not running.' }) ok }
    return [pscustomobject]@{ kind = $Kind; running = $false }
}

function Get-MvlGoldenReportStatus {
    param([Parameter(Mandatory)][string]$Kind)
    $rep = Get-MvlGoldenReport $Kind
    $url = ''
    try {
        $docker = Get-MvlDocker
        $r = Invoke-MvlNative -FilePath $docker -ArgumentList @('ps', '--filter', "label=$script:MvlReportLabel=$Kind", '--format', '{{.Ports}}') -AllowFailure
        if ($r.StdOut -match ':(\d+)->8080') { $url = "http://$(Get-MvlLanAddress):$($Matches[1])/" }
    } catch { $url = '' }
    [pscustomobject]@{ kind = $Kind; downloaded = [bool]$rep; runId = $(if ($rep) { $rep.runId } else { $null }); running = [bool]$url; url = $url }
}

function Open-MvlGoldenReportDesktop {
    param([Parameter(Mandatory)][ValidateSet('test', 'configmgr', 'exchange')][string]$Kind, [switch]$NoLaunch)
    $rep = Get-MvlGoldenReport $Kind
    if (-not $rep) { $null = Save-MvlGoldenReport -Kind $Kind; $rep = Get-MvlGoldenReport $Kind }
    if ($rep.desktop -match '[\\/:*?"<>|]') { throw "The report names an unexpected program: $($rep.desktop)" }
    $app = Join-Path $rep.folder 'desktop'
    $exe = Join-Path $app $rep.desktop
    if (-not (Test-Path -LiteralPath $exe)) {
        Write-MvlPhase 'Unpacking the desktop report.'
        New-Item -ItemType Directory -Path $app -Force | Out-Null
        Invoke-MvlNative -FilePath "$env:SystemRoot\System32\tar.exe" -ArgumentList @('-xf', (Join-Path $rep.folder 'desktop.zip'), '-C', $app) -Display 'tar' | Out-Null
        if (-not (Test-Path -LiteralPath $exe)) { throw "The desktop report has no $($rep.desktop)." }
    }
    if (-not $NoLaunch) { Start-Process -FilePath $exe -WorkingDirectory $app; Write-MvlPhase 'The desktop report is open.' ok }
    return [pscustomobject]@{ kind = $Kind; program = $exe; opened = -not $NoLaunch }
}

function Open-MvlGoldenFiles {
    # Opens an image whose encrypted parts were downloaded by hand.
    param([Parameter(Mandatory)][ValidateSet('test', 'configmgr', 'exchange')][string]$Kind, [Parameter(Mandatory)][string]$From)
    $manifest = Join-Path $From 'golden.manifest.json'
    if (-not (Test-Path -LiteralPath $manifest)) { throw "No golden.manifest.json in $From. Download every file of the image into one folder." }
    $dl = Join-Path (Join-Path (Get-MvlGoldenDir) $Kind) 'download'
    $infoFile = Join-Path $From 'golden.image.json'
    if ($Kind -ne 'test') {
        if (-not (Test-Path -LiteralPath $infoFile)) { throw "No golden.image.json in $From." }
        $info = Get-Content -LiteralPath $infoFile -Raw | ConvertFrom-Json
        if ($info.kind -ne $Kind) { throw "These files are the $($info.kind) image, not $Kind." }
    }
    New-Item -ItemType Directory -Path $dl -Force | Out-Null
    # Copied, so the downloaded files stay where the person put them.
    foreach ($f in Get-ChildItem -LiteralPath $From -File | Where-Object { $_.Name -match '\Agolden\.(part\.\d{4}|manifest\.json|image\.json|test\.json)\z' }) { Copy-Item -LiteralPath $f.FullName -Destination $dl -Force }
    Write-MvlPhase "Opening the files in $From."
    return (Save-MvlGoldenImage -Kind $Kind -AlreadyDownloaded)
}

$script:MvlWordsSlots = 8          # MVL_GOLDEN_VOCABULARY_1 to _8
$script:MvlWordsSlotSize = 46000   # a repository secret holds 48 KB

function Split-MvlText {
    # Pure: cuts a packed vocabulary into secret-sized pieces, in order.
    param([Parameter(Mandatory)][string]$Text, [int]$Size = $script:MvlWordsSlotSize)
    $out = @(); for ($i = 0; $i -lt $Text.Length; $i += $Size) { $out += $Text.Substring($i, [math]::Min($Size, $Text.Length - $i)) }
    return , $out
}

function Set-MvlGoldenWords {
    # Keeps a personal vocabulary as an encrypted repository secret; only the encrypted report uses it.
    param([string]$Json, [switch]$Clear)
    $s = Get-MvlGoldenState
    if (-not $s) { throw 'Set up golden image builds first (mvl golden setup).' }
    # Every slot, and the single secret of earlier versions, is removed before new words go in.
    foreach ($n in @('MVL_GOLDEN_VOCABULARY') + (1..$script:MvlWordsSlots | ForEach-Object { "MVL_GOLDEN_VOCABULARY_$_" })) {
        $r = Invoke-MvlGh -Arguments @('secret', 'delete', $n, '--repo', $s.repo) -AllowFailure
        if ($r.ExitCode -ne 0 -and "$($r.StdErr)" -notmatch '404|not found|Not Found') { throw "The vocabulary could not be removed: $($r.StdErr.Trim())" }
    }
    if ($Clear) {
        Write-MvlPhase 'Reports use their normal wording again, from the next build.' ok
        return [pscustomobject]@{ words = 0 }
    }
    if ($Json.Length -gt 2MB) { throw 'The vocabulary file is larger than 2 MB.' }
    try { $j = $Json | ConvertFrom-Json } catch { throw 'That is not a valid JSON file.' }
    if (-not ($j -and $j.PSObject.Properties['entries'] -and $j.entries)) { throw 'The file has no entries.' }
    $count = @($j.entries.PSObject.Properties).Count
    $ms = New-Object IO.MemoryStream
    $gz = New-Object IO.Compression.GZipStream($ms, [IO.Compression.CompressionMode]::Compress)
    $b = [Text.Encoding]::UTF8.GetBytes($Json); $gz.Write($b, 0, $b.Length); $gz.Close()
    $packed = [Convert]::ToBase64String($ms.ToArray())
    $pieces = Split-MvlText $packed
    if ($pieces.Count -gt $script:MvlWordsSlots) { throw "The vocabulary needs $($pieces.Count) repository secrets when packed; $script:MvlWordsSlots is the most a build reads." }
    for ($i = 0; $i -lt $pieces.Count; $i++) { Invoke-MvlGh -Arguments @('secret', 'set', "MVL_GOLDEN_VOCABULARY_$($i + 1)", '--repo', $s.repo) -StandardInput $pieces[$i] | Out-Null }
    Write-MvlPhase "Stored $count words as $($pieces.Count) encrypted repository secret$(if ($pieces.Count -ne 1) { 's' }). Only the encrypted report uses them, from the next build; the public page keeps its normal wording." ok
    return [pscustomobject]@{ words = $count; secrets = $pieces.Count }
}
