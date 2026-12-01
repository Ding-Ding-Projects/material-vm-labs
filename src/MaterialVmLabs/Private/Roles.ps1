Set-StrictMode -Version 2.0

# One-click optional roles on a domain controller: Exchange Server SE (Mailbox) and Configuration Manager
# (primary site). The host raises memory, adds a temporary NAT adapter so the guest downloads from
# Microsoft itself, runs each guest step, restarts when a step asks, removes the adapter and retakes the
# clean baseline. Nothing is installed on this PC.

$script:MvlRoleSteps = @{
    exchange  = @('network', 'update', 'prereqs', 'prepare', 'install', 'finish', 'cleanup')
    configmgr = @('network', 'prereqs', 'prepare', 'install', 'finish', 'cleanup')
    # Not a role of its own: it fills Software Center on a site that already has Configuration Manager, and can run again.
    catalog   = @('network', 'catalog', 'cleanup')
}
$script:MvlRoleLabels = @{ exchange = 'Exchange Server SE'; configmgr = 'Configuration Manager'; catalog = 'Software Center catalog' }

function Set-MvlMachineMemory {
    param([Parameter(Mandatory)]$State, [Parameter(Mandatory)][int]$MemoryMB)
    if ($State.hypervisor -eq 'vmware') {
        $vmx = Get-Content -LiteralPath $State.vmPath
        $vmx = @($vmx | Where-Object { $_ -notmatch '^memsize\s*=' }) + "memsize = `"$MemoryMB`""
        Set-Content -LiteralPath $State.vmPath -Value $vmx -Encoding UTF8
    } else {
        Invoke-MvlVbox @('modifyvm', (Get-MvlVboxName $State), '--memory', "$MemoryMB") | Out-Null
    }
    $State.memoryMB = $MemoryMB
    Save-MvlState $State
}

function Set-MvlTemporaryNat {
    # Adds (or removes) a second adapter on NAT while the machine is off.
    param([Parameter(Mandatory)]$State, [Parameter(Mandatory)][bool]$Enabled)
    if ($State.hypervisor -eq 'vmware') {
        $vmx = @(Get-Content -LiteralPath $State.vmPath | Where-Object { $_ -notmatch '^ethernet1\.' })
        if ($Enabled) { $vmx += @('ethernet1.present = "TRUE"', 'ethernet1.connectionType = "nat"', 'ethernet1.virtualDev = "e1000e"', 'ethernet1.addressType = "generated"') }
        Set-Content -LiteralPath $State.vmPath -Value $vmx -Encoding UTF8
    } else {
        Invoke-MvlVbox @('modifyvm', (Get-MvlVboxName $State), '--nic2', $(if ($Enabled) { 'nat' } else { 'none' })) | Out-Null
    }
}

function Get-MvlRoleInstallState {
    # Pure reading of the machine record: which role is part-way, and was it interrupted (this PC restarted or
    # the job was killed) rather than failed, cancelled, or still running?
    param([Parameter(Mandatory)]$State)
    if (-not ($State.PSObject.Properties['roleInstall'] -and $State.roleInstall)) { return $null }
    $ri = $State.roleInstall
    $read = { param($n) if ($ri.PSObject.Properties[$n]) { $ri.$n } else { $null } }
    $cancelled = Test-Path -LiteralPath (Join-Path (Get-MvlVmDir $State.name) 'role-cancelled')
    $alive = $false
    $ownerId = & $read 'pid'
    if ($ownerId) {
        $p = Get-Process -Id $ownerId -ErrorAction SilentlyContinue
        # Process ids are reused after a restart, so the start time has to match too.
        if ($p) { try { $alive = $p.StartTime.ToUniversalTime().ToString('o') -eq (& $read 'pidStartedUtc') } catch { $alive = $true } }
    }
    $err = & $read 'error'
    [pscustomobject]@{
        Role = $ri.role; Step = (& $read 'step'); Organization = (& $read 'organization'); SiteCode = (& $read 'siteCode'); StartedUtc = (& $read 'startedUtc')
        Error = $err; Running = $alive; OwnerId = $ownerId; Interrupted = [bool]($ownerId -and -not $alive -and -not $err -and -not $cancelled)
    }
}

function Install-MvlServerRole {
    param(
        [Parameter(Mandatory)][string]$Name,
        [Parameter(Mandatory)][ValidateSet('exchange', 'configmgr', 'catalog')][string]$Role,
        [string]$OrganizationName = 'Lab',
        [ValidatePattern('\A[A-Z0-9]{3}\z')][string]$SiteCode = 'LAB',
        [int]$MemoryMB = 16384
    )
    $dc = Get-MvlDomainController $Name
    $label = $script:MvlRoleLabels[$Role]
    $roles = if ($dc.PSObject.Properties['roles'] -and $dc.roles) { @($dc.roles) } else { @() }
    if ($Role -eq 'catalog') {
        if ($roles -notcontains 'configmgr') { throw "Install Configuration Manager on '$Name' first; Software Center comes with it." }
        # The catalog joins the site that is already there, whatever its code.
        if ($dc.PSObject.Properties['configMgr'] -and $dc.configMgr.siteCode) { $SiteCode = [string]$dc.configMgr.siteCode }
    } elseif ($roles -contains $Role) { throw "$label is already installed on '$Name'." }
    if ($OrganizationName -notmatch '\A[A-Za-z0-9][A-Za-z0-9 -]{0,63}\z') { throw 'The organization name may hold letters, digits, spaces and hyphens.' }
    $free = (Get-PSDrive -Name ((Get-MvlVmDir $Name).Substring(0, 1))).Free
    # A retry of an install that already ran picks up where it stopped: its downloads are on the machine's
    # disk already, so it needs room to grow, not the whole install again (seen 2026-12-01: a retry of the
    # last step was refused for 51 GB free against 60 GB).
    $resuming = $dc.PSObject.Properties['roleInstall'] -and $dc.roleInstall -and $dc.roleInstall.role -eq $Role
    # So does running the catalog again: only new releases are downloaded.
    $again = $Role -eq 'catalog' -and $dc.PSObject.Properties['softwareCatalog'] -and $dc.softwareCatalog
    $need = if ($resuming -or $again) { 15GB } elseif ($Role -eq 'catalog') { 30GB } else { 60GB }
    if ($free -lt $need) { throw "$label needs about $([int]($need / 1GB)) GB free on this PC's disk for downloads and the install; $([math]::Round($free / 1GB)) GB is free." }
    $started = Get-Date

    Write-MvlPhase "Preparing $Name for $label`: $([int]($MemoryMB / 1024)) GB memory and a temporary internet adapter."
    # Anything but off: a machine this PC's shutdown suspended has to wake up and close before its settings change.
    if ((Invoke-MvlBackend $dc Power) -ne 'off') { Stop-MvlMachine $Name -ShutdownMinutes 60 }
    $dc = Get-MvlState $Name
    if ([int]$dc.memoryMB -lt $MemoryMB) { Set-MvlMachineMemory -State $dc -MemoryMB $MemoryMB }
    Set-MvlTemporaryNat -State $dc -Enabled $true
    $dc | Add-Member -NotePropertyName roleInstall -NotePropertyValue ([pscustomobject]@{
            role = $Role; step = ''; startedUtc = (Get-Date).ToUniversalTime().ToString('o'); organization = $OrganizationName; siteCode = $SiteCode
            pid = $PID; pidStartedUtc = (Get-Process -Id $PID).StartTime.ToUniversalTime().ToString('o') }) -Force
    Remove-Item -LiteralPath (Join-Path (Get-MvlVmDir $Name) 'role-cancelled') -ErrorAction SilentlyContinue
    Save-MvlState $dc
    try {
        Start-MvlMachine $Name
        $dc = Get-MvlState $Name
        $script = 'C:\MaterialVmLabs\roles\role-step.ps1'
        Invoke-MvlBackend $dc MkDir @{ GuestPath = 'C:\MaterialVmLabs\roles' }
        Invoke-MvlBackend $dc ToGuest @{ HostPath = (Join-Path $script:MvlModuleRoot 'Guest\role-step.ps1'); GuestPath = $script }
        Invoke-MvlBackend $dc ToGuest @{ HostPath = (Join-Path $script:MvlModuleRoot 'Guest\network.ps1'); GuestPath = 'C:\MaterialVmLabs\roles\network.ps1' }
        Invoke-MvlBackend $dc ToGuest @{ HostPath = (Join-Path $script:MvlModuleRoot 'Guest\configmgr-site.ps1'); GuestPath = 'C:\MaterialVmLabs\roles\configmgr-site.ps1' }
        if ($Role -eq 'catalog') { Invoke-MvlBackend $dc ToGuest @{ HostPath = (Join-Path $script:MvlModuleRoot 'Guest\software-catalog.ps1'); GuestPath = 'C:\MaterialVmLabs\roles\software-catalog.ps1' } }
        $ps ='C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe'
        # Installers fail inside a temporary profile, which every sign-in got until the account had a
        # real one (seen 2026-12-01). Create it first; it is a no-op once it exists.
        $profileScript = 'C:\MaterialVmLabs\roles\ensure-profile.ps1'
        Invoke-MvlBackend $dc ToGuest @{ HostPath = (Join-Path $script:MvlModuleRoot 'Guest\ensure-profile.ps1'); GuestPath = $profileScript }
        $pr = Invoke-MvlBackend $dc Run @{ Program = $ps; ProgramArgs = @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', $profileScript) }
        if ((Get-MvlGuestExitCode $pr) -ne 0) { throw "Could not give $($dc.netbiosName)\$($dc.userName) a real Windows profile on '$Name', so installers would fail. Try again after restarting the machine." }
        $steps = $script:MvlRoleSteps[$Role]
        for ($i = 0; $i -lt $steps.Count; $i++) {
            $step = $steps[$i]
            $dc.roleInstall.step = $step; Save-MvlState $dc
            # Exit 3010 asks for a restart. 'update' then runs again until nothing is left; for every other
            # step the restart is its last action, so the step is done.
            $code = -1
            $transient = 0
            $lost = 0
            for ($attempt = 1; $attempt -le 6; $attempt++) {
                Write-MvlPhase ("Step {0} of {1}: {2} ({3}){4}." -f ($i + 1), $steps.Count, $step, $label, $(if ($attempt -gt 1) { ", round $attempt" } else { '' }))
                $r = Invoke-MvlBackend $dc Run @{ Program = $ps; ProgramArgs = @('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', $script, '-Role', $Role, '-Step', $step, '-OrganizationName', $OrganizationName, '-SiteCode', $SiteCode) }
                $code = Get-MvlGuestExitCode $r
                if ($code -eq 0) { break }
                # Exit 74: Windows restarted by itself under the step (finishing updates does that). The step never
                # got to finish, so let the machine come back and run it again.
                if ($code -eq 74 -and $lost -lt 4) {
                    $lost++; $attempt--
                    Write-MvlPhase 'The domain controller restarted by itself during this step; running the step again when it is back.' warn
                    Wait-MvlCondition -TimeoutMinutes 60 -IntervalSeconds 10 -Waiting 'guest tools after the restart' -Condition { Invoke-MvlBackend $dc ToolsReady } | Out-Null
                    continue
                }
                # Exit 75: the guest was still finishing a sign-in after a restart. Wait, then run the same step again.
                if ($code -eq 75 -and $transient -lt 3) {
                    $transient++; $attempt--
                    Write-MvlPhase 'The domain controller is still settling after a restart; trying this step again in 30 seconds.'
                    Start-Sleep -Seconds 30
                    continue
                }
                if ($code -ne 3010) { throw "$label step '$step' failed (exit $code). The guest log is C:\MaterialVmLabs\roles\$Role.log." }
                Write-MvlPhase 'Restarting the domain controller, as the step asked.'
                Restart-MvlGuest $Name
                $dc = Get-MvlState $Name
                if ($step -ne 'update') { $code = 0; break }
            }
            if ($code -ne 0) { throw "$label step '$step' still had work after six restarts." }
        }
        $catalogSummary = $null
        if ($Role -eq 'catalog') {
            $local = Join-Path ([IO.Path]::GetTempPath()) ("mvl-catalog-" + [guid]::NewGuid().ToString('N') + '.json')
            try {
                Invoke-MvlBackend $dc FromGuest @{ GuestPath = 'C:\MaterialVmLabs\roles\software-catalog.json'; HostPath = $local }
                $catalogSummary = Get-Content -LiteralPath $local -Raw | ConvertFrom-Json
            } finally { Remove-Item -LiteralPath $local -ErrorAction SilentlyContinue }
            foreach ($a in @($catalogSummary.apps)) {
                if ($a.status -in 'skipped', 'failed') { Write-MvlPhase "$($a.status): $($a.name). $($a.detail)" $(if ($a.status -eq 'failed') { 'fail' } else { 'info' }) }
            }
            Write-MvlPhase "Software Center offers $($catalogSummary.offered) apps ($($catalogSummary.skipped) skipped, $($catalogSummary.failed) failed)." ok
        }
        Write-MvlPhase "Removing the temporary internet adapter and saving the new clean baseline."
        Stop-MvlMachine $Name
        $dc = Get-MvlState $Name
        Set-MvlTemporaryNat -State $dc -Enabled $false
        $dc.roleInstall.step = 'baseline'; Save-MvlState $dc
        # Merging the old baseline takes minutes. The role counts as installed only once that is done: a record
        # that said so earlier let the machine be started under the merge (seen 2026-12-01).
        Update-MvlBaseline $Name
        $dc = Get-MvlState $Name
        $dc.PSObject.Properties.Remove('roleInstall')
        if ($Role -eq 'catalog') {
            $dc | Add-Member -NotePropertyName softwareCatalog -NotePropertyValue ([pscustomobject]@{
                    offered = [int]$catalogSummary.offered; skipped = [int]$catalogSummary.skipped; failed = [int]$catalogSummary.failed
                    sourceCommit = [string]$catalogSummary.sourceCommit; updatedUtc = [string]$catalogSummary.generatedUtc }) -Force
        } else {
            $dc | Add-Member -NotePropertyName roles -NotePropertyValue (@($roles) + $Role) -Force
        }
        if ($Role -eq 'configmgr') { $dc | Add-Member -NotePropertyName configMgr -NotePropertyValue ([pscustomobject]@{ siteCode = $SiteCode }) -Force }
        if ($Role -eq 'exchange') { $dc | Add-Member -NotePropertyName exchange -NotePropertyValue ([pscustomobject]@{ organization = $OrganizationName; database = 'DB01' }) -Force }
        Save-MvlState $dc
        Write-MvlPhase "$label is installed on '$Name' after $([math]::Round(((Get-Date) - $started).TotalMinutes, 1)) minutes." ok
        return (Get-MvlState $Name)
    } catch {
        # Recorded, so a real failure is never mistaken for an interruption and retried by itself.
        $problem = $_.Exception.Message
        try {
            $f = Get-MvlState $Name
            if ($f.PSObject.Properties['roleInstall'] -and $f.roleInstall) { $f.roleInstall | Add-Member -NotePropertyName error -NotePropertyValue $problem -Force; Save-MvlState $f }
        } catch { Write-MvlPhase "Could not record the failure: $($_.Exception.Message)" warn }
        Write-MvlPhase "$label did not finish: $problem The temporary internet adapter stays until the install is retried or removed." fail
        throw
    }
}
