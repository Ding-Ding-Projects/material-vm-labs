param(
    [Parameter(Mandatory)][ValidateSet('controller', 'member')][string]$Side,
    [Parameter(Mandatory)][ValidatePattern('\A[A-Za-z0-9-]{1,15}\z')][string]$Computer,
    [Parameter(Mandatory)][ValidatePattern('\A[A-Za-z0-9.-]{3,253}\z')][string]$DomainName,
    [Parameter(Mandatory)][ValidatePattern('\A[A-Za-z0-9.-]{3,253}\z')][string]$Controller,
    [Parameter(Mandatory)][ipaddress]$Address,
    [ValidatePattern('\A[A-Z0-9]{3}\z')][string]$SiteCode,
    [switch]$Mailflow
)
$ErrorActionPreference = 'Stop'
$checks = [ordered]@{}
function Read-Check([string]$Id, [scriptblock]$Probe) {
    try { $checks[$Id] = if (& $Probe) { 'passed' } else { 'failed' } }
    catch { $checks[$Id] = 'unavailable' }
}

function Test-ExchangeHttps {
    # Use the recorded address and expected certificate name independently. Do not follow redirects.
    $socket = [Net.Sockets.TcpClient]::new()
    try {
        $connect = $socket.ConnectAsync($Address, 443)
        if (!$connect.Wait(5000)) { return $false }
        $tls = [Net.Security.SslStream]::new($socket.GetStream(), $false)
        try {
            $handshake = $tls.AuthenticateAsClientAsync($Controller)
            if (!$handshake.Wait(5000)) { return $false }
            $tls.ReadTimeout = 5000
            $tls.WriteTimeout = 5000
            $header = [Text.Encoding]::ASCII.GetBytes("HEAD /owa/ HTTP/1.1`r`nHost: $Controller`r`nConnection: close`r`n`r`n")
            $tls.Write($header, 0, $header.Length)
            $line = [Text.StringBuilder]::new()
            while ($line.Length -lt 160) {
                $value = $tls.ReadByte()
                if ($value -lt 0 -or $value -eq 10) { break }
                [void]$line.Append([char]$value)
            }
            return $line.ToString() -match '^HTTP/1\.[01] (200|301|302|303|307|308|401|403|405)\b'
        } finally { $tls.Dispose() }
    } catch { return $false }
    finally { $socket.Dispose() }
}

Read-Check 'identity' {
    $machine = Get-CimInstance Win32_ComputerSystem
    $machine.Name -ieq $Computer -and $machine.PartOfDomain -and $machine.Domain -ieq $DomainName -and
        ($Side -ne 'controller' -or $machine.DomainRole -ge 4)
}
if ($checks.identity -eq 'passed') {
    if ($Side -eq 'controller') {
        Read-Check 'directory' {
            $directory = Get-ADDomain -Server localhost
            $directory.DNSRoot -ieq $DomainName -and (Get-ADDomainController -Identity $Computer -Server localhost).HostName -ieq $Controller
        }
        Read-Check 'siteServer' {
            if (!$SiteCode) { throw 'No recorded site.' }
            (Get-Service SMS_EXECUTIVE).Status -eq 'Running' -and
                (Invoke-WebRequest -UseBasicParsing 'http://localhost/sms_mp/.sms_aut?mplist' -MaximumRedirection 0 -TimeoutSec 8).StatusCode -eq 200
        }
        Read-Check 'exchangeServices' {
            Add-PSSnapin Microsoft.Exchange.Management.PowerShell.SnapIn -ErrorAction Stop
            $roles = @(Test-ServiceHealth -Server $Computer -ErrorAction Stop)
            $roles.Count -gt 0 -and !(@($roles | Where-Object { !$_.RequiredServicesRunning }).Count)
        }
        if ($Mailflow) {
            Read-Check 'exchangeMailflow' {
                if ($checks.exchangeServices -ne 'passed') { throw 'Exchange health was not confirmed.' }
                $probe = @(Test-Mailflow -Identity $Computer -ExecutionTimeout 20 -Confirm:$false -ErrorAction Stop)
                $probe.Count -eq 1 -and $probe[0].TestMailflowResult -eq 'Success'
            }
        }
    } else {
        Read-Check 'dns' {
            $addresses = @(Resolve-DnsName -Name $Controller -Type A -DnsOnly -NoHostsFile | Where-Object Type -eq 'A')
            $active = @(Get-NetAdapter | Where-Object Status -eq 'Up' | Select-Object -ExpandProperty ifIndex)
            $dns = @(Get-DnsClientServerAddress -AddressFamily IPv4 | Where-Object { $_.InterfaceIndex -in $active } | ForEach-Object { $_.ServerAddresses })
            $addresses.Count -eq 1 -and [ipaddress]$addresses[0].IPAddress -eq $Address -and $Address.IPAddressToString -in $dns
        }
        if ($checks.dns -eq 'passed') {
            Read-Check 'secureChannel' { Test-ComputerSecureChannel -Server $Controller -ErrorAction Stop }
            Read-Check 'exchangeHttps' { Test-ExchangeHttps }
        }
        Read-Check 'clientService' { (Get-Service CcmExec).Status -eq 'Running' }
        Read-Check 'clientSite' {
            if (!$SiteCode) { throw 'No recorded site.' }
            ([wmiclass]'root\ccm:SMS_Client').GetAssignedSite().sSiteCode -ieq $SiteCode
        }
        Read-Check 'clientManagementPoint' {
            if (!$SiteCode) { throw 'No recorded site.' }
            $authority = @(Get-CimInstance -Namespace root\ccm -ClassName SMS_Authority | Where-Object Name -eq "SMS:$SiteCode")
            $authority.Count -eq 1 -and $authority[0].CurrentManagementPoint -in @($Controller, ($Controller -split '\.', 2)[0])
        }
        Read-Check 'clientRegistration' {
            $log = Join-Path $env:SystemRoot 'CCM\Logs\ClientIDManagerStartup.log'
            $line = Get-Content -LiteralPath $log -Tail 1000 | Where-Object { $_ -match 'Client registration is complete|Client is registered|Client is not registered|Client registration failed' } | Select-Object -Last 1
            $line -match 'Client registration is complete|Client is registered'
        }
        Read-Check 'clientPolicy' {
            @(Get-CimInstance -Namespace root\ccm\policy\machine\actualconfig -ClassName CCM_ClientAgentConfig).Count -gt 0
        }
        Read-Check 'softwareCenter' { Test-Path -LiteralPath (Join-Path $env:SystemRoot 'CCM\ClientUX\SCClient.exe') -PathType Leaf }
    }
}
Write-Output ('MVL-DOMAIN-CHECK:' + ($checks | ConvertTo-Json -Compress))
