Set-StrictMode -Version 2.0

function Invoke-MvlDomainCheckGuest {
    param($State, [string[]]$Arguments)
    $directory = 'C:\Windows\System32\config\mvl-check-' + [guid]::NewGuid().ToString('N')
    $guestScript = "$directory\verify-domain.ps1"
    $created = $false
    try {
        Invoke-MvlVboxGuest $State @('mkdir', $directory) -TimeoutSeconds 15 | Out-Null
        $created = $true
        Invoke-MvlBackend $State ToGuest @{
            HostPath = (Join-Path $script:MvlModuleRoot 'Guest\verify-domain.ps1'); GuestPath = $guestScript; TimeoutSeconds = 30
        }
        $result = Invoke-MvlBackend $State Run @{
            Program = 'C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe'
            ProgramArgs = (@('-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', $guestScript) + $Arguments)
            TimeoutSeconds = 75
        }
        if ($result.ExitCode -ne 0 -or $result.StdOut.Length -gt 8192) { return $null }
        $records = @([regex]::Matches($result.StdOut, '(?m)^MVL-DOMAIN-CHECK:(\{[^\r\n]{1,1024}\})\r?$'))
        if ($records.Count -ne 1) { return $null }
        return ($records[0].Groups[1].Value | ConvertFrom-Json -ErrorAction Stop)
    } catch { return $null }
    finally {
        if ($created) {
            try {
                Invoke-MvlVboxGuest $State @('rm', '--force', $guestScript) -AllowFailure -TimeoutSeconds 15 | Out-Null
                $removed = Invoke-MvlVboxGuest $State @('rmdir', $directory) -AllowFailure -TimeoutSeconds 15
                if ($removed.ExitCode -ne 0) { Write-Verbose 'Could not remove the private domain-verification guest staging folder.' }
            } catch { Write-Verbose 'Could not remove the private domain-verification guest staging folder.' }
        }
    }
}

function Test-MvlDomainLab {
    param([Parameter(Mandatory)][string]$Controller, [Parameter(Mandatory)][string]$Member, [switch]$Mailflow)
    $dc = Get-MvlDomainController $Controller
    $client = Get-MvlState $Member
    $address = $null
    if ($dc.name -cne $Controller -or $client.name -cne $Member -or $dc.name -ceq $client.name -or
            $client.status -ne 'ready' -or !$client.PSObject.Properties['joined'] -or !$client.joined -or
            !$client.PSObject.Properties['parent'] -or $client.parent -cne $dc.name -or !$client.PSObject.Properties['domainName'] -or
            $client.domainName -ine $dc.domainName -or $client.hypervisor -ne $dc.hypervisor -or $client.network -ne 'hostonly' -or $dc.network -ne 'hostonly' -or
            $dc.domainName -notmatch '\A(?:[A-Za-z0-9-]+\.)+[A-Za-z][A-Za-z0-9-]*\z' -or
            $dc.computerName -notmatch '\A[A-Za-z0-9-]{1,15}\z' -or $client.computerName -notmatch '\A[A-Za-z0-9-]{1,15}\z' -or
            $dc.computerName -ieq $client.computerName -or ![ipaddress]::TryParse($dc.address, [ref]$address) -or
            $address.AddressFamily -ne 'InterNetwork' -or $address.IPAddressToString -notmatch '\A(?:10\.|172\.(?:1[6-9]|2[0-9]|3[01])\.|192\.168\.)') {
        throw 'verify-domain needs a recorded ready host-only controller and its distinct, ready joined member.'
    }
    $site = if ($dc.PSObject.Properties['configMgr'] -and $dc.configMgr -and
        $dc.configMgr.PSObject.Properties['siteCode'] -and $dc.configMgr.siteCode -cmatch '\A[A-Z0-9]{3}\z') { [string]$dc.configMgr.siteCode } else { '' }
    $common = @('-DomainName', $dc.domainName, '-Controller', "$($dc.computerName).$($dc.domainName)", '-Address', $address.IPAddressToString)
    if ($site) { $common += @('-SiteCode', $site) }
    $serverChecks = @('identity', 'directory', 'siteServer', 'exchangeServices')
    if ($Mailflow) { $serverChecks += 'exchangeMailflow' }
    $memberChecks = @('identity', 'dns', 'secureChannel', 'clientService', 'clientSite', 'clientManagementPoint', 'clientRegistration', 'clientPolicy', 'softwareCenter', 'exchangeHttps')
    $checks = @(foreach ($side in @('controller', 'member')) {
        $state = if ($side -eq 'controller') { $dc } else { $client }
        $expected = if ($side -eq 'controller') { $serverChecks } else { $memberChecks }
        $observed = $null
        $source = if ($dc.hypervisor -eq 'virtualbox') { 'guest-check-unavailable' } else { 'unsupported-secure-guest-channel' }
        if ($dc.hypervisor -eq 'virtualbox') {
            $power = try { Invoke-MvlBackend $state Power } catch { 'unknown' }
            if ($power -eq 'running') {
                $arguments = @('-Side', $side, '-Computer', $state.computerName) + $common
                if ($side -eq 'controller' -and $Mailflow) { $arguments += '-Mailflow' }
                $observed = Invoke-MvlDomainCheckGuest $state $arguments
            } elseif ($power -in @('off', 'suspended')) { $source = 'guest-not-running' }
            else { $source = 'guest-power-unavailable' }
        }
        foreach ($id in $expected) {
            $value = if ($observed -and $observed.PSObject.Properties[$id]) { $observed.PSObject.Properties[$id].Value } else { $null }
            $valid = $value -is [string] -and $value -cin @('passed', 'failed', 'unavailable')
            [pscustomobject]@{ side = $side; check = $id; state = $(if ($valid) { $value } else { 'unavailable' });
                source = $(if ($valid) { 'guest-probe' } else { $source }) }
        }
    })
    return [pscustomobject]@{ ok = !(@($checks | Where-Object state -ne 'passed').Count); controller = $dc.name;
        member = $client.name; domain = $dc.domainName; site = $site; checkedAtUtc = [datetime]::UtcNow.ToString('o'); checks = $checks }
}
