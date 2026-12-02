# Runs inside a joined Windows 11 lab machine as its local administrator. Copies the Configuration Manager
# client from the site server, installs it, and only succeeds when the client is really managed: assigned to
# the site, registered, holding policy from the management point, with Software Center on the machine.
# VirtualBox uses a signed bootstrap from the controller and machine identity. VMware retains its
# existing client-share route with a one-time encrypted password packet.
# Exit codes: 2 no client files, 3 installer failed, 4 not managed in time, 5 wrong domain or controller.
param(
    [Parameter(Mandatory)][ValidatePattern('\A[A-Za-z0-9][A-Za-z0-9.-]{1,252}[A-Za-z0-9]\z')][string]$SiteServer,
    [Parameter(Mandatory)][ValidatePattern('\A[A-Z0-9]{3}\z')][string]$SiteCode,
    [Parameter(Mandatory)][string]$DomainName,
    [Parameter(Mandatory)][ipaddress]$ControllerAddress,
    [string]$NetbiosName,
    [guid]$CredentialJob,
    [switch]$SiteBootstrap,
    [int]$WaitMinutes = 60
)
$ErrorActionPreference = 'Stop'
$log = 'C:\MaterialVmLabs\configmgr-client.log'
New-Item -ItemType Directory -Path (Split-Path $log) -Force | Out-Null
function Write-Log([string]$m) { Add-Content -LiteralPath $log -Value ("{0:HH:mm:ss} {1}" -f (Get-Date), $m) }

function Set-LabGateway([string]$Address) {
    # A host-only lab has no gateway, so Windows reports no network traffic and BITS refuses to start; the
    # Configuration Manager client and every Software Center download then wait forever (seen 2026-12-01).
    # The domain controller becomes the gateway of last resort; a real gateway always wins by its metric.
    if (Get-NetRoute -DestinationPrefix '0.0.0.0/0' -ErrorAction SilentlyContinue) { return 'a gateway is already set' }
    $adapter = Get-NetAdapter | Where-Object { $_.Status -eq 'Up' } | Select-Object -First 1
    New-NetRoute -InterfaceIndex $adapter.ifIndex -DestinationPrefix '0.0.0.0/0' -NextHop $Address -RouteMetric 9000 -ErrorAction Stop | Out-Null
    return "gateway of last resort set to $Address"
}

function Get-ClientState {
    $s = [ordered]@{ service = $false; site = ''; managementPoint = ''; registered = $false; policy = $false; softwareCenter = $false }
    $svc = Get-Service CcmExec -ErrorAction SilentlyContinue
    $s.service = [bool]($svc -and $svc.Status -eq 'Running')
    if ($s.service) {
        try { $s.site = [string]([wmiclass]'root\ccm:SMS_Client').GetAssignedSite().sSiteCode } catch { $s.site = '' }
        try { $s.managementPoint = [string](Get-CimInstance -Namespace root\ccm -ClassName SMS_Authority -ErrorAction Stop | Select-Object -First 1).CurrentManagementPoint } catch { $s.managementPoint = '' }
        $idLog = "$env:WINDIR\CCM\Logs\ClientIDManagerStartup.log"
        $s.registered = [bool]((Test-Path $idLog) -and (Select-String -LiteralPath $idLog -Pattern 'Client is registered|Client registration is complete' -Quiet))
        try { $s.policy = @(Get-CimInstance -Namespace root\ccm\policy\machine\actualconfig -ClassName CCM_ClientAgentConfig -ErrorAction Stop).Count -gt 0 } catch { $s.policy = $false }
    }
    $s.softwareCenter = Test-Path "$env:WINDIR\CCM\ClientUX\SCClient.exe"
    [pscustomobject]$s
}
function Test-Managed($s) { $s.service -and $s.site -eq $SiteCode -and $s.managementPoint -in @($SiteServer, ($SiteServer -split '\.', 2)[0]) -and $s.registered -and $s.policy -and $s.softwareCenter }

function Test-ClientInstaller([string]$Path) {
    if (-not (Test-Path -LiteralPath $Path -PathType Leaf)) { return $false }
    $signature = Get-AuthenticodeSignature -LiteralPath $Path
    return ($signature.Status -eq 'Valid' -and $signature.SignerCertificate -and
        $signature.SignerCertificate.Subject -match '(^|,\s*)O=Microsoft Corporation(,|$)')
}

trap { Write-Log "error: $($_.Exception.Message)"; exit 1 }

