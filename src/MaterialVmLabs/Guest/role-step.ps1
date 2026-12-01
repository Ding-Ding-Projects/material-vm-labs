# Runs on the domain controller as the domain Administrator, one step at a time, for a one-click role:
# Exchange Server SE (Mailbox) or Configuration Manager (primary site). Downloads come only from the
# verified Microsoft addresses below, over the temporary NAT adapter the host adds for the install.
# Exit codes: 0 step done, 3010 restart then run the same step again, anything else failed.
# Every step is safe to run again. The log is C:\MaterialVmLabs\roles\<role>.log.
param(
    [Parameter(Mandatory)][ValidateSet('exchange', 'configmgr', 'catalog')][string]$Role,
    [Parameter(Mandatory)][ValidateSet('network', 'update', 'prereqs', 'prepare', 'install', 'finish', 'catalog', 'cleanup')][string]$Step,
    [Parameter(Mandatory)][string]$OrganizationName,
    [ValidatePattern('\A[A-Z0-9]{3}\z')][string]$SiteCode = 'LAB'
)
$ErrorActionPreference = 'Stop'
# No step uses the AD: drive, and making it failed right after a schema change (seen 2026-12-01). Set here
# so every cmdlet that loads the ActiveDirectory module by itself (Get-ADUser, New-ADObject) is covered.
$env:ADPS_LoadDefaultDrive = 0
$root = 'C:\MaterialVmLabs\roles'
$media = Join-Path $root $Role
New-Item -ItemType Directory -Path $media -Force | Out-Null
$log = Join-Path $root "$Role.log"
# Write-Host, never Write-Output: a log line on the output pipeline became part of a function's return
# value, so Get-Download returned the log line and the path together (seen 2026-11-30).
function Write-Log([string]$m) { Add-Content -LiteralPath $log -Value ("{0:yyyy-MM-dd HH:mm:ss} [{1}] {2}" -f (Get-Date), $Step, $m); Write-Host $m }
. (Join-Path $PSScriptRoot 'network.ps1')
. (Join-Path $PSScriptRoot 'configmgr-site.ps1')

