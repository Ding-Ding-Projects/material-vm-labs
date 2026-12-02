Set-StrictMode -Version 2.0

# Domain lab: Windows 11 member machines created under a domain controller and joined to its domain,
# and the domain's users and passwords. Operation passwords travel as one-use, encrypted packets.

function Get-MvlDomainController {
    param([Parameter(Mandatory)][string]$Name)
    $dc = Get-MvlState $Name
    if (-not ($dc.PSObject.Properties['profile'] -and $dc.profile -eq 'server-forest')) { throw "'$Name' is not a domain controller." }
    if ($dc.status -ne 'ready') { throw "The domain controller '$Name' is not ready (status $($dc.status))." }
    return $dc
}

function Get-MvlGuestExitCode {
    # vmrun reports a guest program's non-zero exit in its own text; VBoxManage returns it directly.
    param([Parameter(Mandatory)]$Result)
    $text = "$($Result.StdOut) $($Result.StdErr)"
    if ($text -match 'exit code:?\s*(\d+)') { return [int]$Matches[1] }
    return [int]$Result.ExitCode
}

function Invoke-MvlGuestWithSecret {
    param([Parameter(Mandatory)]$State, [Parameter(Mandatory)][string]$Secret,
        [Parameter(Mandatory)][ValidateSet('join-domain.ps1', 'domain-users.ps1', 'configmgr-client.ps1')][string]$Script,
        [string[]]$ProgramArgs)
    . (Join-Path $script:MvlModuleRoot 'Guest\ServerCredential.ps1')
    $guestFolder = if ($Script -eq 'domain-users.ps1') { 'C:\ProgramData\MaterialVmLabs' } else { 'C:\MaterialVmLabs' }
    foreach ($helper in @('ServerCredential.ps1', 'DomainCredential.ps1')) {
        Invoke-MvlBackend $State ToGuest @{ HostPath = (Join-Path $script:MvlModuleRoot "Guest\$helper"); GuestPath = "$guestFolder\$helper" }
    }
    $jobId = [guid]::NewGuid()
    $guestRoot = "C:\Windows\System32\config\mvl-domain-$($jobId.ToString('N'))"
    $hostRoot = Join-Path ([IO.Path]::GetTempPath()) "mvl-domain-$($jobId.ToString('N'))"
    $credential = ConvertTo-SecureString -String $Secret -AsPlainText -Force
    $exchange = @{ sent = $false; failed = $false; deadline = [datetime]::UtcNow.AddMinutes(5) }
    $watch = {
        if ($exchange.sent) { return 'alive' }
        if ($exchange.failed -or [datetime]::UtcNow -ge $exchange.deadline) { return 'gone' }
        try {
            if (!(Invoke-MvlBackend $State GuestFile @{ GuestPath = "$guestRoot.key"; TimeoutSeconds = 10 })) { return 'alive' }
            Invoke-MvlBackend $State FromGuest @{ GuestPath = "$guestRoot.key"; HostPath = "$hostRoot.key"; TimeoutSeconds = 10 }
            if ((Get-Item -LiteralPath "$hostRoot.key").Length -ne 512) { return 'alive' }
            $publicKey = [IO.File]::ReadAllText("$hostRoot.key")
            $packet = Protect-MvlServerCredential -JobId $jobId -PublicModulus $publicKey -Credential $credential -DomainOperation
            [IO.File]::WriteAllText("$hostRoot.packet", $packet, [Text.Encoding]::ASCII)
            Invoke-MvlBackend $State ToGuest @{ HostPath = "$hostRoot.packet"; GuestPath = "$guestRoot.packet"; TimeoutSeconds = 10 }
            $exchange.sent = $true
        } catch { $exchange.failed = $true; return 'gone' }
        return 'alive'
    }
    try {
        $program = 'C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe'
        $arguments = @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', "$guestFolder\$Script") + $ProgramArgs + @('-CredentialJob', $jobId.ToString())
        $result = Invoke-MvlBackend $State Run @{ Program = $program; ProgramArgs = $arguments; CredentialWatch = $watch }
        if ($exchange.failed -or (!$exchange.sent -and (Get-MvlGuestExitCode $result) -eq 74)) {
            throw 'The protected domain credential exchange could not complete on the guest file-copy channel.'
        }
        return $result
    } finally {
        $credential.Dispose()
        Remove-Item -LiteralPath @("$hostRoot.key", "$hostRoot.packet") -Force -ErrorAction SilentlyContinue
    }
}