$computer = Get-CimInstance Win32_ComputerSystem
$addresses = @([Net.Dns]::GetHostAddresses($SiteServer) | Where-Object { $_.AddressFamily -eq 'InterNetwork' })
if (-not $computer.PartOfDomain -or $computer.Domain -ine $DomainName -or
        -not $SiteServer.EndsWith(".$DomainName", [StringComparison]::OrdinalIgnoreCase) -or
        $addresses.Count -ne 1 -or $addresses[0] -ne $ControllerAddress -or
        -not (Test-ComputerSecureChannel -Server $SiteServer -ErrorAction SilentlyContinue)) {
    Write-Log "The member does not have a working secure channel to the recorded controller $SiteServer ($ControllerAddress)."
    exit 5
}
Write-Log (Set-LabGateway $ControllerAddress.IPAddressToString)

if (-not (Test-Managed (Get-ClientState))) {
    $setupArgs = "/mp:$SiteServer SMSSITECODE=$SiteCode SMSMP=$SiteServer"
    if ($SiteBootstrap) {
        $source = $PSScriptRoot
    } else {
        $source = 'C:\MaterialVmLabs\ccm'
        . (Join-Path $PSScriptRoot 'DomainCredential.ps1')
        $password = Receive-MvlDomainCredential -JobId $CredentialJob
        $cred = [pscredential]::new("$NetbiosName\Administrator", $password)
        $share = "\\$SiteServer\SMS_$SiteCode"
        $ok = $false
        try {
            for ($i = 1; $i -le 60 -and -not $ok; $i++) {
                # The site server may still be starting; its share appears a few minutes after Windows does.
                try {
                    New-PSDrive -Name S -PSProvider FileSystem -Root $share -Credential $cred -ErrorAction Stop | Out-Null
                    if (-not (Test-Path 'S:\Client\ccmsetup.exe')) { throw 'ccmsetup.exe is not in the Client folder.' }
                    Copy-Item 'S:\Client' $source -Recurse -Force -ErrorAction Stop
                    if (Test-Path "$source\Client\ccmsetup.exe") { $source = "$source\Client" }
                    $ok = $true
                } catch {
                    if ($i -in 1, 20, 40) { Write-Log "waiting for $share`: $($_.Exception.Message)" }
                    Start-Sleep -Seconds 10
                } finally { Remove-PSDrive -Name S -ErrorAction SilentlyContinue }
            }
        } finally { $password.Dispose() }
        if (-not $ok) { Write-Log "no client files from $share"; exit 2 }
        # VMware takes all installation files from its existing copied folder.
        $setupArgs = "/source:`"$source`" $setupArgs"
    }
    $installer = Join-Path $source 'ccmsetup.exe'
    if (-not (Test-ClientInstaller $installer)) {
        Write-Log 'The Configuration Manager client installer is missing a valid Microsoft signature.'
        exit 3
    }
    Write-Log "installing the client for $SiteServer"
    $p = Start-Process $installer -ArgumentList $setupArgs -PassThru -Wait
    if ($p.ExitCode -notin 0, 7) { Write-Log "ccmsetup exited with $($p.ExitCode)"; exit 3 }
    # The first process hands over to a service; wait for that one to finish too.
    $setupLog = "$env:WINDIR\ccmsetup\Logs\ccmsetup.log"
    $done = $false
    for ($i = 0; $i -lt 360 -and -not $done; $i++) {
        Start-Sleep -Seconds 10
        $done = -not (Get-Process ccmsetup -ErrorAction SilentlyContinue)
    }
    # The first process always logs its own success; only a finished service run counts.
    if (-not $done) { Write-Log "the client installer was still running after an hour (see $setupLog)"; exit 3 }
    $last = if (Test-Path $setupLog) { Select-String -LiteralPath $setupLog -Pattern 'exiting with return code (\d+)' | Select-Object -Last 1 } else { $null }
    $rc = if ($last) { [int]$last.Matches[0].Groups[1].Value } else { -1 }
    if ($rc -notin 0, 7) { Write-Log "the client installer ended with code $rc (see $setupLog)"; exit 3 }
    Write-Log 'the client installer finished'
}

$deadline = (Get-Date).AddMinutes($WaitMinutes)
$before = ''
do {
    $s = Get-ClientState
    $now = $s | ConvertTo-Json -Compress
    if ($now -ne $before) { Write-Log $now; $before = $now }
    if (Test-Managed $s) { Write-Log 'managed'; exit 0 }
    if ($s.service) {
        # Ask for machine policy instead of waiting for the hourly cycle.
        foreach ($id in '{00000000-0000-0000-0000-000000000021}', '{00000000-0000-0000-0000-000000000022}') { try { [void]([wmiclass]'root\ccm:SMS_Client').TriggerSchedule($id) } catch { } }
    }
    Start-Sleep -Seconds 30
} while ((Get-Date) -lt $deadline)
Write-Log 'not managed in time'
exit 4