$Downloads = @{
    'vc2012.exe'        = 'https://download.microsoft.com/download/1/6/B/16B06F60-3B20-4FF2-B699-5E9B7962F9AE/VSU_4/vcredist_x64.exe'
    'vc2013.exe'        = 'https://aka.ms/highdpimfc2013x64enu'
    'rewrite.msi'       = 'https://download.microsoft.com/download/1/2/8/128E2E22-C1B9-44A4-BE2A-5859ED1D4592/rewrite_amd64_en-US.msi'
    'ExchangeSE.iso'    = 'https://download.microsoft.com/download/ad9b1e53-f28e-4a82-987d-6c88803795b2/ExchangeServerSE-x64.iso'
    'ConfigMgr.exe'     = 'https://go.microsoft.com/fwlink/?linkid=2350307&clcid=0x409&culture=en-us&country=us'
    # The ISO itself, not the download bootstrapper: the bootstrapper sat idle when run unattended (seen 2026-11-30).
    'SQLServer2022-x64-ENU-Dev.iso' = 'https://download.microsoft.com/download/3/8/d/38de7036-2433-4207-8eae-06e247e17b25/SQLServer2022-x64-ENU-Dev.iso'
    'adksetup.exe'      = 'https://go.microsoft.com/fwlink/?linkid=2289980'
    'adkwinpesetup.exe' = 'https://go.microsoft.com/fwlink/?linkid=2289981'
    'msodbcsql.msi'     = 'https://go.microsoft.com/fwlink/?linkid=2358430&clcid=0x409'
    'vc_redist.x64.exe' = 'https://aka.ms/vs/17/release/vc_redist.x64.exe'
    'vc_redist.x86.exe' = 'https://aka.ms/vs/17/release/vc_redist.x86.exe'
}
# A machine made from a golden image already has the runtimes, the ADK, a prepared SQL Server and the extracted media.
# It helps only the role it was built for; images from before kinds existed are Configuration Manager's.
$goldenKind = ''
if (Test-Path -LiteralPath 'C:\MaterialVmLabs\golden.json') {
    try { $goldenKind = [string](Get-Content -LiteralPath 'C:\MaterialVmLabs\golden.json' -Raw | ConvertFrom-Json).kind } catch { }
    if (-not $goldenKind) { $goldenKind = 'configmgr' }
}
$golden = $goldenKind -eq $Role
function Get-ExchangeSetupState([string]$Key = 'HKLM:\SOFTWARE\Microsoft\ExchangeServer\v15') {
    # What Exchange Setup itself recorded. ConfiguredVersion appears when a role is finished; Watermark is the
    # task an unfinished role stopped at. A service existing proves nothing: it is created half way through
    # (seen 2026-12-01: a failed install left one behind).
    $mark = ''; $seen = $false; $done = $true
    foreach ($role in 'AdminTools', 'HubTransportRole', 'ClientAccessRole', 'MailboxRole', 'CafeRole', 'FrontendTransportRole') {
        $v = Get-ItemProperty -LiteralPath (Join-Path $Key $role) -ErrorAction SilentlyContinue
        if (-not $v) { $done = $false; continue }
        if ($v.PSObject.Properties['UnpackedVersion']) { $seen = $true }
        if ($v.PSObject.Properties['Watermark']) { $seen = $true; $done = $false; $mark = [string]$v.Watermark }
        if (-not $v.PSObject.Properties['ConfiguredVersion']) { $done = $false }
    }
    [pscustomobject]@{ State = $(if (-not $seen) { 'none' } elseif ($done) { 'installed' } else { 'partial' }); Watermark = $mark }
}
function Clear-ExchangeSetupMark([string]$Key = 'HKLM:\SOFTWARE\Microsoft\ExchangeServer\v15') {
    # Setup refuses to run at all while a role carries the mark of a failed try (its InstallWatermark check).
    # Without the mark it does that role again from its beginning; finished roles stay finished.
    foreach ($role in Get-ChildItem -LiteralPath $Key -ErrorAction SilentlyContinue) {
        $v = Get-ItemProperty -LiteralPath $role.PSPath
        if (-not $v.PSObject.Properties['Watermark']) { continue }
        Write-Log "clearing the failed-try mark of $($role.PSChildName) ('$($v.Watermark)')"
        foreach ($n in 'Watermark', 'Action') { Remove-ItemProperty -LiteralPath $role.PSPath -Name $n -ErrorAction SilentlyContinue }
    }
}
function Invoke-ExchangeSetup([scriptblock]$Run) {
    # One of Setup's own tasks can fail by accident: on 2026-12-01 its logger could not take the several-line
    # answer of one web server command. Run it again while it gets further; three stops at the same place is a
    # real failure.
    $last = $null; $same = 0
    while ($true) {
        Clear-ExchangeSetupMark
        $failure = ''
        try { & $Run } catch { $failure = $_.Exception.Message }
        $s = Get-ExchangeSetupState
        if (-not $failure -and $s.State -eq 'installed') { return }
        if (-not $failure) { $failure = "Setup ended without an error, but Exchange is $($s.State)." }
        if ($s.Watermark -eq $last) { $same++ } else { $same = 1; $last = $s.Watermark }
        if ($same -ge 3) { throw "$failure It stopped three times at '$($s.Watermark)'; see C:\ExchangeSetupLogs\ExchangeSetup.log." }
        Write-Log "Exchange Setup stopped at '$($s.Watermark)' ($failure); continuing from there"
        Start-Sleep -Seconds 30
    }
}
function Get-MailDomain([string]$Domain) {
    # Pure. Exchange's delivery service refuses every recipient in a top-level domain RFC 2606 reserves, whatever
    # the receive connectors say (seen 2026-12-01: "501 5.1.4 Recipient address reserved by RFC 2606"), and lab
    # domains end in .test. Mail then uses the same name under .internal, which is kept for private networks.
    if ($Domain -match '^(.+)\.(test|example|invalid|localhost)$') { return "$($Matches[1]).internal" }
    return $Domain
}
function Send-ProofMail([string]$Address) {
    # The role is ready when a message really arrives, not when the services run.
    $subject = "Mail check $([guid]::NewGuid().ToString('N'))"
    for ($try = 1; ; $try++) {
        try { Send-MailMessage -SmtpServer localhost -From $Address -To $Address -Subject $subject -Body 'Sent by the install to prove mail works.' -ErrorAction Stop; break }
        catch { if ($try -ge 20) { throw "Exchange did not accept a test message: $($_.Exception.Message)" }; Start-Sleep -Seconds 15 }
    }
    for ($i = 1; $i -le 40; $i++) {
        $events = @(Get-MessageTrackingLog -MessageSubject $subject -ResultSize 50)
        if ($events | Where-Object { $_.EventId -eq 'DELIVER' }) { Write-Log "a test message to $Address was delivered"; return }
        $bad = $events | Where-Object { $_.EventId -eq 'FAIL' } | Select-Object -First 1
        if ($bad) { throw "A test message to $Address was refused: $($bad.RecipientStatus)" }
        Start-Sleep -Seconds 15
    }
    throw "A test message to $Address was not delivered within 10 minutes."
}
function Wait-ManagementPoint([int]$Minutes = 60) {
    # The site installs its management point by itself after Setup has ended, and clients need it. The role is
    # ready when it answers (seen 2026-12-01: the role ended first, and the install only went on at the next start).
    $until = (Get-Date).AddMinutes($Minutes)
    $said = $false
    while ($true) {
        try {
            if ((Invoke-WebRequest -UseBasicParsing 'http://localhost/sms_mp/.sms_aut?mplist' -TimeoutSec 60 -ErrorAction Stop).StatusCode -eq 200) { Write-Log 'the management point answers'; return }
            $why = 'an unexpected answer'
        } catch { $why = $_.Exception.Message }
        if (-not $said) { Write-Log 'waiting for the management point to be installed'; $said = $true }
        if ((Get-Date) -ge $until) { throw "The management point did not answer within $Minutes minutes ($why). See MPSetup.log and mpMSI.log in C:\Program Files\Microsoft Configuration Manager\Logs." }
        Start-Sleep -Seconds 20
    }
}
function Get-Download([string]$Name) {
    # curl reports progress on stderr; under Stop, Windows PowerShell 5.1 would turn that into a terminating error.
    $ErrorActionPreference = 'Continue'
    $target = Join-Path $media $Name
    if (Test-Path -LiteralPath $target) { return $target }
    Write-Log "downloading $Name"
    Save-Url $Downloads[$Name] "$target.part"   # survives the Wi-Fi going away; see network.ps1
    Move-Item -LiteralPath "$target.part" -Destination $target -Force
    if ($Name -match '\.(exe|msi)\z') {
        $sig = Get-AuthenticodeSignature -LiteralPath $target
        if ($sig.Status -ne 'Valid' -or $sig.SignerCertificate.Subject -notmatch 'O=Microsoft Corporation') {
            Remove-Item -LiteralPath $target -Force
            throw "$Name is not signed by Microsoft; it was deleted."
        }
    }
    return $target
}
function Invoke-Checked([string]$File, [string[]]$Arguments, [int[]]$Ok = @(0, 3010), [int]$TimeoutMinutes = 180) {
    # Every installer gets a deadline: one that waits for a window in this non-interactive session would
    # otherwise hang the whole role forever (seen 2026-11-30 with the SQL Server download bootstrapper).
    # Start-Process joins the list with bare spaces, so a value such as NT AUTHORITY\SYSTEM split into two
    # arguments and SQL Server setup saw an empty account name (seen 2026-12-01). Quote any spaced value.
    $Arguments = @($Arguments | ForEach-Object {
            if ($_ -notmatch ' ' -or $_ -match '"') { $_ }
            elseif ($_ -match '^(/[^=]+=)(.*)$') { $Matches[1] + '"' + $Matches[2] + '"' }
            else { '"' + $_ + '"' }
        })
    Write-Log "running $(Split-Path $File -Leaf) $($Arguments -join ' ')"
    # Start-Process refuses an empty -ArgumentList, so a tool with no arguments (extadsch.exe) gets none
    # (seen 2026-12-01).
    $start = @{ FilePath = $File; PassThru = $true; NoNewWindow = $true }
    if ($Arguments.Count -gt 0) { $start.ArgumentList = $Arguments }
    $p = Start-Process @start
    # Without -Wait, Windows PowerShell 5.1 only keeps ExitCode if the process handle is opened now
    # (seen 2026-11-30: every installer reported an empty exit code and was treated as failed).
    $null = $p.Handle
    if (-not $p.WaitForExit($TimeoutMinutes * 60000)) {
        try { $p.Kill() } catch { }
        throw "$(Split-Path $File -Leaf) did not finish within $TimeoutMinutes minutes and was stopped."
    }
    if ($p.ExitCode -notin $Ok) { throw "$(Split-Path $File -Leaf) exited with $($p.ExitCode)." }
    return $p.ExitCode
}
function Get-InvalidPrerequisiteFiles([string]$LogPath, [long]$FromByte) {
    # The files setupdl reported as "not valid" since $FromByte in its log, limited to the prerequisite folder.
    if (-not (Test-Path -LiteralPath $LogPath)) { return }
    $fs = [IO.File]::Open($LogPath, 'Open', 'Read', 'ReadWrite')
    try { $null = $fs.Seek([Math]::Min($FromByte, $fs.Length), 'Begin'); $text = (New-Object IO.StreamReader $fs).ReadToEnd() } finally { $fs.Close() }
    foreach ($m in [regex]::Matches($text, "Downloaded file '([^']+)' is not valid")) {
        $p = $m.Groups[1].Value
        if ($p -like 'C:\MaterialVmLabs\roles\configmgr\prereqs\*' -and $p -notmatch '\.\.') { $p }
    }
}