function Restart-MvlGuest {
    # Restarts a machine in the middle of a multi-step job. Start-MvlMachine only starts ready machines,
    # and a machine being joined or given a role is not ready yet (seen 2026-11-30), so power it on directly.
    param([Parameter(Mandatory)][string]$Name)
    # Windows may be finishing updates on the way down and on the way up; cutting the power then can wreck it.
    Stop-MvlMachine $Name -ShutdownMinutes 60
    $s = Get-MvlState $Name
    Sync-MvlNetworkBeforeStart $s
    Invoke-MvlBackend $s Start
    Wait-MvlCondition -TimeoutMinutes 60 -IntervalSeconds 10 -Waiting 'guest tools after the restart' -Condition { Invoke-MvlBackend $s ToolsReady } | Out-Null
    Write-MvlPhase "'$Name' restarted with guest tools ready." ok
}

function Update-MvlBaseline {
    # Replaces the clean baseline with the machine's current state (taken while it is off).
    param([Parameter(Mandatory)][string]$Name)
    $s = Get-MvlState $Name
    if ((Invoke-MvlBackend $s Power) -ne 'off') { Stop-MvlMachine $Name }
    if ($s.baseline) {
        if ($s.hypervisor -eq 'vmware') { Invoke-MvlVmrun (Find-MvlVmware) @('deleteSnapshot', $s.vmPath, $s.baseline.name) -AllowFailure | Out-Null }
        else { Invoke-MvlVbox @('snapshot', (Get-MvlVboxName $s), 'delete', $s.baseline.name) -AllowFailure | Out-Null }
    }
    Invoke-MvlBackend $s Snapshot @{ Snapshot = $script:MvlBaseline }
    $s.baseline = [pscustomobject]@{ name = $script:MvlBaseline; takenUtc = (Get-Date).ToUniversalTime().ToString('o') }
    Save-MvlState $s
}

function New-MvlDomainMember {
    <#
      Creates a Windows 11 lab machine under a domain controller: same hypervisor, the same host-only
      network, DNS pointed at the controller, joined to the domain, restarted, checked, and saved as its
      clean baseline. When the controller runs Configuration Manager, its client is installed too.
    #>
    param(
        [Parameter(Mandatory)][string]$Parent,
        [Parameter(Mandatory)][string]$Name,
        [ValidatePattern('\A([A-Za-z0-9][A-Za-z0-9._-]{0,19})?\z')][string]$SignInUser = '',
        [int]$MemoryMB = 8192,
        [int]$Cpus = 4
    )
    $dc = Get-MvlDomainController $Parent
    Test-MvlName $Name
    $started = Get-Date
    Write-MvlPhase "Step 1 of 5: making sure the domain controller '$Parent' is running."
    if ((Invoke-MvlBackend $dc Power) -ne 'running') { Start-MvlMachine $Parent }

    Write-MvlPhase "Step 2 of 5: installing Windows 11 unattended on the host-only network of $($dc.domainName)."
    New-MvlMachine -Name $Name -Project $Parent -Hypervisor $dc.hypervisor -Network hostonly -For agent -MemoryMB $MemoryMB -Cpus $Cpus -RandomPassword | Out-Null
    $s = Get-MvlState $Name
    $s | Add-Member -NotePropertyName parent -NotePropertyValue $Parent -Force
    $s | Add-Member -NotePropertyName domainName -NotePropertyValue $dc.domainName -Force
    $s | Add-Member -NotePropertyName joined -NotePropertyValue $false -Force
    $s.status = 'joining'
    Save-MvlState $s
    try {
        $s.status = 'ready'; Save-MvlState $s   # Start-MvlMachine needs a ready machine.
        Start-MvlMachine $Name
        $s = Get-MvlState $Name
        $s.status = 'joining'; Save-MvlState $s
        $script = 'C:\MaterialVmLabs\join-domain.ps1'
        Invoke-MvlBackend $s ToGuest @{ HostPath = (Join-Path $script:MvlModuleRoot 'Guest\join-domain.ps1'); GuestPath = $script }
        $ps = 'C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe'
        $common = @('-DomainName', $dc.domainName, '-NetbiosName', $dc.netbiosName,
            '-DnsServer', $dc.address, '-Hypervisor', $s.hypervisor)
        Write-MvlPhase "Step 3 of 5: pointing DNS at $($dc.address) and joining $($dc.domainName)."
        $joinArgs = $common + $(if ($SignInUser) { @('-RemoteUser', $SignInUser) } else { @() })
        $r = Invoke-MvlGuestWithSecret -State $s -Script 'join-domain.ps1' -Secret (Unprotect-MvlSecret $Parent) -ProgramArgs $joinArgs
        $code = Get-MvlGuestExitCode $r
        if ($code -eq 2) { throw "The new machine cannot find the domain controller for $($dc.domainName) through DNS at $($dc.address). Is the controller running on the same host-only network?" }
        if ($code -ne 0) { throw "Joining $($dc.domainName) failed inside the guest (exit $code). The guest log is C:\MaterialVmLabs\join-domain.log." }

        Write-MvlPhase 'Step 4 of 5: restarting to finish the join, then checking the secure channel to the domain controller.'
        Restart-MvlGuest $Name
        $s = Get-MvlState $Name
        $v = Invoke-MvlBackend $s Run @{ Program = $ps; ProgramArgs = (@('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', $script) + $common + @('-Verify')) }
        if ((Get-MvlGuestExitCode $v) -ne 0) { throw "The machine restarted but the domain check failed (exit $(Get-MvlGuestExitCode $v)). The guest log is C:\MaterialVmLabs\join-domain.log." }
        Write-MvlPhase "Joined $($dc.domainName) with a working secure channel." ok

        $s = Get-MvlState $Name
        $s.joined = $true
        $s | Add-Member -NotePropertyName signInUser -NotePropertyValue $SignInUser -Force
        $s | Add-Member -NotePropertyName configMgrClient -NotePropertyValue $false -Force
        Save-MvlState $s
        $roles = if ($dc.PSObject.Properties['roles'] -and $dc.roles) { @($dc.roles) } else { @() }
        if ($roles -contains 'configmgr') {
            Write-MvlPhase 'Configuration Manager runs on the domain controller; installing its client.'
            Install-MvlConfigMgrClient -Member $Name -Parent $Parent
        }
        Write-MvlPhase 'Step 5 of 5: saving the joined machine as its clean baseline.'
        Update-MvlBaseline $Name
        $s = Get-MvlState $Name
        $s.status = 'ready'
        $s.provisioning = [pscustomobject]@{ minutes = [math]::Round(((Get-Date) - $started).TotalMinutes, 1) }
        Save-MvlState $s
        Write-MvlPhase "'$Name' is joined to $($dc.domainName) and ready after $($s.provisioning.minutes) minutes." ok
        return $s
    } catch {
        $s = Get-MvlState $Name
        $s.status = 'failed'
        $s | Add-Member -NotePropertyName error -NotePropertyValue $_.Exception.Message -Force
        Save-MvlState $s
        throw
    }
}

