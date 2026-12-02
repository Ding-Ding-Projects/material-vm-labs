Set-StrictMode -Version 2.0

# The full report of a golden image build, opened on this PC: downloaded and decrypted with this PC's key,
# then shown on loopback in its own container or in the local desktop viewer.

$script:MvlReportLabel = 'com.materialvmlabs.golden-report'

function Get-MvlReportDir { param([Parameter(Mandatory)][string]$Kind) return (Join-Path (Join-Path (Get-MvlGoldenDir) $Kind) 'report') }

function Get-MvlDocker {
    $cmd = Get-Command docker.exe -ErrorAction SilentlyContinue
    if (-not $cmd) { throw 'Docker is not installed. Install Docker Desktop to host the report, or open the desktop report instead.' }
    foreach ($pipe in 'dockerDesktopLinuxEngine', 'docker_engine') {
        $endpointArgs = @('--host', "npipe:////./pipe/$pipe")
        $r = Invoke-MvlNative -FilePath $cmd.Source -ArgumentList ($endpointArgs + @('version', '--format', '{{.Server.Os}} {{.Server.Version}}')) -AllowFailure -TimeoutSeconds 15
        if ($r.ExitCode -eq 0 -and $r.StdOut.Trim() -match '\Alinux (\d+\.\d+\.\d+)(?:[-+][\w.-]+)?\z') {
            return [pscustomobject]@{ path = $cmd.Source; args = $endpointArgs; version = [version]$Matches[1] }
        }
    }
    throw 'A local Docker Linux engine was not available. Start Docker Desktop or use the private desktop report viewer.'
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
    $neutral = $i.PSObject.Properties['reportPrivacy'] -and $i.reportPrivacy -ceq 'neutral-v1'
    [pscustomobject]@{ kind = $Kind; runId = $i.runId; image = $i.image; neutral = [bool]$neutral; folder = (Split-Path -Parent $f) }
}

function Start-MvlGoldenReportHost {
    param([Parameter(Mandatory)][ValidateSet('test', 'configmgr', 'exchange')][string]$Kind)
    $rep = Get-MvlGoldenReport $Kind
    if (-not $rep) { $null = Save-MvlGoldenReport -Kind $Kind; $rep = Get-MvlGoldenReport $Kind }
    if (-not $rep.neutral) { throw 'This historical report may contain embedded personal wording. Open it in the private desktop viewer.' }
    if ($rep.image -notmatch '\Agolden-report-[a-z]+:run-\d+\z') { throw "The report names an unexpected image: $($rep.image)" }
    $docker = Get-MvlDocker
    if ($docker.version -lt [version]'28.3.3') { throw 'The local report host requires Docker Engine 28.3.3 or later for loopback isolation. Use the private desktop report viewer instead.' }
    Stop-MvlGoldenReportHost -Kind $Kind -Quiet
    Write-MvlPhase 'Loading the report into Docker.'
    Invoke-MvlNative -FilePath $docker.path -ArgumentList ($docker.args + @('load', '-i', (Join-Path $rep.folder 'report-image.tar.gz'))) -Display 'docker load' | Out-Null
    $used = @([Net.NetworkInformation.IPGlobalProperties]::GetIPGlobalProperties().GetActiveTcpListeners() | ForEach-Object { $_.Port })
    $port = 8791..8891 | Where-Object { $used -notcontains $_ } | Select-Object -First 1
    if (-not $port) { throw 'No free port between 8791 and 8891.' }
    Invoke-MvlNative -FilePath $docker.path -ArgumentList ($docker.args + @('run', '-d', '--name', "mvl-golden-report-$Kind", '--label', "$script:MvlReportLabel=$Kind", '--read-only', '--tmpfs', '/tmp', '--cap-drop', 'ALL', '-p', ("127.0.0.1:{0}:8080" -f $port), $rep.image)) -Display 'docker run' | Out-Null
    $url = "http://127.0.0.1:$port/"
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
    $r = Invoke-MvlNative -FilePath $docker.path -ArgumentList ($docker.args + @('ps', '-aq', '--filter', "label=$script:MvlReportLabel=$Kind")) -AllowFailure
    $ids = @($r.StdOut -split '\s+' | Where-Object { $_ -match '\A[0-9a-f]{6,}\z' })
    foreach ($id in $ids) { Invoke-MvlNative -FilePath $docker.path -ArgumentList ($docker.args + @('rm', '-f', $id)) -AllowFailure | Out-Null }
    if (-not $Quiet) { Write-MvlPhase $(if ($ids.Count) { 'The report is stopped.' } else { 'The report was not running.' }) ok }
    return [pscustomobject]@{ kind = $Kind; running = $false }
}