try {
    switch ($Step) {
        'network' {
            # The temporary NAT adapter must not register in the domain's DNS or change the domain controller's own resolver.
            $lab = (Get-Content -LiteralPath 'C:\ProgramData\MaterialVmLabs\Server\server.json' -Raw | ConvertFrom-Json).macAddress
            foreach ($a in Get-NetAdapter -Physical | Where-Object { ($_.MacAddress -replace '[:-]', '') -ne $lab }) {
                Set-DnsClient -InterfaceIndex $a.ifIndex -RegisterThisConnectionsAddress $false
                Set-DnsClientServerAddress -InterfaceIndex $a.ifIndex -ServerAddresses '127.0.0.1'
                Write-Log "temporary adapter $($a.Name) kept out of DNS registration"
            }
            # Recursion from the root servers fails through the hypervisor's NAT (seen 2026-11-30: "DNS server
            # failure" while the NAT gateway resolved fine), so the DNS server forwards to that gateway for the
            # install. The 'cleanup' step removes the forwarder again.
            $gw = $null
            for ($i = 0; $i -lt 24 -and -not $gw; $i++) {
                $gw = (Get-NetIPConfiguration | Where-Object { $_.IPv4DefaultGateway } | Select-Object -First 1).IPv4DefaultGateway.NextHop
                if (-not $gw) { Start-Sleep -Seconds 5 }
            }
            if (-not $gw) { throw 'The temporary adapter got no default gateway.' }
            if (-not (@((Get-DnsServerForwarder).IPAddress) | Where-Object { "$_" -eq $gw })) { Add-DnsServerForwarder -IPAddress $gw -PassThru | Out-Null }
            Set-Content -LiteralPath (Join-Path $root 'temporary-forwarder.txt') -Value $gw -Encoding ASCII
            Clear-DnsServerCache -Force
            Write-Log "DNS forwards to $gw for the install"
            # This PC's Wi-Fi may be off right now; wait for it rather than fail.
            Wait-Internet
            Write-Log 'internet reachable for the install'
        }
        'update' {
            # Installs every available update through Windows Update; Exchange needs the November 2025 or later update on Server 2025.
            $session = New-Object -ComObject Microsoft.Update.Session
            $found = Invoke-WithInternet { $session.CreateUpdateSearcher().Search("IsInstalled=0 and Type='Software' and IsHidden=0").Updates }
            if ($found.Count -eq 0) { Write-Log 'no updates left'; exit 0 }
            $batch = New-Object -ComObject Microsoft.Update.UpdateColl
            foreach ($u in $found) { if (-not $u.EulaAccepted) { $u.AcceptEula() }; [void]$batch.Add($u); Write-Log "update: $($u.Title)" }
            $dl = $session.CreateUpdateDownloader(); $dl.Updates = $batch
            # Windows Update keeps what it already downloaded, so running Download() again after a drop resumes.
            Invoke-WithInternet { $r0 = $dl.Download(); if ($r0.ResultCode -notin 2, 3) { throw "Windows Update download result $($r0.ResultCode)" } }
            $inst = $session.CreateUpdateInstaller(); $inst.Updates = $batch; $r = $inst.Install()
            Write-Log "Windows Update result $($r.ResultCode), restart required: $($r.RebootRequired)"
            if ($r.ResultCode -notin 2, 3) { throw "Windows Update finished with result code $($r.ResultCode)." }
            exit 3010   # Run the step again after the restart until nothing is left.
        }
        'prereqs' {
            if ($Role -eq 'exchange') {
                Install-WindowsFeature Server-Media-Foundation, NET-Framework-45-Core, NET-Framework-45-ASPNET, NET-WCF-HTTP-Activation45, NET-WCF-Pipe-Activation45,
                    NET-WCF-TCP-Activation45, NET-WCF-TCP-PortSharing45, RPC-over-HTTP-proxy, RSAT-Clustering, RSAT-Clustering-CmdInterface, RSAT-Clustering-Mgmt,
                    RSAT-Clustering-PowerShell, WAS-Process-Model, Web-Asp-Net45, Web-Basic-Auth, Web-Client-Auth, Web-Digest-Auth, Web-Dir-Browsing, Web-Dyn-Compression,
                    Web-Http-Errors, Web-Http-Logging, Web-Http-Redirect, Web-Http-Tracing, Web-ISAPI-Ext, Web-ISAPI-Filter, Web-Metabase, Web-Mgmt-Console, Web-Mgmt-Service,
                    Web-Net-Ext45, Web-Request-Monitor, Web-Server, Web-Stat-Compression, Web-Static-Content, Web-Windows-Auth, Web-WMI, Windows-Identity-Foundation, RSAT-ADDS | Out-Null
                Set-Service RemoteRegistry -StartupType Automatic; Start-Service RemoteRegistry
                Invoke-Checked (Get-Download 'vc2012.exe') @('/install', '/quiet', '/norestart') @(0, 1638, 3010) 30 | Out-Null
                Invoke-Checked (Get-Download 'vc2013.exe') @('/install', '/quiet', '/norestart') @(0, 1638, 3010) 30 | Out-Null
                Invoke-Checked 'msiexec.exe' @('/i', (Get-Download 'rewrite.msi'), '/qn', '/norestart') @(0, 1638, 3010) 30 | Out-Null
                $iso = Get-Download 'ExchangeSE.iso'
                $drive = (Get-DiskImage -ImagePath $iso | Get-Volume -ErrorAction SilentlyContinue).DriveLetter
                if (-not $drive) { $drive = (Mount-DiskImage -ImagePath $iso -PassThru | Get-Volume).DriveLetter }
                Invoke-Checked "${drive}:\UCMARedist\Setup.exe" @('/q') @(0, 1638, 3010) 30 | Out-Null
            } else {
                Install-WindowsFeature NET-Framework-Features, NET-Framework-Core, RDC, BITS, BITS-IIS-Ext, Web-Server, Web-ISAPI-Ext, Web-Windows-Auth, Web-Metabase,
                    Web-WMI, Web-Mgmt-Console, UpdateServices-Services, UpdateServices-DB, UpdateServices-RSAT | Out-Null
                if ($golden) { Write-Log 'golden image: the runtimes and the ADK are already in place' }
                else {
                Invoke-Checked (Get-Download 'vc_redist.x64.exe') @('/install', '/quiet', '/norestart') @(0, 1638, 3010) 30 | Out-Null
                Invoke-Checked (Get-Download 'vc_redist.x86.exe') @('/install', '/quiet', '/norestart') @(0, 1638, 3010) 30 | Out-Null
                Invoke-Checked 'msiexec.exe' @('/i', (Get-Download 'msodbcsql.msi'), '/qn', '/norestart', 'IACCEPTMSODBCSQLLICENSETERMS=YES') @(0, 1638, 3010) 30 | Out-Null
                $adk = Join-Path $media 'adk'
                if (-not (Test-Path "$env:ProgramFiles (x86)\Windows Kits\10\Assessment and Deployment Kit\Deployment Tools")) {
                    Invoke-Checked (Get-Download 'adksetup.exe') @('/quiet', '/norestart', '/features', 'OptionId.DeploymentTools', 'OptionId.UserStateMigrationTool', '/ceip', 'off') | Out-Null
                    Invoke-Checked (Get-Download 'adkwinpesetup.exe') @('/quiet', '/norestart', '/features', 'OptionId.WindowsPreinstallationEnvironment', '/ceip', 'off') | Out-Null
                }
                $null = $adk
                }
                if ($golden -and -not (Get-Service MSSQLSERVER -ErrorAction SilentlyContinue)) {
                    # The image holds a prepared instance; completing it needs no media and takes a few minutes.
                    $boot = Get-ChildItem "$env:ProgramFiles\Microsoft SQL Server\160\Setup Bootstrap" -Directory -ErrorAction SilentlyContinue | ForEach-Object { Join-Path $_.FullName 'setup.exe' } | Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1
                    if (-not $boot) { throw 'The golden image has no prepared SQL Server setup to complete.' }
                    $d = Get-Domain
                    # The Developer edition's published product key; without it the instance would be a timed evaluation.
                    Invoke-Checked $boot @('/Q', '/ACTION=CompleteImage', '/INSTANCENAME=MSSQLSERVER', '/INSTANCEID=MSSQLSERVER', '/PID=22222-00000-00000-00000-00000',
                        "/SQLSVCACCOUNT=NT AUTHORITY\SYSTEM", "/AGTSVCACCOUNT=NT AUTHORITY\SYSTEM", '/AGTSVCSTARTUPTYPE=Automatic',
                        "/SQLSYSADMINACCOUNTS=`"$($d.NetBIOSName)\Domain Admins`"", '/SQLCOLLATION=SQL_Latin1_General_CP1_CI_AS',
                        '/TCPENABLED=1', '/IACCEPTSQLSERVERLICENSETERMS') | Out-Null
                    # CompleteImage has no memory settings, so the limits Configuration Manager checks are set here.
                    $sql = New-Object System.Data.SqlClient.SqlConnection 'Server=localhost;Integrated Security=true'
                    $sql.Open()
                    foreach ($q in "EXEC sp_configure 'show advanced options', 1; RECONFIGURE", "EXEC sp_configure 'min server memory', 4096; EXEC sp_configure 'max server memory', 8192; RECONFIGURE") { $c = $sql.CreateCommand(); $c.CommandText = $q; [void]$c.ExecuteNonQuery() }
                    $sql.Close()
                    Write-Log 'SQL Server completed from the golden image'
                }
                # SQL Server 2022 Developer, Database Engine only, with the collation and memory Configuration Manager requires.
                if (-not (Get-Service MSSQLSERVER -ErrorAction SilentlyContinue)) {
                    $sqlMedia = Join-Path $media 'sql'
                    # A SQL Server ISO already placed in the sql folder is used as it is; otherwise the Developer ISO
                    # is downloaded directly from Microsoft (no interactive bootstrapper).
                    New-Item -ItemType Directory -Path $sqlMedia -Force | Out-Null
                    $sqlIso = Get-ChildItem -LiteralPath $sqlMedia -Filter '*.iso' -ErrorAction SilentlyContinue | Select-Object -First 1
                    if (-not $sqlIso) { $sqlIso = Get-Item -LiteralPath (Get-Download 'SQLServer2022-x64-ENU-Dev.iso') }
                    $mounted = Get-DiskImage -ImagePath $sqlIso.FullName
                    if (-not $mounted.Attached) { $mounted = Mount-DiskImage -ImagePath $sqlIso.FullName -PassThru }
                    $sd = ($mounted | Get-Volume).DriveLetter
                    $sqlSig = Get-AuthenticodeSignature -LiteralPath "${sd}:\setup.exe"
                    if ($sqlSig.Status -ne 'Valid' -or $sqlSig.SignerCertificate.Subject -notmatch 'O=Microsoft Corporation') {
                        throw "The SQL Server media's setup.exe is not signed by Microsoft ($($sqlSig.Status))."
                    }
                    Write-Log "SQL Server media verified: setup.exe signed by Microsoft"
                    $d = Get-Domain
                    Invoke-Checked "${sd}:\setup.exe" @('/Q', '/ACTION=Install', '/FEATURES=SQLEngine', '/INSTANCENAME=MSSQLSERVER',
                        "/SQLSVCACCOUNT=NT AUTHORITY\SYSTEM", "/AGTSVCACCOUNT=NT AUTHORITY\SYSTEM", '/AGTSVCSTARTUPTYPE=Automatic',
                        "/SQLSYSADMINACCOUNTS=`"$($d.NetBIOSName)\Domain Admins`"", '/SQLCOLLATION=SQL_Latin1_General_CP1_CI_AS',
                        '/SQLMINMEMORY=4096', '/SQLMAXMEMORY=8192', '/TCPENABLED=1', '/UPDATEENABLED=False', '/IACCEPTSQLSERVERLICENSETERMS', '/SUPPRESSPRIVACYSTATEMENTNOTICE') | Out-Null
                }
                $ErrorActionPreference = 'Continue'
                & "$env:ProgramFiles\Update Services\Tools\WsusUtil.exe" postinstall "SQL_INSTANCE_NAME=$env:COMPUTERNAME" "CONTENT_DIR=C:\WSUS" 2>&1 | Out-Null
                if ($LASTEXITCODE -ne 0) { throw "WSUS post-install failed (exit $LASTEXITCODE)." }
                $ErrorActionPreference = 'Stop'
            }
            Write-Log 'prerequisites installed'
            exit 3010
        }
        'prepare' {
            if ($Role -eq 'exchange') {
                # The directory is prepared before the install begins; Setup will not do it again half way through one.
                if ((Get-ExchangeSetupState).State -ne 'none') { Write-Log 'Active Directory is already prepared; the install had begun'; exit 0 }
                $drive = (Get-DiskImage -ImagePath (Get-Download 'ExchangeSE.iso') | Get-Volume -ErrorAction SilentlyContinue).DriveLetter
                if (-not $drive) { $drive = (Mount-DiskImage -ImagePath (Join-Path $media 'ExchangeSE.iso') -PassThru | Get-Volume).DriveLetter }
                $setup = "${drive}:\Setup.exe"
                Invoke-Checked $setup @('/IAcceptExchangeServerLicenseTerms_DiagnosticDataOFF', '/PrepareSchema') @(0) | Out-Null
                Invoke-Checked $setup @('/IAcceptExchangeServerLicenseTerms_DiagnosticDataOFF', '/PrepareAD', "/OrganizationName:`"$OrganizationName`"") @(0) | Out-Null
                Invoke-Checked $setup @('/IAcceptExchangeServerLicenseTerms_DiagnosticDataOFF', '/PrepareAllDomains') @(0) | Out-Null
            } else {
                $cm = Join-Path $media 'cm'
                # ConfigMgr.exe is a 7-Zip self-extractor: -y -o<folder> extracts silently. Other switches open its
                # folder dialog, which nobody can answer in this session (seen 2026-12-01: it waited 49 minutes).
                if (-not (Test-Path (Join-Path $cm 'SMSSETUP\BIN\X64\setup.exe'))) { Invoke-Checked (Get-Download 'ConfigMgr.exe') @('-y', "-o$cm") @(0) 30 | Out-Null }
                Invoke-Checked (Join-Path $cm 'SMSSETUP\BIN\X64\extadsch.exe') @() @(0) | Out-Null
                $d = Get-Domain
                $sys = "CN=System,$($d.DistinguishedName)"
                if (-not (Get-ADObject -Filter "Name -eq 'System Management'" -SearchBase $sys -SearchScope OneLevel)) {
                    New-ADObject -Type container -Name 'System Management' -Path $sys
                }
                $ErrorActionPreference = 'Continue'
                & dsacls.exe "CN=System Management,$sys" /G "$($d.NetBIOSName)\$env:COMPUTERNAME`$:GA" /I:T 2>&1 | Out-Null
                if ($LASTEXITCODE -ne 0) { throw "dsacls could not grant the site server access (exit $LASTEXITCODE)." }
                $ErrorActionPreference = 'Stop'
                $pre = Join-Path $media 'prereqs'
                # A non-empty folder is not a complete one: a download that timed out part-way (0x80072EE2, seen
                # 2026-12-01) left 2,100 good files and one broken. setupdl /NOUI checks every file's hash and
                # exits 0 only for a complete set. (Its /VERIFY switch has no quiet mode: it opened a dialog and
                # waited 24 minutes.) It will not replace a file it finds invalid, so the files it names as not
                # valid in its log are removed before the next try.
                $setupdl = Join-Path $cm 'SMSSETUP\BIN\X64\setupdl.exe'
                $dlLog = 'C:\ConfigMgrSetup.log'
                # It keeps going for as long as the network is down or each attempt makes progress; it only gives
                # up after three attempts in a row that got nowhere while the internet was up.
                $stuck = 0
                for ($try = 1; ; $try++) {
                    Wait-Internet
                    $before = @(Get-ChildItem $pre -File -ErrorAction SilentlyContinue).Count
                    $logStart = if (Test-Path $dlLog) { (Get-Item $dlLog).Length } else { 0 }
                    $code = Invoke-Checked $setupdl @('/NOUI', $pre) @(0, 1) 240
                    if ($code -eq 0) { Write-Log 'prerequisite files downloaded and verified'; break }
                    $bad = @(Get-InvalidPrerequisiteFiles $dlLog $logStart)
                    foreach ($f in $bad) { Remove-Item -LiteralPath $f -Force -ErrorAction SilentlyContinue; Write-Log "removed invalid prerequisite file $f" }
                    $after = @(Get-ChildItem $pre -File -ErrorAction SilentlyContinue).Count
                    if ($after -gt $before -or $bad.Count -gt 0 -or -not (Test-Internet)) { $stuck = 0 } else { $stuck++ }
                    Write-Log "prerequisite download attempt $try stopped (exit $code, $after files); trying again"
                    if ($stuck -ge 3) { throw 'The Configuration Manager prerequisite download made no progress three times in a row while the internet was up; see C:\ConfigMgrSetup.log.' }
                }
            }
            Write-Log 'Active Directory prepared'
        }
        'install' {
            if ($Role -eq 'exchange') {
                if ((Get-ExchangeSetupState).State -eq 'installed') { Write-Log 'Exchange already installed'; exit 0 }
                $drive = (Get-DiskImage -ImagePath (Join-Path $media 'ExchangeSE.iso') | Get-Volume -ErrorAction SilentlyContinue).DriveLetter
                if (-not $drive) { $drive = (Mount-DiskImage -ImagePath (Join-Path $media 'ExchangeSE.iso') -PassThru | Get-Volume).DriveLetter }
                Invoke-ExchangeSetup { Invoke-Checked "${drive}:\Setup.exe" @('/IAcceptExchangeServerLicenseTerms_DiagnosticDataOFF', '/Mode:Install', '/Roles:Mailbox', '/MdbName:DB01') @(0) | Out-Null }
            } else {
                if (Get-Service SMS_EXECUTIVE -ErrorAction SilentlyContinue) { Write-Log 'Configuration Manager already installed'; exit 0 }
                $fqdn = "$env:COMPUTERNAME.$((Get-Domain).DNSRoot)".ToLowerInvariant()
                $ini = Join-Path $media 'ConfigMgrSetup.ini'
                @"
[Identification]
Action=InstallPrimarySite
[Options]
ProductID=Eval
SiteCode=$SiteCode
SiteName=$OrganizationName
SMSInstallDir=C:\Program Files\Microsoft Configuration Manager
SDKServer=$fqdn
PrerequisiteComp=1
PrerequisitePath=$(Join-Path $media 'prereqs')
AdminConsole=1
JoinCEIP=0
MobileDeviceLanguage=0
ManagementPoint=$fqdn
ManagementPointProtocol=HTTP
DistributionPoint=$fqdn
DistributionPointProtocol=HTTP
DistributionPointInstallIIS=1
RoleCommunicationProtocol=HTTPorHTTPS
ClientsUsePKICertificate=0
[SQLConfigOptions]
SQLServerName=$fqdn
DatabaseName=CM_$SiteCode
SQLSSBPort=4022
[CloudConnectorOptions]
CloudConnector=0
[SABranchOptions]
SAActive=1
CurrentBranch=1
"@ | Set-Content -LiteralPath $ini -Encoding ASCII
                Invoke-Checked (Join-Path $media 'cm\SMSSETUP\BIN\X64\setup.exe') @('/SCRIPT', $ini, '/NOUSERINPUT') @(0) | Out-Null
            }
            Write-Log 'role installed'
            exit 3010
        }
        'finish' {
            if ($Role -eq 'exchange') {
                # This step runs right after a restart, and Exchange takes several minutes to start on a domain
                # controller. Wait (at most 30 minutes) for its services and for the database to be mounted
                # before making mailboxes, instead of failing on the first cmdlet.
                foreach ($svc in 'MSExchangeADTopology', 'MSExchangeIS', 'MSExchangeServiceHost') {
                    for ($i = 1; (Get-Service $svc -ErrorAction SilentlyContinue).Status -ne 'Running'; $i++) {
                        if ($i -eq 1) { Write-Log "waiting for the $svc service" }
                        if ($i -ge 120) { throw "The Exchange service $svc was not running after 30 minutes." }
                        try { Start-Service $svc -ErrorAction Stop } catch { }
                        Start-Sleep -Seconds 15
                    }
                }
                Add-PSSnapin Microsoft.Exchange.Management.PowerShell.SnapIn
                for ($i = 1; ; $i++) {
                    $db = try { Get-MailboxDatabase -Identity DB01 -Status -ErrorAction Stop } catch { $null }
                    if ($db -and $db.Mounted) { break }
                    if ($i -eq 1) { Write-Log 'waiting for mailbox database DB01 to be mounted' }
                    if ($i -ge 120) { throw 'Mailbox database DB01 was not mounted after 30 minutes.' }
                    if ($db) { try { Mount-Database -Identity DB01 -ErrorAction Stop } catch { } }
                    Start-Sleep -Seconds 15
                }
                # Exchange can be up before AD Web Services answers (seen 2026-12-01: "Server instance not found on
                # the given port"); Get-Domain waits for it.
                $forest = (Get-Domain).DNSRoot
                # EdgeSync starts before the directory answers on a domain controller and then stays stopped.
                & sc.exe config MSExchangeEdgeSync start= delayed-auto | Out-Null
                for ($i = 1; $i -le 40; $i++) {
                    $down = @(Test-ServiceHealth | ForEach-Object { $_.ServicesNotRunning } | Where-Object { $_ } | Select-Object -Unique)
                    if ($down.Count -eq 0) { break }
                    foreach ($svc in $down) { try { Start-Service $svc -ErrorAction Stop } catch { } }
                    Start-Sleep -Seconds 15
                }
                if ($down.Count -gt 0) { throw "These Exchange services did not stay running: $($down -join ', ')." }
                $mailDomain = Get-MailDomain $forest
                if ($mailDomain -ne $forest) {
                    if (-not (Get-AcceptedDomain | Where-Object { "$($_.DomainName)" -eq $mailDomain })) { New-AcceptedDomain -Name 'Lab mail' -DomainName $mailDomain -DomainType Authoritative | Out-Null }
                    # The old addresses keep working as second addresses.
                    Set-EmailAddressPolicy 'Default Policy' -EnabledEmailAddressTemplates "SMTP:%m@$mailDomain", "smtp:%m@$forest"
                    Write-Log "mail addresses use $mailDomain, because Exchange refuses .$($forest.Split('.')[-1])"
                }
                $skip =@('Administrator', 'Guest', 'krbtgt', 'DefaultAccount')
                foreach ($u in Get-ADUser -Filter 'Enabled -eq $true' | Where-Object { $_.SamAccountName -notin $skip -and $_.SamAccountName -notlike 'HealthMailbox*' -and $_.SamAccountName -notlike 'SM_*' }) {
                    if (-not (Get-Recipient -Identity $u.SamAccountName -ErrorAction SilentlyContinue)) {
                        Enable-Mailbox -Identity $u.SamAccountName -Database DB01 | Out-Null; Write-Log "mailbox for $($u.SamAccountName)"
                    }
                }
                if (-not (Get-Recipient -Identity Administrator -ErrorAction SilentlyContinue)) { Enable-Mailbox -Identity Administrator -Database DB01 | Out-Null }
                Update-EmailAddressPolicy 'Default Policy'
                Send-ProofMail "$((Get-Mailbox -Identity Administrator).PrimarySmtpAddress)"
            } else {
                Enter-CMSite $SiteCode
                $d = Get-Domain
                # Every call below is safe to run again: a retry of this step must not fail because the first
                # try already added the container or the boundary.
                Invoke-OnceOk { Set-CMDiscoveryMethod -ActiveDirectorySystemDiscovery -SiteCode $SiteCode -Enabled $true -AddActiveDirectoryContainer "LDAP://$($d.DistinguishedName)" | Out-Null }
                $lab = (Get-Content -LiteralPath 'C:\ProgramData\MaterialVmLabs\Server\server.json' -Raw | ConvertFrom-Json)
                $net = ([Net.IPAddress]::Parse($lab.address)).GetAddressBytes()
                $boundary = "{0}.{1}.{2}.0/{3}" -f $net[0], $net[1], $net[2], $lab.prefixLength
                if (-not (Get-CMBoundary -BoundaryName 'Lab network')) { New-CMBoundary -Name 'Lab network' -Type IPSubnet -Value $boundary | Out-Null }
                if (-not (Get-CMBoundaryGroup -Name 'Lab')) { New-CMBoundaryGroup -Name 'Lab' -DefaultSiteCode $SiteCode | Out-Null }
                Invoke-OnceOk { Add-CMBoundaryToGroup -BoundaryName 'Lab network' -BoundaryGroupName 'Lab' }
                Invoke-OnceOk { Set-CMBoundaryGroup -Name 'Lab' -AddSiteSystemServerName "$env:COMPUTERNAME.$($d.DNSRoot)" }
                Wait-ManagementPoint
            }
            Write-Log 'role ready'
        }
        'catalog' {
            # Publishes every installable public Ding Ding Projects app to Software Center; see software-catalog.ps1.
            & (Join-Path $root 'software-catalog.ps1') -SiteCode $SiteCode -LogPath $log
            if ($LASTEXITCODE -ne 0) { throw 'The Software Center catalog was not published; the reason is in this log.' }
        }
        'cleanup' {
            # Leaves the domain's DNS as it was before the install.
            $file = Join-Path $root 'temporary-forwarder.txt'
            if (Test-Path -LiteralPath $file) {
                $gw = (Get-Content -LiteralPath $file -Raw).Trim()
                if (@((Get-DnsServerForwarder).IPAddress) | Where-Object { "$_" -eq $gw }) { Remove-DnsServerForwarder -IPAddress $gw -Force }
                Remove-Item -LiteralPath $file -Force
                Write-Log "temporary DNS forwarder $gw removed"
            }
        }
    }
    exit 0
} catch {
    # Right after a restart Windows can still be unloading the previous sign-in profile, and every CIM call
    # then fails with "marked for deletion" (seen 2026-12-01). Exit 75 asks the host to run the step again.
    if ($_.Exception.Message -match 'marked for deletion') {
        Write-Log "the sign-in profile was still unloading; asking to run this step again: $($_.Exception.Message)"
        exit 75
    }
    Write-Log "FAILED: $($_.Exception.Message)"
    exit 1
}
