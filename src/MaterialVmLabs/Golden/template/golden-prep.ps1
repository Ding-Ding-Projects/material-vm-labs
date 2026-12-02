# Runs inside the Windows Server image while a golden image is being built on the build runner.
# It installs everything Configuration Manager (or, for the exchange kind, Exchange Server) needs that does not
# depend on the domain, then generalizes the image with Sysprep and shuts down. It never joins or creates a domain and never installs a site:
# both are tied to the domain name the person types later.
#
# What ends up in the image:
#   - the Windows features Configuration Manager, WSUS and a domain controller need
#   - the Visual C++ runtimes and the ODBC driver
#   - the Windows ADK and its WinPE add-on
#   - SQL Server 2022 Developer as a prepared image (setup /ACTION=PrepareImage; completed later)
#   - the extracted Configuration Manager media and its verified prerequisite files, in the same
#     folders the one-click role uses, so the role finds them and skips the downloads
# The exchange kind has Exchange's Windows features, runtimes and media instead, and every Windows update.
#
# The script survives restarts: it re-runs at each sign-in from a Run key and keeps a stage file.
# Progress goes to COM1 for the encrypted build report. The last lines are GOLDEN-READY (about to
# generalize) or GOLDEN-FAILED with the reason; the runner accepts the image only for the first.
$ErrorActionPreference = 'Stop'
$root = 'C:\MaterialVmLabs'
$work = Join-Path $root 'golden-build'
$stageFile = Join-Path $work 'stage.txt'
# Which image this is comes from the build disc, and is kept because drive letters can change.
$kindFile = Join-Path $work 'kind.txt'
New-Item -ItemType Directory -Path $work -Force | Out-Null
if (-not (Test-Path -LiteralPath $kindFile)) {
    $found = @((Get-PSDrive -PSProvider FileSystem).Root | ForEach-Object { Join-Path $_ 'mvl\kind.txt' } | Where-Object { Test-Path -LiteralPath $_ }) | Select-Object -First 1
    Set-Content -LiteralPath $kindFile -Value $(if ($found) { (Get-Content -LiteralPath $found -Raw).Trim() } else { 'configmgr' })
}
$kind = (Get-Content -LiteralPath $kindFile -Raw).Trim()
if ($kind -notin 'configmgr', 'exchange') { $kind = 'configmgr' }
$roles = Join-Path $root "roles\$kind"
New-Item -ItemType Directory -Path $work, $roles -Force | Out-Null

function Write-Log([string]$m) {
    $line = "{0:HH:mm:ss} {1}" -f (Get-Date), $m
    Add-Content -LiteralPath (Join-Path $work 'golden-prep.log') -Value $line
    try { $p = New-Object IO.Ports.SerialPort 'COM1', 115200; $p.Open(); $p.WriteLine("GOLDEN $line"); $p.Close() } catch { }
}
function Get-Stage { if (Test-Path -LiteralPath $stageFile) { [int](Get-Content -LiteralPath $stageFile -Raw) } else { 0 } }
function Set-Stage([int]$n) { Set-Content -LiteralPath $stageFile -Value $n }
function Find-OnMedia([string]$Relative) {
    foreach ($d in (Get-PSDrive -PSProvider FileSystem).Root) { $p = Join-Path $d $Relative; if (Test-Path -LiteralPath $p) { return $p } }
    throw "Build media file not found on any drive: $Relative"
}
function Assert-Microsoft([string]$Path) {
    $sig = Get-AuthenticodeSignature -LiteralPath $Path
    if ($sig.Status -ne 'Valid' -or $sig.SignerCertificate.Subject -notmatch 'O=Microsoft Corporation') { throw "$(Split-Path $Path -Leaf) is not signed by Microsoft ($($sig.Status))." }
}
function Invoke-Checked([string]$File, [string[]]$Arguments, [int[]]$Ok = @(0, 3010), [int]$TimeoutMinutes = 60) {
    Write-Log "running $(Split-Path $File -Leaf) $($Arguments -join ' ')"
    $start = @{ FilePath = $File; PassThru = $true; NoNewWindow = $true }
    if ($Arguments.Count -gt 0) { $start.ArgumentList = $Arguments }
    $p = Start-Process @start
    $null = $p.Handle
    if (-not $p.WaitForExit($TimeoutMinutes * 60000)) { try { $p.Kill() } catch { }; throw "$(Split-Path $File -Leaf) did not finish within $TimeoutMinutes minutes." }
    if ($p.ExitCode -notin $Ok) { throw "$(Split-Path $File -Leaf) exited with $($p.ExitCode)." }
    return $p.ExitCode
}
function Restart-ForNextStage([int]$Next) {
    Set-Stage $Next
    Write-Log "restarting before stage $Next"
    # A restart that is already under way (Windows' own, after the features) is as good as this one.
    try { Restart-Computer -Force -ErrorAction Stop } catch { Write-Log "restart: $($_.Exception.Message)" }
    Start-Sleep -Seconds 600
    exit 0
}