function Invoke-MvlDomainUsers {
    # Runs the domain users script on the controller and returns its JSON result.
    param([Parameter(Mandatory)][string]$Name, [Parameter(Mandatory)][string]$Action, [string]$Sam = '', [string]$First = '',
        [string]$Last = '', [string[]]$Groups = @(), [switch]$MustChange, [string]$Password)
    $dc = Get-MvlDomainController $Name
    if ((Invoke-MvlBackend $dc Power) -ne 'running') { Start-MvlMachine $Name; $dc = Get-MvlState $Name }
    if ($Action -in @('add', 'reset')) {
        if (-not $Password) { throw 'A password is required.' }
        Assert-MvlServerPassword $Password
    }
    foreach ($g in $Groups) { if ($g -notmatch '\A[A-Za-z0-9 ._-]{1,64}\z') { throw "Invalid group name '$g'." } }
    foreach ($n in @($First, $Last)) { if ($n -and $n -notmatch "\A[\p{L}\p{M} '.-]{1,64}\z") { throw 'Names may hold letters, spaces, apostrophes, dots and hyphens.' } }
    $script = 'C:\ProgramData\MaterialVmLabs\domain-users.ps1'
    Invoke-MvlBackend $dc ToGuest @{ HostPath = (Join-Path $script:MvlModuleRoot 'Guest\domain-users.ps1'); GuestPath = $script }
    $ps = 'C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe'
    $a = @('-Action', $Action, '-Hypervisor', $dc.hypervisor)
    if ($Sam) { $a += @('-Sam', $Sam) }
    if ($First) { $a += @('-First', $First) }
    if ($Last) { $a += @('-Last', $Last) }
    if ($Groups.Count) { $a += @('-Groups', ($Groups -join ',')) }
    if ($MustChange) { $a += '-MustChange' }
    $r = if ($Password) { Invoke-MvlGuestWithSecret -State $dc -Script 'domain-users.ps1' -Secret $Password -ProgramArgs $a }
         else { Invoke-MvlBackend $dc Run @{ Program = $ps; ProgramArgs = (@('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', $script) + $a) } }
    $local = Join-Path (Get-MvlVmDir $Name) 'users-result.json'
    $guestResult = 'C:\ProgramData\MaterialVmLabs\users-result.json'
    if (-not (Invoke-MvlBackend $dc GuestFile @{ GuestPath = $guestResult })) {
        throw "The users script on the domain controller wrote no result (exit $(Get-MvlGuestExitCode $r)). Active Directory may still be starting; try again in a minute."
    }
    Invoke-MvlBackend $dc FromGuest @{ GuestPath = $guestResult; HostPath = $local }
    try { $result = Get-Content -LiteralPath $local -Raw -Encoding UTF8 | ConvertFrom-Json }
    finally { Remove-Item -LiteralPath $local -Force -ErrorAction SilentlyContinue }
    if (-not $result.ok) { throw "The domain controller refused: $($result.error)" }
    if ($r.ExitCode -ne 0) { throw "The users script exited with $($r.ExitCode)." }
    return $result
}