function Get-MvlGoldenReportStatus {
    param([Parameter(Mandatory)][string]$Kind)
    $rep = Get-MvlGoldenReport $Kind
    $url = ''
    try {
        $docker = Get-MvlDocker
        $r = Invoke-MvlNative -FilePath $docker.path -ArgumentList ($docker.args + @('ps', '--filter', "label=$script:MvlReportLabel=$Kind", '--format', '{{.Ports}}')) -AllowFailure
        if ($docker.version -ge [version]'28.3.3' -and $r.StdOut.Trim() -match '\A127\.0\.0\.1:(\d+)->8080/tcp\z') { $url = "http://127.0.0.1:$($Matches[1])/" }
    } catch { $url = '' }
    [pscustomobject]@{ kind = $Kind; downloaded = [bool]$rep; runId = $(if ($rep) { $rep.runId } else { $null }); running = [bool]$url; url = $url }
}

function Get-MvlPrivateReportRoot {
    $root = Join-Path ([Environment]::GetFolderPath('LocalApplicationData')) 'MaterialVmLabs\private-report'
    if (-not (Test-Path -LiteralPath $root)) { New-Item -ItemType Directory -Path $root -Force | Out-Null }
    $folder = Get-Item -LiteralPath $root -Force
    while ($folder) {
        if ($folder.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'The private report data folder is redirected.' }
        $folder = $folder.Parent
    }
    return $root
}

function Get-MvlLocalReportRuntime {
    # The downloaded report never supplies executable code to the local wording viewer.
    $version = '45.3.4'
    $expectedSha = 'b177908b5c48dad990612d7861fc8f03f8c06be0ca3351383a83cc11dd8e9144'
    $root = Get-MvlPrivateReportRoot
    $runtime = Join-Path $root "electron-$version"
    $exe = Join-Path $runtime 'electron.exe'
    if (Test-Path -LiteralPath $exe -PathType Leaf) {
        if (((Get-Item -LiteralPath $runtime -Force).Attributes -bor (Get-Item -LiteralPath $exe -Force).Attributes) -band [IO.FileAttributes]::ReparsePoint) {
            throw 'The private desktop report runtime is redirected.'
        }
        return $exe
    }
    $stage = Join-Path $root ('runtime-' + [guid]::NewGuid().ToString('N'))
    New-Item -ItemType Directory -Path $stage | Out-Null
    try {
        $zip = Join-Path $stage 'runtime.zip'
        Write-MvlPhase 'Getting the pinned runtime for the private desktop report.'
        Invoke-WebRequest -UseBasicParsing -TimeoutSec 180 -Uri "https://github.com/electron/electron/releases/download/v$version/electron-v$version-win32-x64.zip" -OutFile $zip
        if ((Get-MvlFileSha256 $zip) -ne $expectedSha) { throw 'The desktop report runtime did not match its pinned SHA-256.' }
        $files = Join-Path $stage 'files'
        Expand-Archive -LiteralPath $zip -DestinationPath $files
        if (-not (Test-Path -LiteralPath (Join-Path $files 'electron.exe') -PathType Leaf)) { throw 'The verified desktop report runtime has no executable.' }
        try { [IO.Directory]::Move($files, $runtime) } catch {
            if (-not (Test-Path -LiteralPath $exe -PathType Leaf)) { throw }
        }
        return $exe
    } finally { Remove-Item -LiteralPath $stage -Recurse -Force -ErrorAction SilentlyContinue }
}