function Install-Updates {
    # Returns how many updates were installed; 0 means nothing is left.
    $session = New-Object -ComObject Microsoft.Update.Session
    $found = $null
    for ($try = 1; -not $found; $try++) {
        try { $found = $session.CreateUpdateSearcher().Search("IsInstalled=0 and Type='Software' and IsHidden=0").Updates }
        catch { if ($try -ge 10) { throw }; Write-Log "update search: $($_.Exception.Message); trying again"; Start-Sleep -Seconds 60 }
        if ($null -ne $found -and $found.Count -eq 0) { return 0 }
    }
    $batch = New-Object -ComObject Microsoft.Update.UpdateColl
    foreach ($u in $found) { if (-not $u.EulaAccepted) { $u.AcceptEula() }; [void]$batch.Add($u); Write-Log "update: $($u.Title)" }
    $dl = $session.CreateUpdateDownloader(); $dl.Updates = $batch
    for ($try = 1; ; $try++) { $r = $dl.Download(); if ($r.ResultCode -in 2, 3) { break }; if ($try -ge 5) { throw "Windows Update download result $($r.ResultCode)" }; Start-Sleep -Seconds 60 }
    $inst = $session.CreateUpdateInstaller(); $inst.Updates = $batch
    $r = $inst.Install()
    Write-Log "Windows Update result $($r.ResultCode), restart required: $($r.RebootRequired)"
    if ($r.ResultCode -notin 2, 3) { throw "Windows Update finished with result code $($r.ResultCode)." }
    return $batch.Count
}

# The first sign-in starts this script and the Run key it writes starts it again in the same session
# (seen 2026-12-01: two copies, one restarted Windows and the other called that a failure). Only one runs.
$mutex = New-Object System.Threading.Mutex($false, 'Global\MvlGoldenPrep')
$mine = $false
try { $mine = $mutex.WaitOne(0) } catch [System.Threading.AbandonedMutexException] { $mine = $true }
if (-not $mine) { exit 0 }

