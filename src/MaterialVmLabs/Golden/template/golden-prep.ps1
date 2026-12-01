# Runs inside the Windows Server image while a golden image is being built on the build runner.
# It installs everything Configuration Manager needs that does not depend on the domain, then generalizes
# the image with Sysprep and shuts down. It never joins or creates a domain and never installs a site:
# both are tied to the domain name the person types later.
#
# What ends up in the image:
#   - the Windows features Configuration Manager, WSUS and a domain controller need
#   - the Visual C++ runtimes and the ODBC driver
#   - the Windows ADK and its WinPE add-on
#   - SQL Server 2022 Developer as a prepared image (setup /ACTION=PrepareImage; completed later)
#   - the extracted Configuration Manager media and its verified prerequisite files, in the same
#     folders the one-click role uses, so the role finds them and skips the downloads
#
# The script survives restarts: it re-runs at each sign-in from a Run key and keeps a stage file.
# Progress goes to COM1, which the build runner prints. The last lines are GOLDEN-READY (about to
# generalize) or GOLDEN-FAILED with the reason; the runner accepts the image only for the first.
$ErrorActionPreference = 'Stop'
$root = 'C:\MaterialVmLabs'
$work = Join-Path $root 'golden-build'
$roles = Join-Path $root 'roles\configmgr'
$stageFile = Join-Path $work 'stage.txt'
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
    [ordered]@{
        version = 1; kind = 'configmgr'; builtUtc = (Get-Date).ToUniversalTime().ToString('o')
        windows = (Get-CimInstance Win32_OperatingSystem).Caption; build = [Environment]::OSVersion.Version.ToString()
        sqlPrepared = $true; sqlInstanceId = 'MSSQLSERVER'; adk = $true; configMgrMedia = $true; configMgrPrerequisites = $true
    } | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $root 'golden.json') -Encoding UTF8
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