function Open-MvlGoldenReportDesktop {
    param([Parameter(Mandatory)][ValidateSet('test', 'configmgr', 'exchange')][string]$Kind, [switch]$NoLaunch)
    $rep = Get-MvlGoldenReport $Kind
    if (-not $rep) { $null = Save-MvlGoldenReport -Kind $Kind; $rep = Get-MvlGoldenReport $Kind }
    $exe = Get-MvlLocalReportRuntime
    if (-not $NoLaunch) {
        $viewer = Join-Path $script:MvlModuleRoot 'Golden\local-report'
        $psi = New-Object Diagnostics.ProcessStartInfo
        $psi.FileName = $exe
        $psi.Arguments = ConvertTo-MvlArgument $viewer
        $psi.WorkingDirectory = $viewer
        $psi.UseShellExecute = $false
        $psi.RedirectStandardInput = $true
        if ($psi.PSObject.Properties['StandardInputEncoding']) { $psi.StandardInputEncoding = [Text.UTF8Encoding]::new($false) }
        foreach ($name in 'ELECTRON_RUN_AS_NODE', 'ELECTRON_ENABLE_LOGGING', 'ELECTRON_LOG_FILE', 'NODE_OPTIONS', 'NODE_PATH') {
            $psi.EnvironmentVariables.Remove($name)
        }
        $inputJson = @{ folder = $rep.folder; words = (Get-MvlGoldenLocalWords) } | ConvertTo-Json -Compress
        $bytes = [Text.Encoding]::UTF8.GetBytes($inputJson)
        $process = [Diagnostics.Process]::Start($psi)
        try { $process.StandardInput.BaseStream.Write($bytes, 0, $bytes.Length) }
        finally { [Array]::Clear($bytes, 0, $bytes.Length); $process.StandardInput.Close(); $process.Dispose() }
        Write-MvlPhase 'The private desktop report viewer was started.' ok
    }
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

$script:MvlGoldenWordsEntropy = [Text.Encoding]::UTF8.GetBytes('MaterialVmLabs private report wording v1')

function Get-MvlGoldenLocalWords {
    $file = Join-Path (Get-MvlPrivateReportRoot) 'wording.dpapi'
    if (-not (Test-Path -LiteralPath $file -PathType Leaf)) { return '' }
    if ((Get-Item -LiteralPath $file).Length -gt (2MB + 65536)) { throw 'The protected wording file is too large. Clear it and select your file again.' }
    Add-Type -AssemblyName System.Security
    $bytes = [Security.Cryptography.ProtectedData]::Unprotect([IO.File]::ReadAllBytes($file), $script:MvlGoldenWordsEntropy, 'CurrentUser')
    try { return [Text.Encoding]::UTF8.GetString($bytes) }
    finally { [Array]::Clear($bytes, 0, $bytes.Length) }
}

function Set-MvlGoldenWords {
    # Keep validated wording under the local current user's data root, separate from report bundles.
    param([string]$Json, [string]$From, [switch]$Clear)
    $file = Join-Path (Get-MvlPrivateReportRoot) 'wording.dpapi'
    if ($Clear) {
        [IO.File]::Delete($file)
        Write-MvlPhase 'The next private desktop view uses the original wording.' ok
        return [pscustomobject]@{ words = 0; localOnly = $true }
    }
    if ($From) {
        $path = [IO.Path]::GetFullPath($From)
        if ($path.StartsWith('\\') -or [IO.DriveInfo]::new([IO.Path]::GetPathRoot($path)).DriveType -eq 'Network') { throw 'Choose a wording file on a local drive.' }
        $source = [IO.File]::Open($path, 'Open', 'Read', 'Read')
        try {
            if ($source.Length -gt 2MB) { throw 'The wording file is larger than 2 MB.' }
            $reader = [IO.StreamReader]::new($source, [Text.UTF8Encoding]::new($false, $true), $false)
            try { $Json = $reader.ReadToEnd() } finally { $reader.Dispose() }
        } finally { $source.Dispose() }
    }
    if ([Text.Encoding]::UTF8.GetByteCount($Json) -gt 2MB) { throw 'The wording file is larger than 2 MB.' }
    $bytes = [Text.Encoding]::UTF8.GetBytes($Json)
    $temp = $file + '.' + [guid]::NewGuid().ToString('N')
    try {
        $count = [int](Invoke-MvlNodeScript -Script 'golden-local-words.mjs' -Arguments @('validate') -StandardInput ([Convert]::ToBase64String($bytes)))
        Add-Type -AssemblyName System.Security
        $protected = [Security.Cryptography.ProtectedData]::Protect($bytes, $script:MvlGoldenWordsEntropy, 'CurrentUser')
        [IO.File]::WriteAllBytes($temp, $protected)
        if (Test-Path -LiteralPath $file) { [IO.File]::Replace($temp, $file, [NullString]::Value) }
        else { [IO.File]::Move($temp, $file) }
    } finally {
        [Array]::Clear($bytes, 0, $bytes.Length)
        [IO.File]::Delete($temp)
    }
    Write-MvlPhase "Stored $count wording entries for the private desktop report viewer on this PC." ok
    return [pscustomobject]@{ words = $count; localOnly = $true }
}