try {
    $self = 'C:\MaterialVmLabs\golden-build\golden-prep.ps1'
    if ($PSCommandPath -ne $self) { Copy-Item -LiteralPath $PSCommandPath -Destination $self -Force }
    Set-ItemProperty -Path 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Run' -Name 'MvlGoldenPrep' -Value "powershell.exe -NoProfile -ExecutionPolicy Bypass -File `"$self`""
    $stage = Get-Stage
    Write-Log "stage $stage starting"

    if ($kind -eq 'exchange') {
        # Store apps updating themselves for one account only makes Sysprep refuse the image.
        $store = 'HKLM:\SOFTWARE\Policies\Microsoft\WindowsStore'
        New-Item -Path $store -Force | Out-Null
        Set-ItemProperty -Path $store -Name AutoDownload -Type DWord -Value 2
        if ($stage -le 0) {
            $r = Install-WindowsFeature Server-Media-Foundation, NET-Framework-45-Core, NET-Framework-45-ASPNET, NET-WCF-HTTP-Activation45, NET-WCF-Pipe-Activation45,
                NET-WCF-TCP-Activation45, NET-WCF-TCP-PortSharing45, RPC-over-HTTP-proxy, RSAT-Clustering, RSAT-Clustering-CmdInterface, RSAT-Clustering-Mgmt,
                RSAT-Clustering-PowerShell, WAS-Process-Model, Web-Asp-Net45, Web-Basic-Auth, Web-Client-Auth, Web-Digest-Auth, Web-Dir-Browsing, Web-Dyn-Compression,
                Web-Http-Errors, Web-Http-Logging, Web-Http-Redirect, Web-Http-Tracing, Web-ISAPI-Ext, Web-ISAPI-Filter, Web-Metabase, Web-Mgmt-Console, Web-Mgmt-Service,
                Web-Net-Ext45, Web-Request-Monitor, Web-Server, Web-Stat-Compression, Web-Static-Content, Web-Windows-Auth, Web-WMI, Windows-Identity-Foundation,
                AD-Domain-Services, DNS, RSAT-ADDS, RSAT-DNS-Server
            Write-Log "Windows features: success=$($r.Success) restart=$($r.RestartNeeded)"
            if (-not $r.Success) { throw 'Windows features did not install.' }
            Restart-ForNextStage 1
        }
        if ($stage -le 1) {
            foreach ($f in 'vc2012.exe', 'vc2013.exe') { $p = Find-OnMedia "mvl\$f"; Assert-Microsoft $p; Copy-Item -LiteralPath $p -Destination $roles -Force; Invoke-Checked $p @('/install', '/quiet', '/norestart') @(0, 1638, 3010) 30 | Out-Null }
            $p = Find-OnMedia 'mvl\rewrite.msi'; Assert-Microsoft $p; Copy-Item -LiteralPath $p -Destination $roles -Force
            Invoke-Checked 'msiexec.exe' @('/i', $p, '/qn', '/norestart') @(0, 1638, 3010) 30 | Out-Null
            $iso = Join-Path $roles 'ExchangeSE.iso'
            # Downloaded by this machine: a file over 4 GB does not fit the build disc's format safely.
            for ($try = 1; -not (Test-Path -LiteralPath $iso); $try++) {
                $ErrorActionPreference = 'Continue'
                & "$env:SystemRoot\System32\curl.exe" -fsSL --retry 8 --connect-timeout 30 --speed-limit 1024 --speed-time 120 -C - -o "$iso.part" 'https://download.microsoft.com/download/ad9b1e53-f28e-4a82-987d-6c88803795b2/ExchangeServerSE-x64.iso' 2>$null
                $code = $LASTEXITCODE
                $ErrorActionPreference = 'Stop'
                if ($code -eq 0) { Move-Item -LiteralPath "$iso.part" -Destination $iso; break }
                if ($try -ge 10) { throw "The Exchange media did not download (curl $code)." }
                Write-Log "Exchange media download stopped (curl $code); trying again"
                Start-Sleep -Seconds 30
            }
            $drive = (Mount-DiskImage -ImagePath $iso -PassThru | Get-Volume).DriveLetter
            Assert-Microsoft "${drive}:\Setup.exe"
            Assert-Microsoft "${drive}:\UCMARedist\Setup.exe"
            Invoke-Checked "${drive}:\UCMARedist\Setup.exe" @('/q') @(0, 1638, 3010) 30 | Out-Null
            Dismount-DiskImage -ImagePath $iso | Out-Null
            Write-Log 'Exchange media and runtimes are in place'
            Restart-ForNextStage 2
        }
        if ($stage -lt 20) {
            # Stages 2 to 12: one round of updates and a restart each, until nothing is left.
            if ($stage -gt 12) { throw 'Windows Update still had work after eleven restarts.' }
            if ((Install-Updates) -gt 0) { Restart-ForNextStage ($stage + 1) }
            Write-Log 'no updates left'
            Invoke-Checked "$env:SystemRoot\System32\dism.exe" @('/Online', '/Cleanup-Image', '/StartComponentCleanup') @(0, 3010) 120 | Out-Null
            Restart-ForNextStage 20
        }
        $stage = 99
        Remove-Item -Path $store -Recurse -Force -ErrorAction SilentlyContinue
    }

    if ($stage -le 0) {
        $sxs = Find-OnMedia 'sources\sxs'
        $r = Install-WindowsFeature -Source $sxs -Name NET-Framework-Features, NET-Framework-Core, RDC, BITS, BITS-IIS-Ext, Web-Server, Web-ISAPI-Ext,
            Web-Windows-Auth, Web-Metabase, Web-WMI, Web-Mgmt-Console, UpdateServices-Services, UpdateServices-DB, UpdateServices-RSAT,
            AD-Domain-Services, DNS, RSAT-ADDS, RSAT-DNS-Server
        Write-Log "Windows features: success=$($r.Success) restart=$($r.RestartNeeded)"
        if (-not $r.Success) { throw 'Windows features did not install.' }
        Restart-ForNextStage 1
    }
    if ($stage -le 1) {
        foreach ($f in 'vc_redist.x64.exe', 'vc_redist.x86.exe') { $p = Find-OnMedia "mvl\$f"; Assert-Microsoft $p; Invoke-Checked $p @('/install', '/quiet', '/norestart') @(0, 1638, 3010) 30 | Out-Null }
        $odbc = Find-OnMedia 'mvl\msodbcsql.msi'; Assert-Microsoft $odbc
        Invoke-Checked 'msiexec.exe' @('/i', $odbc, '/qn', '/norestart', 'IACCEPTMSODBCSQLLICENSETERMS=YES') @(0, 1638, 3010) 30 | Out-Null
        $adk = Find-OnMedia 'mvl\adksetup.exe'; Assert-Microsoft $adk
        Invoke-Checked $adk @('/quiet', '/norestart', '/features', 'OptionId.DeploymentTools', 'OptionId.UserStateMigrationTool', '/ceip', 'off') @(0, 3010) 90 | Out-Null
        $pe = Find-OnMedia 'mvl\adkwinpesetup.exe'; Assert-Microsoft $pe
        Invoke-Checked $pe @('/quiet', '/norestart', '/features', 'OptionId.WindowsPreinstallationEnvironment', '/ceip', 'off') @(0, 3010) 120 | Out-Null
        Write-Log 'runtimes and the ADK installed'
        Restart-ForNextStage 2
    }
    if ($stage -le 2) {
        # The SQL Server media is its own disc: the one with setup.exe and an x64\setup folder (the
        # Windows disc has neither together).
        $sql = (Get-PSDrive -PSProvider FileSystem).Root | Where-Object { (Test-Path (Join-Path $_ 'setup.exe')) -and (Test-Path (Join-Path $_ 'x64\setup')) } | Select-Object -First 1
        if (-not $sql) { throw 'The SQL Server disc was not found.' }
        $setup = Join-Path $sql 'setup.exe'; Assert-Microsoft $setup
        Invoke-Checked $setup @('/Q', '/ACTION=PrepareImage', '/FEATURES=SQLEngine', '/INSTANCEID=MSSQLSERVER', '/UPDATEENABLED=False',
            '/IACCEPTSQLSERVERLICENSETERMS', '/SUPPRESSPRIVACYSTATEMENTNOTICE') @(0, 3010) 90 | Out-Null
        Write-Log 'SQL Server prepared as an image'
        Set-Stage 3; $stage = 3
    }
    if ($stage -le 3) {
        $cm = Join-Path $roles 'cm'
        if (-not (Test-Path (Join-Path $cm 'SMSSETUP\BIN\X64\setup.exe'))) {
            $exe = Find-OnMedia 'mvl\ConfigMgr.exe'; Assert-Microsoft $exe
            Invoke-Checked $exe @('-y', "-o$cm") @(0) 30 | Out-Null
        }
        $pre = Join-Path $roles 'prereqs'
        $setupdl = Join-Path $cm 'SMSSETUP\BIN\X64\setupdl.exe'
        for ($try = 1; ; $try++) {
            $from = if (Test-Path 'C:\ConfigMgrSetup.log') { (Get-Item 'C:\ConfigMgrSetup.log').Length } else { 0 }
            if ((Invoke-Checked $setupdl @('/NOUI', $pre) @(0, 1) 240) -eq 0) { break }
            if ($try -ge 5) { throw 'The Configuration Manager prerequisite files did not download completely after five tries.' }
            # setupdl never replaces a file it finds invalid, so remove the ones it named and try again.
            $fs = [IO.File]::Open('C:\ConfigMgrSetup.log', 'Open', 'Read', 'ReadWrite'); $null = $fs.Seek($from, 'Begin'); $text = (New-Object IO.StreamReader $fs).ReadToEnd(); $fs.Close()
            foreach ($m in [regex]::Matches($text, "Downloaded file '([^']+)' is not valid")) { if ($m.Groups[1].Value -like "$pre\*") { Remove-Item -LiteralPath $m.Groups[1].Value -Force -ErrorAction SilentlyContinue } }
            Write-Log "prerequisite download attempt $try was incomplete; trying again"
        }
        Write-Log "Configuration Manager media and $(@(Get-ChildItem $pre -File).Count) prerequisite files are in place"
        Remove-Item 'C:\ConfigMgrSetup.log', 'C:\ConfigMgrSetupWizard.log' -Force -ErrorAction SilentlyContinue
        Set-Stage 4; $stage = 4
    }

    # Finish: describe the image, remove the build's own traces, then generalize.
    $about = [ordered]@{
        version = 1; kind = $kind; builtUtc = (Get-Date).ToUniversalTime().ToString('o')
        windows = (Get-CimInstance Win32_OperatingSystem).Caption; build = [Environment]::OSVersion.Version.ToString()
    }
    if ($kind -eq 'exchange') { $about.exchangeMedia = $true; $about.updated = $true }
    else { $about.sqlPrepared = $true; $about.sqlInstanceId = 'MSSQLSERVER'; $about.adk = $true; $about.configMgrMedia = $true; $about.configMgrPrerequisites = $true }
    $about | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $root 'golden.json') -Encoding UTF8
    Remove-ItemProperty -Path 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Run' -Name 'MvlGoldenPrep' -ErrorAction SilentlyContinue
    $winlogon = 'HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\Winlogon'
    Set-ItemProperty -Path $winlogon -Name AutoAdminLogon -Value '0'
    foreach ($n in 'DefaultPassword', 'AutoLogonCount') { Remove-ItemProperty -Path $winlogon -Name $n -ErrorAction SilentlyContinue }
    Remove-Item -LiteralPath $stageFile -Force -ErrorAction SilentlyContinue
    Get-ChildItem $env:TEMP, 'C:\Windows\Temp' -Force -ErrorAction SilentlyContinue | Remove-Item -Recurse -Force -ErrorAction SilentlyContinue
    # A kept answer file would outrank the one the new machine is given, and it once held the password.
    Remove-Item 'C:\Windows\Panther\unattend.xml', 'C:\Windows\Panther\Unattend', 'C:\Windows\System32\Sysprep\unattend.xml' -Recurse -Force -ErrorAction SilentlyContinue
    Write-Log 'GOLDEN-READY generalizing with Sysprep; the machine shuts down when it is done'
    $sp = Start-Process -FilePath "$env:SystemRoot\System32\Sysprep\sysprep.exe" -ArgumentList '/generalize', '/oobe', '/shutdown', '/quiet' -PassThru
    $null = $sp.Handle
    $sp.WaitForExit(45 * 60000) | Out-Null
    # Sysprep shuts the machine down itself. Still running here means it failed or stalled.
    Start-Sleep -Seconds 120
    $err = Get-Content "$env:SystemRoot\System32\Sysprep\Panther\setuperr.log" -Tail 6 -ErrorAction SilentlyContinue
    throw "Sysprep did not shut the machine down (exit $($sp.ExitCode)). $($err -join ' | ')"
} catch {
    Write-Log "GOLDEN-FAILED $($_.Exception.Message)"
    Remove-ItemProperty -Path 'HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\Run' -Name 'MvlGoldenPrep' -ErrorAction SilentlyContinue
    Stop-Computer -Force
}