function Install-MvlConfigMgrClient {
    # Installs the Configuration Manager client on a joined member from its recorded site server.
    param([Parameter(Mandatory)][string]$Member, [Parameter(Mandatory)][string]$Parent)
    $dc = Get-MvlDomainController $Parent
    $s = Get-MvlState $Member
    if (-not ($s.PSObject.Properties['joined'] -and $s.joined -and $s.PSObject.Properties['parent'] -and
            $s.PSObject.Properties['domainName'] -and $s.parent -ceq $dc.name -and
            $s.domainName -ieq $dc.domainName -and $s.hypervisor -ceq $dc.hypervisor)) {
        throw "'$Member' is not a joined member of the recorded controller '$Parent'."
    }
    if (-not ($dc.PSObject.Properties['roles'] -and $dc.roles -contains 'configmgr' -and
            $dc.PSObject.Properties['configMgr'] -and $dc.configMgr -and $dc.configMgr.siteCode -cmatch '\A[A-Z0-9]{3}\z')) {
        throw "The domain controller '$Parent' has no recorded Configuration Manager site."
    }
    $common = @('-SiteServer', "$($dc.computerName).$($dc.domainName)", '-SiteCode', $dc.configMgr.siteCode,
        '-DomainName', $dc.domainName, '-ControllerAddress', $dc.address)
    if ($s.hypervisor -eq 'virtualbox') {
        $r = Invoke-MvlVboxConfigMgrClient -Member $s -Controller $dc -SiteArgs $common
    } else {
        $script = 'C:\MaterialVmLabs\configmgr-client.ps1'
        Invoke-MvlBackend $s ToGuest @{ HostPath = (Join-Path $script:MvlModuleRoot 'Guest\configmgr-client.ps1'); GuestPath = $script }
        $r = Invoke-MvlGuestWithSecret -State $s -Script 'configmgr-client.ps1' -Secret (Unprotect-MvlSecret $Parent) `
            -ProgramArgs ($common + @('-NetbiosName', $dc.netbiosName))
    }
    $code = Get-MvlGuestExitCode $r
    $guestLog = 'C:\MaterialVmLabs\configmgr-client.log'
    switch ($code) {
        0 { }
        2 { throw "'$Member' could not read the client files on '$Parent'. Is the domain controller running? The guest log is $guestLog." }
        3 { throw "The Configuration Manager client installer failed on '$Member'. The guest log is $guestLog." }
        4 { throw "The Configuration Manager client is installed on '$Member' but the site did not start managing it within an hour. The guest log is $guestLog." }
        5 { throw "'$Member' does not have a working secure channel to its recorded controller '$Parent'. The guest log is $guestLog." }
        default { throw "Installing the Configuration Manager client on '$Member' failed (exit $code). The guest log is $guestLog." }
    }
    $s = Get-MvlState $Member
    $s | Add-Member -NotePropertyName configMgrClient -NotePropertyValue $true -Force
    Save-MvlState $s
    Write-MvlPhase "'$Member' is managed by Configuration Manager site $($dc.configMgr.siteCode), with Software Center." ok
}

function Add-MvlConfigMgrClient {
    # Installs the Configuration Manager client on a sub machine that joined before the site existed.
    param([Parameter(Mandatory)][string]$Name)
    $s = Get-MvlState $Name
    if (-not ($s.PSObject.Properties['parent'] -and $s.parent -and $s.PSObject.Properties['joined'] -and $s.joined)) { throw "'$Name' is not a joined sub machine." }
    if ($s.status -ne 'ready') { throw "'$Name' is not ready (status $($s.status))." }
    $dc = Get-MvlDomainController $s.parent
    $roles = if ($dc.PSObject.Properties['roles'] -and $dc.roles) { @($dc.roles) } else { @() }
    if ($roles -notcontains 'configmgr') { throw "Install Configuration Manager on '$($s.parent)' first." }
    if ((Invoke-MvlBackend $dc Power) -ne 'running') { Start-MvlMachine $s.parent }
    if ((Invoke-MvlBackend $s Power) -ne 'running') { Start-MvlMachine $Name }
    Install-MvlConfigMgrClient -Member $Name -Parent $s.parent
    Write-MvlPhase 'Saving the managed machine as its clean baseline.'
    Update-MvlBaseline $Name
    return (Get-MvlState $Name)
}
