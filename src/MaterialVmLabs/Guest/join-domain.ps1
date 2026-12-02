# Runs inside a Windows 11 lab machine as its local administrator. Points DNS at the domain
# controller and joins the domain using the one-time protected credential exchange. -Verify checks the join.
param(
    [Parameter(Mandatory)][string]$DomainName,
    [Parameter(Mandatory)][string]$NetbiosName,
    [Parameter(Mandatory)][string]$DnsServer,
    [Parameter(Mandatory)][ValidateSet('vmware', 'virtualbox')][string]$Hypervisor,
    [string]$RemoteUser = '',
    [guid]$CredentialJob,
    [switch]$Verify
)
$ErrorActionPreference = 'Stop'
$log = 'C:\MaterialVmLabs\join-domain.log'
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

if ($Verify) {
    $cs = Get-CimInstance Win32_ComputerSystem
    if (-not $cs.PartOfDomain -or $cs.Domain -ne $DomainName) { Write-Log "verify: not joined (domain '$($cs.Domain)')"; exit 3 }
    $ok = $false
    for ($i = 0; $i -lt 18 -and -not $ok; $i++) {
        try { $ok = Test-ComputerSecureChannel -ErrorAction Stop } catch { $ok = $false }
        if (-not $ok) { Start-Sleep -Seconds 10 }
    }
    if (-not $ok) { Write-Log 'verify: secure channel to the domain controller failed'; exit 4 }
    Write-Log "verify: joined $DomainName with a working secure channel"
    exit 0
}

$adapters = @(Get-NetAdapter | Where-Object { $_.Status -eq 'Up' })
if (-not $adapters.Count) { throw 'The guest has no connected network adapter.' }
foreach ($a in $adapters) { Set-DnsClientServerAddress -InterfaceIndex $a.ifIndex -ServerAddresses $DnsServer }
Clear-DnsClientCache
Write-Log "DNS set to $DnsServer on $($adapters.Count) adapter(s)"
try { Write-Log (Set-LabGateway $DnsServer) } catch { Write-Log "no gateway set: $($_.Exception.Message)" }

$srv = "_ldap._tcp.dc._msdcs.$DomainName"
$found = $false
for ($i = 0; $i -lt 30 -and -not $found; $i++) {
    try { $found = [bool](Resolve-DnsName -Name $srv -Type SRV -DnsOnly -ErrorAction Stop) } catch { Start-Sleep -Seconds 5 }
}
if (-not $found) { Write-Log "cannot find $srv"; exit 2 }

. (Join-Path $PSScriptRoot 'DomainCredential.ps1')
$password = Receive-MvlDomainCredential -JobId $CredentialJob
try {
    $cred = [pscredential]::new("$NetbiosName\Administrator", $password)
    Add-Computer -DomainName $DomainName -Credential $cred -Force -ErrorAction Stop
} finally { $password.Dispose() }
Write-Log "joined $DomainName; restart pending"
if ($RemoteUser) {
    # The chosen domain user may sign in at the console and over Remote Desktop.
    Add-LocalGroupMember -Group 'Remote Desktop Users' -Member "$NetbiosName\$RemoteUser" -ErrorAction SilentlyContinue
    Write-Log "added $NetbiosName\$RemoteUser to Remote Desktop Users"
}
exit 0
