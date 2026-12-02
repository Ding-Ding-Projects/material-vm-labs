Set-StrictMode -Version 2.0

function New-MvlServerMachine {
    param(
        [Parameter(Mandatory)][string]$Name,
        [Parameter(Mandatory)][string]$ComputerName,
        [string]$IsoPath = '',
        [Parameter(Mandatory)][ValidatePattern('\A[0-9a-fA-F]{64}\z')][string]$MediaSha256,
        [ValidateRange(1, 65535)][int]$ImageIndex = 1,
        # A verified golden image to start from instead of installing Windows from a disc.
        [string]$GoldenDisk = '',
        [long]$GoldenBytes = 0,
        [Parameter(Mandatory)][string]$DomainName,
        [Parameter(Mandatory)][string]$NetbiosName,
        [Parameter(Mandatory)][string]$Address,
        [Parameter(Mandatory)][ValidateRange(16, 30)][int]$PrefixLength,
        [Parameter(Mandatory)][string]$AdministratorPassword,
        [ValidateSet('auto', 'vmware', 'virtualbox')][string]$Hypervisor = 'auto'
    )

    $dir = Get-MvlVmDir $Name
    if (Test-Path -LiteralPath $dir) { throw "A machine folder already exists for '$Name'." }
    Test-MvlName $Name
    $answer = New-MvlServerAutounattend -ComputerName $ComputerName -ImageIndex $ImageIndex -AdministratorPassword $AdministratorPassword -StageServerScripts -Generalized:([bool]$GoldenDisk)
    . (Join-Path $script:MvlModuleRoot 'Guest\ServerForest.ps1')
    . (Join-Path $script:MvlModuleRoot 'Guest\ServerNetwork.ps1')
    Assert-MvlServerForestNames -ComputerName $ComputerName -DomainName $DomainName -NetbiosName $NetbiosName
    Assert-MvlServerAddress -Address $Address -PrefixLength $PrefixLength
    $hv = Get-MvlHypervisor -Prefer $Hypervisor
    $job = [guid]::NewGuid()
    $random = $job.ToByteArray()
    $mac = if ($hv.Kind -eq 'vmware') { '005056{0:X2}{1:X2}{2:X2}' -f ($random[0] -band 63), $random[1], $random[2] }
    else { '080027{0:X2}{1:X2}{2:X2}' -f $random[0], $random[1], $random[2] }
    if (-not $GoldenDisk -and -not $IsoPath) { throw 'Choose a Server ISO or a golden image.' }
    $iso = (Get-Item -LiteralPath $(if ($GoldenDisk) { $GoldenDisk } else { $IsoPath }) -ErrorAction Stop).FullName
    $mediaLock = [IO.File]::Open($iso, 'Open', 'Read', 'Read')
    try {
        if ($GoldenDisk) {
            Write-MvlPhase 'Checking the golden image before using it.'
            if ($GoldenBytes -le 0 -or $mediaLock.Length -ne $GoldenBytes -or
                (Get-MvlFileSha256 $iso) -ne $MediaSha256) {
                throw 'The golden image no longer matches the size and SHA-256 from its build. Download it again.'
            }
            Write-MvlPhase 'Golden image size and SHA-256 match its build.' ok
            $media = [pscustomobject]@{ sha256 = $MediaSha256 }
            $edition = [pscustomobject]@{ edition = 'ServerStandardEval'; installation = 'Desktop Experience' }
        } else {
            $media = Get-MvlServerMedia -IsoPath $iso
            if ($media.sha256 -ne $MediaSha256) { throw 'The Server ISO changed after inspection. Select it again.' }
            $edition = $media.editions | Where-Object { $_.index -eq $ImageIndex } | Select-Object -First 1
        }
        if (-not $edition) { throw 'The selected image index does not identify a supported Server 2025 edition.' }

        if ($hv.Kind -eq 'virtualbox') {
            $registered = Invoke-MvlVbox @('list', 'vms')
            $displayName = [regex]::Escape("mvl-$Name")
            if ($registered.StdOut -match "(?m)^`"$displayName`"\s+\{") { throw "A VirtualBox guest named 'mvl-$Name' is already registered." }
        }

        # Creating the directory without -Force claims the name before writing any seed or disk.
        New-Item -ItemType Directory -Path $dir -ErrorAction Stop | Out-Null
        $state = [pscustomobject]@{
            schema = 1
            profile = 'server-forest'
            jobId = $job.ToString()
            macAddress = $mac
            name = $Name
            computerName = $ComputerName
            domainName = $DomainName
            netbiosName = $NetbiosName
            address = $Address
            prefixLength = $PrefixLength
            forest = $null
            provisioning = $null
            project = 'ad-lab'
            hypervisor = $hv.Kind
            hypervisorVersion = $hv.Version
            network = 'hostonly'
            memoryMB = 8192
            cpus = 4
            diskGB = 96
            secureBoot = $true
            userName = 'Administrator'
            defaultPassword = $false
            imageIndex = $ImageIndex
            edition = $edition.edition
            installation = $edition.installation
            mediaFile = [IO.Path]::GetFileName($iso)
            mediaSha256 = $media.sha256
            golden = [bool]$GoldenDisk
            # Images live in a folder named after their kind.
            goldenKind = $(if ($GoldenDisk) { Split-Path -Leaf (Split-Path -Parent $GoldenDisk) } else { '' })
            vmPath = ''
            status = 'creating'
            baseline = $null
            runners = @()
            created = [DateTime]::UtcNow.ToString('o')
            updated = ''
        }
        Save-MvlState $state
        Protect-MvlSecret -Name $Name -Plain $AdministratorPassword
        try {
            $seed = New-Item -ItemType Directory -Path (Join-Path $dir 'server-seed') -ErrorAction Stop
            Write-MvlServerSeedAnswer -Directory $seed.FullName -Answer $answer -Generalized:([bool]$GoldenDisk)
            $guestDir = New-Item -ItemType Directory -Path (Join-Path $seed.FullName 'mvl-server') -ErrorAction Stop
            foreach ($file in @('ServerStage.ps1', 'ServerForest.ps1', 'ServerNetwork.ps1', 'ServerProvision.ps1', 'ServerTools.ps1',
                                'ServerChannel.ps1', 'ServerExchange.ps1', 'ServerCredential.ps1')) {
                $source = Join-Path (Join-Path $script:MvlModuleRoot 'Guest') $file
                Copy-Item -LiteralPath $source -Destination $guestDir.FullName -ErrorAction Stop
            }
            @{
                jobId = $state.jobId; hypervisor = $hv.Kind; computerName = $ComputerName; domainName = $DomainName
                netbiosName = $NetbiosName; address = $Address; prefixLength = $PrefixLength; macAddress = $mac
            } | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $guestDir.FullName 'server.json') -Encoding UTF8
            $seedIso = New-MvlSeedIso -SourceDir $seed.FullName -IsoPath (Join-Path $dir 'seed.iso')
            # The seed folder holds the encoded Administrator password; only the seed image stays, until provisioning ends.
            for ($i = 1; $i -le 10; $i++) {
                try { Remove-Item -LiteralPath $seed.FullName -Recurse -Force -ErrorAction Stop; break }
                catch { if ($i -eq 10) { throw }; [GC]::Collect(); [GC]::WaitForPendingFinalizers(); Start-Sleep -Seconds 2 }
            }
            $state.vmPath = if ($hv.Kind -eq 'vmware') {
                if ($GoldenDisk) {
                    Write-MvlPhase 'Copying the golden image into this machine''s own disk.'
                    New-MvlVmwareVm -State $state -GoldenDisk $iso -SeedIso $seedIso.FullName
                } else { New-MvlVmwareVm -State $state -InstallIso $iso -SeedIso $seedIso.FullName }
            } elseif ($GoldenDisk) {
                Write-MvlPhase 'Cloning the golden image into this machine''s own VDI disk.'
                New-MvlVboxVm -State $state -GoldenSource $mediaLock -GoldenFileName ([IO.Path]::GetFileName($iso)) -SeedIso $seedIso.FullName
            } else { New-MvlVboxVm -State $state -InstallIso $iso -SeedIso $seedIso.FullName }
            if ($GoldenDisk -and $hv.Kind -eq 'virtualbox') {
                $registration = Invoke-MvlVbox @('showvminfo', (Get-MvlVboxName $state), '--machinereadable')
                if ($registration.StdOut -notmatch '(?m)^UUID="([0-9a-fA-F-]{36})"\r?$') { throw 'Could not enroll the registered guest identity.' }
                $state | Add-Member -NotePropertyName recoveryVmUuid -NotePropertyValue ([guid]$Matches[1]).ToString()
            }
            $state.status = 'awaiting-provisioning'
            Save-MvlState $state
            return $state
        } catch {
            $state.status = 'failed'
            Save-MvlState $state
            throw
        }
    } finally { $mediaLock.Dispose() }
}

# ---------- Host side of the domain controller provisioning ----------
# The guest stages its scripts during specialize, installs the guest tools at startup, then
# advertises a one-time RSA public key on the hypervisor channel. The host answers with the
# recovery (DSRM) password sealed to that key, reads the guest's status phases, restarts the
# guest after promotion, and waits for the guest's own DNS, SYSVOL and NETLOGON verification.

function Get-MvlServerChannelVar {
    param([Parameter(Mandatory)]$State, [Parameter(Mandatory)][ValidateSet('PublicKey', 'Credential', 'Status')][string]$Field)
    if ($State.hypervisor -eq 'vmware') { return "mvl.server.$Field" }
    return "Server$Field"
}

function Get-MvlHostOnlyNetwork {
    <#
      Finds the host's address on the hypervisor's host-only network and suggests a fixed guest
      address in it (host part 10, or 11 when the host itself uses .10). Read-only.
    #>
    param([Parameter(Mandatory)][ValidateSet('vmware', 'virtualbox')][string]$Kind)
    $adapter = if ($Kind -eq 'vmware') {
        Get-NetAdapter -ErrorAction SilentlyContinue | Where-Object { $_.Name -eq 'VMware Network Adapter VMnet1' -or $_.InterfaceDescription -like '*VMnet1*' } | Select-Object -First 1
    } else {
        Get-NetAdapter -ErrorAction SilentlyContinue | Where-Object { $_.InterfaceDescription -eq 'VirtualBox Host-Only Ethernet Adapter' } | Select-Object -First 1
    }
    if (-not $adapter) {
        $where = if ($Kind -eq 'vmware') { 'VMnet1 in the VMware Virtual Network Editor' } else { "a host-only network in VirtualBox's Network Manager" }
        throw "This PC has no host-only network for $Kind yet. Create $where, then try again."
    }
    $ip = Get-NetIPAddress -InterfaceIndex $adapter.ifIndex -AddressFamily IPv4 -ErrorAction SilentlyContinue |
        Where-Object { $_.IPAddress -notlike '169.254.*' } | Select-Object -First 1
    if (-not $ip) { throw "The $Kind host-only adapter has no IPv4 address. Check its settings in the hypervisor's network manager." }
    $taken = @(Get-MvlAllStates | Where-Object { $_.PSObject.Properties['profile'] -and $_.profile -eq 'server-forest' -and $_.PSObject.Properties['address'] -and $_.address } | ForEach-Object { [string]$_.address })
    return (Get-MvlHostOnlySuggestion -HostAddress $ip.IPAddress -PrefixLength ([int]$ip.PrefixLength) -Taken $taken)
}

function Get-MvlHostOnlySuggestion {
    # Pure: from the host's address and prefix, the first free guest address from host part 10 up. Addresses
    # in -Taken belong to other domain controllers; two labs must never be offered the same one.
    param([Parameter(Mandatory)][string]$HostAddress, [Parameter(Mandatory)][int]$PrefixLength, [string[]]$Taken = @())
    if ($PrefixLength -lt 16 -or $PrefixLength -gt 28) { throw "The host-only network /$PrefixLength is outside the supported /16 to /28 range." }
    $bytes = ([Net.IPAddress]::Parse($HostAddress)).GetAddressBytes()
    [Array]::Reverse($bytes)
    $value = [uint64][BitConverter]::ToUInt32($bytes, 0)
    $hostMask = ([uint64]1 -shl (32 - $PrefixLength)) - 1
    $network = $value - ($value -band $hostMask)
    $address = ''
    # Stop below 14: the smallest supported network, a /28, has 14 usable addresses.
    $last = [math]::Min([int]$hostMask - 1, 99)
    for ($pick = 10; $pick -le $last -and -not $address; $pick++) {
        if (($value -band $hostMask) -eq $pick) { continue }
        $guest = [BitConverter]::GetBytes([uint32]($network + $pick))
        [Array]::Reverse($guest)
        $try = ([Net.IPAddress]::new($guest)).ToString()
        if ($Taken -notcontains $try) { $address = $try }
    }
    if (-not $address) { throw 'Every address the app can offer on the host-only network is used by another domain controller.' }
    [pscustomobject]@{ hostAddress = $HostAddress; prefixLength = $PrefixLength; suggested = $address }
}

function Get-MvlNetbiosSuggestion {
    # A short NetBIOS domain name from the first usable label of the DNS name, different from the computer name.
    param([Parameter(Mandatory)][string]$DomainName, [Parameter(Mandatory)][string]$ComputerName)
    foreach ($label in $DomainName.Split('.')) {
        $candidate = ($label.ToUpperInvariant() -replace '[^A-Z0-9-]', '').Trim('-')
        if ($candidate.Length -gt 15) { $candidate = $candidate.Substring(0, 15).TrimEnd('-') }
        if ($candidate -match '[A-Z]' -and $candidate -ne $ComputerName.ToUpperInvariant()) { return $candidate }
    }
    return 'LABDOMAIN'
}

function Get-MvlVboxSetupStopCode {
    param([string[]]$Lines)
    $code = $null
    $restarted = $false
    foreach ($line in $Lines) {
        if ($line -match '\bGIMHv: BugCheck (?:0x)?([a-fA-F0-9]{1,8})\s+\{') {
            $code = '0x' + $Matches[1].ToUpperInvariant()
            $restarted = $false
        } elseif ($line -match "Changing the VM state from 'RUNNING' to 'RESETTING'") {
            if ($restarted) { $code = $null }
            $restarted = $true
        } elseif ($code -and $restarted -and $line -match "Raising runtime error 'VMBootFail'") {
            return $code
        }
    }
}

function Test-MvlGuestToolsRunning {
    # A quick, credential-free check: never a guest operation, which hangs when the tools are missing.
    param([Parameter(Mandatory)]$State)
    if ($State.hypervisor -eq 'vmware') {
        return ((Invoke-MvlVmrun (Find-MvlVmware) @('checkToolsState', $State.vmPath) -AllowFailure).StdOut.Trim() -eq 'running')
    }
    return (Test-MvlVboxGuestReady $State)
}

function Read-MvlServerStatus {
    param([Parameter(Mandatory)]$State)
    $raw = Invoke-MvlBackend $State ReadVar @{ Var = (Get-MvlServerChannelVar $State Status) }
    if (-not $raw -or $raw -notmatch '\A[A-Za-z0-9+/=]+\z') { return $null }
    try { $status = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($raw)) | ConvertFrom-Json } catch { return $null }
    if ([string]$status.jobId -ne [string]$State.jobId) { return $null }
    return $status
}

function Read-MvlRecoveryStage {
    param($State, $AttemptPath, [switch]$AfterRestart)
    $hint = Read-MvlServerStatus $State
    if (-not $hint -or $hint.phase -notin @('awaiting-reboot','verified','promotion-failed','verification-failed')) { return $null }
    $target = Join-Path $AttemptPath 'authenticated-status.json'
    $actor = $State
    if ($AfterRestart) {
        # Only the guest sign-in selector sees this copy. The registered machine stays unfinished.
        $actor = $State.PSObject.Copy()
        $actor.forest = @{ domain = $State.domainName }
    }
    try {
        Copy-MvlVboxFromGuest $actor 'C:\ProgramData\MaterialVmLabs\Server\server-status.json' $target -TimeoutSeconds 8
        if ((Get-Item -LiteralPath $target).Length -gt 16384) { return $null }
        $proof = Get-Content -LiteralPath $target -Raw | ConvertFrom-Json
        if ($proof.jobId -ne $State.jobId -or $proof.computerName -ne $State.computerName -or $proof.phase -ne $hint.phase) { return $null }
        if ($proof.phase -eq 'verified' -and ($proof.evidence.domain -ne $State.domainName -or $proof.evidence.netbios -ne $State.netbiosName)) { return $null }
        return $proof
    } catch { return $null }
}

function Restart-MvlServerGuest {
    param([Parameter(Mandatory)]$State)
    Invoke-MvlBackend $State Stop @{ Hard = $false }
    try { Wait-MvlCondition -TimeoutMinutes 10 -IntervalSeconds 10 -Waiting 'clean shutdown after promotion' -Condition { (Invoke-MvlBackend $State Power) -eq 'off' } | Out-Null }
    catch {
        Write-MvlPhase 'The guest did not shut down within ten minutes; powering it off.' warn
        Invoke-MvlBackend $State Stop @{ Hard = $true }
        Wait-MvlCondition -TimeoutMinutes 2 -IntervalSeconds 3 -Waiting 'power off' -Condition { (Invoke-MvlBackend $State Power) -eq 'off' } | Out-Null
    }
    Invoke-MvlBackend $State Start
}

function Invoke-MvlServerProvisioning {
    <#
      Installs Windows Server unattended, hands the guest its recovery password sealed to the
      guest's one-time key, promotes it to the first domain controller of a new forest, restarts
      it, waits for the guest's own verification and takes the clean baseline.
    #>
    param(
        [Parameter(Mandatory)][string]$Name,
        [Parameter(Mandatory)][securestring]$RecoveryPassword,
        [int]$InstallTimeoutMinutes = 150,
        [string]$AuthenticatedResumeKey,
        [string]$RecoveryAttemptPath
    )
    $state = Get-MvlState $Name
    if (-not ($state.PSObject.Properties['profile'] -and $state.profile -eq 'server-forest')) { throw "'$Name' is not a domain controller machine." }
    if (($AuthenticatedResumeKey -and $state.status -ne 'failed') -or (-not $AuthenticatedResumeKey -and $state.status -ne 'awaiting-provisioning')) { throw "'$Name' is not waiting for provisioning (status $($state.status))." }
    $dir = Get-MvlVmDir $Name
    Write-MvlPhase "Server provisioning job $($state.jobId)"
    $started = Get-Date
    $shots = Join-Path $dir 'provisioning'
    New-Item -ItemType Directory -Path $shots -Force | Out-Null
    . (Join-Path $script:MvlModuleRoot 'Guest\ServerCredential.ps1')
    $credentialVar = Get-MvlServerChannelVar $state Credential
    $keyVar = Get-MvlServerChannelVar $state PublicKey
    $box = @{ advert = $null; phase = ''; final = $null }
    try {
        $state.status = 'installing'
        Save-MvlState $state
        $golden = [bool]($state.PSObject.Properties['golden'] -and $state.golden)
        if ($AuthenticatedResumeKey) {
            Write-MvlPhase 'Continuing the existing authenticated provisioning job.'
        } elseif ($golden) {
            Invoke-MvlBackend $state Start
            Write-MvlPhase 'Powered on from the golden image.'
        } elseif ($state.hypervisor -eq 'vmware') {
            Invoke-MvlBackend $state Start
            Write-MvlPhase 'Powered on; answering the boot-from-CD prompt.'
            for ($i = 0; $i -lt 6; $i++) { Start-Sleep -Milliseconds 1000; Invoke-MvlBackend $state BootKey | Out-Null }
        } else {
            Write-MvlPhase 'Powering on and watching for the Windows installation DVD prompt.'
            Start-MvlVboxOpticalSetup -State $state -Dir $dir
        }

        Write-MvlPhase $(if ($golden) { 'Step 1 of 4: Windows is setting itself up from the golden image.' } else { "Step 1 of 4: Windows Server is installing unattended (up to $InstallTimeoutMinutes minutes)." })
        if ($AuthenticatedResumeKey) {
            $parts = @([string]$state.jobId, $AuthenticatedResumeKey)
        } else {
            Wait-MvlCondition -TimeoutMinutes $InstallTimeoutMinutes -IntervalSeconds 20 -Waiting 'the guest to ask for its recovery password' -Condition {
                $box.advert = Invoke-MvlBackend $state ReadVar @{ Var = $keyVar }
                [bool]($box.advert -and $box.advert -match '\A[A-Za-z0-9+/=]+\z')
            } -OnTick {
                param($tick)
                if ($state.hypervisor -eq 'virtualbox' -and $tick % 3 -eq 0) {
                    $logPath = Join-Path (Split-Path -Parent $state.vmPath) 'Logs\VBox.log'
                    $log = Get-Item -LiteralPath $logPath -ErrorAction SilentlyContinue
                    if ($log -and $log.LastWriteTimeUtc -ge $started.ToUniversalTime()) {
                        $tail = Get-Content -LiteralPath $log.FullName -Tail 8192 -ErrorAction SilentlyContinue
                        $stopCode = Get-MvlVboxSetupStopCode $tail
                        if ($stopCode) {
                            throw "Windows Server Setup stopped with guest stop code $stopCode. VirtualBox recorded a restart and could not boot the guest disk. Inspect the guest console and VBox.log before retrying."
                        }
                    }
                }
                # Fail fast when the guest tools never start: without them the guest can never ask for its password.
                if ($tick -ge 180 -and $tick % 15 -eq 0 -and -not (Test-MvlGuestToolsRunning $state)) {
                    throw 'The guest tools have not started after an hour. Check installation progress and the tools step on the guest console.'
                }
                if ($tick % 15 -eq 0) {
                    $p = Join-Path $shots ('install-{0:D3}.png' -f ($tick / 15))
                    if (Invoke-MvlBackend $state Screenshot @{ Path = $p }) { Write-MvlPhase "Still installing ($([int]($tick / 3)) min); guest view saved to $p" }
                }
            } | Out-Null
            $decoded = [Text.Encoding]::UTF8.GetString([Convert]::FromBase64String($box.advert))
            $parts = $decoded.Split('|')
            if ($parts.Count -ne 2 -or $parts[0] -ne [string]$state.jobId) { throw 'The guest key belongs to another provisioning job; stopping without sending the password.' }
        }
        if (-not $AuthenticatedResumeKey -and $state.PSObject.Properties['recoveryVmUuid']) {
            $originalHandoff = Get-MvlAuthenticatedServerHandoff $state ([guid]$state.jobId) $dir
            $parts = @([string]$state.jobId, $originalHandoff.key)
        }
        Write-MvlPhase 'Step 2 of 4: Windows Server is installed and asked for its recovery password; sending it sealed to the one-time key of this guest.' ok
        $packet = Protect-MvlServerCredential -JobId ([guid]$state.jobId) -PublicModulus $parts[1] -Credential $RecoveryPassword
        Invoke-MvlBackend $state WriteVar @{ Var = $credentialVar; Value = $packet }

        Write-MvlPhase 'Step 3 of 4: setting the fixed network address and promoting to a domain controller.'
        Wait-MvlCondition -TimeoutMinutes 45 -IntervalSeconds 10 -Waiting 'domain controller promotion' -Condition {
            $status = if ($AuthenticatedResumeKey) { Read-MvlRecoveryStage $state $RecoveryAttemptPath } else { Read-MvlServerStatus $state }
            if ($status -and [string]$status.phase -ne $box.phase) {
                $box.phase = [string]$status.phase
                $text = switch ($box.phase) {
                    'configuring-network' { "Setting the guest address to $($state.address)/$($state.prefixLength)." }
                    'promoting' { "Installing Active Directory Domain Services and creating the forest $($state.domainName)." }
                    'awaiting-reboot' { 'Promotion finished; the guest needs a restart.' }
                    'promotion-failed' { 'Promotion failed inside the guest.' }
                    default { "Guest phase: $($box.phase)" }
                }
                Write-MvlPhase $text $(if ($box.phase -eq 'promotion-failed') { 'fail' } else { 'info' })
            }
            $box.phase -in @('awaiting-reboot', 'promotion-failed')
        } | Out-Null
        Invoke-MvlBackend $state WriteVar @{ Var = $credentialVar; Value = '' }
        if ($box.phase -eq 'promotion-failed') {
            throw 'Domain controller promotion failed inside the guest. Its log is C:\Windows\debug\dcpromo.log on the guest.'
        }

        Write-MvlPhase 'Step 4 of 4: restarting the new domain controller and waiting for its own check of DNS, SYSVOL and NETLOGON.'
        Restart-MvlServerGuest $state
        Wait-MvlCondition -TimeoutMinutes 30 -IntervalSeconds 15 -Waiting 'the domain controller self-check' -Condition {
            $status = if ($AuthenticatedResumeKey) { Read-MvlRecoveryStage $state $RecoveryAttemptPath -AfterRestart } else { Read-MvlServerStatus $state }
            if ($status -and $status.phase -in @('verified', 'verification-failed')) { $box.final = $status; return $true }
            return $false
        } | Out-Null
        $final = $box.final
        if ($final.phase -ne 'verified') { throw 'The domain controller restarted but its own check of DNS, SYSVOL and NETLOGON did not pass within ten minutes.' }
        Write-MvlPhase "Verified: $($final.evidence.domainController) serves $($final.evidence.domain) with DNS, SYSVOL and NETLOGON." ok

        Invoke-MvlBackend $state Stop @{ Hard = $false }
        Wait-MvlCondition -TimeoutMinutes 10 -IntervalSeconds 10 -Waiting 'shutdown for the baseline' -Condition { (Invoke-MvlBackend $state Power) -eq 'off' } | Out-Null
        Invoke-MvlBackend $state Detach
        $seedIso = Join-Path $dir 'seed.iso'
        if (Test-Path -LiteralPath $seedIso) { Remove-Item -LiteralPath $seedIso -Force }
        Write-MvlPhase 'Seed image removed; installation media detached.' ok
        Invoke-MvlBackend $state Snapshot @{ Snapshot = $script:MvlBaseline }
        $state.baseline = [pscustomobject]@{ name = $script:MvlBaseline; takenUtc = (Get-Date).ToUniversalTime().ToString('o') }
        $state.forest = [pscustomobject]@{
            domain = [string]$final.evidence.domain; netbios = [string]$final.evidence.netbios
            domainController = [string]$final.evidence.domainController; verifiedAtUtc = [string]$final.evidence.verifiedAtUtc
        }
        $state.provisioning = [pscustomobject]@{ minutes = [math]::Round(((Get-Date) - $started).TotalMinutes, 1) }
        $state.status = 'ready'
        Save-MvlState $state
        Write-MvlPhase "Domain controller '$Name' for $($state.domainName) is ready with clean baseline '$($script:MvlBaseline)' after $($state.provisioning.minutes) minutes. Sign in as $($state.netbiosName)\Administrator." ok
        return $state
    } catch {
        try { Invoke-MvlBackend $state WriteVar @{ Var = $credentialVar; Value = '' } } catch { }
        $state.status = 'failed'
        $state | Add-Member -NotePropertyName error -NotePropertyValue $_.Exception.Message -Force
        Save-MvlState $state
        try { Invoke-MvlBackend $state Screenshot @{ Path = (Join-Path $dir $(if ($AuthenticatedResumeKey) { 'resume-failure-' + [guid]::NewGuid().ToString('N') + '.png' } else { 'failure.png' })) } | Out-Null } catch { }
        throw
    }
}

function New-MvlDomainController {
    <#
      One call for the whole guided flow: media (the official evaluation download, or a chosen ISO),
      the edition, the network address, the Server machine and its promotion to the first domain
      controller of a new forest named by the person.
    #>
    param(
        [Parameter(Mandatory)][string]$Name,
        [Parameter(Mandatory)][string]$DomainName,
        [string]$NetbiosName,
        [string]$ComputerName = 'DC01',
        [string]$Address,
        [ValidateRange(16, 30)][int]$PrefixLength = 24,
        [string]$IsoPath,
        [int]$ImageIndex = 0,
        [ValidateSet('desktop', 'core')][string]$Edition = 'desktop',
        [ValidateSet('auto', 'vmware', 'virtualbox')][string]$Hypervisor = 'auto',
        [string]$AdministratorPassword,
        [switch]$RandomPassword,
        [switch]$Golden,
        [ValidateSet('configmgr', 'exchange')][string]$GoldenKind = 'configmgr'
    )
    Test-MvlName $Name
    if (Test-Path -LiteralPath (Join-Path (Get-MvlVmDir $Name) 'vm.json')) { throw "A lab machine named '$Name' already exists." }
    if ($Golden -and $IsoPath) { throw 'Choose either the golden image or your own ISO, not both.' }
    $DomainName = $DomainName.Trim().TrimEnd('.').ToLowerInvariant()
    $ComputerName = $ComputerName.ToUpperInvariant()
    if (-not $NetbiosName) { $NetbiosName = Get-MvlNetbiosSuggestion -DomainName $DomainName -ComputerName $ComputerName }
    $NetbiosName = $NetbiosName.ToUpperInvariant()
    . (Join-Path $script:MvlModuleRoot 'Guest\ServerForest.ps1')
    . (Join-Path $script:MvlModuleRoot 'Guest\ServerNetwork.ps1')
    Assert-MvlServerForestNames -ComputerName $ComputerName -DomainName $DomainName -NetbiosName $NetbiosName
    if (-not $AdministratorPassword) {
        if (-not $RandomPassword) { throw 'Give the Administrator password on standard input, or ask for a random one.' }
        $AdministratorPassword = New-MvlPassword
    }
    Assert-MvlServerPassword $AdministratorPassword

    $hv = Get-MvlHypervisor -Prefer $Hypervisor
    if (-not $Address) {
        $net = Get-MvlHostOnlyNetwork -Kind $hv.Kind
        $Address = $net.suggested
        $PrefixLength = $net.prefixLength
        Write-MvlPhase "The domain controller will use $Address/$PrefixLength on the host-only network (this PC is $($net.hostAddress))." ok
    }
    Assert-MvlServerAddress -Address $Address -PrefixLength $PrefixLength

    if ($Golden) {
        $image = Get-MvlGoldenServerImage -Kind $GoldenKind
        if (-not $image) { throw "The $(if ($GoldenKind -eq 'exchange') { 'Exchange' } else { 'Configuration Manager' }) golden image is not on this PC. Build and download it on the Media page first." }
        $recovery = ConvertTo-SecureString -String (New-MvlPassword) -AsPlainText -Force
        New-MvlServerMachine -Name $Name -ComputerName $ComputerName -GoldenDisk $image.path -GoldenBytes $image.bytes -MediaSha256 $image.sha256 `
            -DomainName $DomainName -NetbiosName $NetbiosName -Address $Address -PrefixLength $PrefixLength `
            -AdministratorPassword $AdministratorPassword -Hypervisor $hv.Kind | Out-Null
        $AdministratorPassword = $null
        Set-Content -LiteralPath (Join-Path (Get-MvlVmDir $Name) 'recovery-credential.dpapi') -Value (ConvertFrom-SecureString -SecureString $recovery) -Encoding ASCII
        try { return (Invoke-MvlServerProvisioning -Name $Name -RecoveryPassword $recovery -InstallTimeoutMinutes 45) } finally { $recovery.Dispose() }
    }
    Write-MvlPhase 'Getting the Windows Server 2025 installation media.'
    $media = if ($IsoPath) { Get-MvlServerMedia -IsoPath $IsoPath } else { Get-MvlMedia -Server }
    $editions = @($media.editions)
    if ($ImageIndex -le 0) {
        $wanted = if ($Edition -eq 'core') { 'Server Core' } else { 'Desktop Experience' }
        $pick = @($editions | Where-Object { $_.installation -eq $wanted } | Sort-Object { if ($_.edition -like '*Standard*') { 0 } else { 1 } }, { [int]$_.index }) | Select-Object -First 1
        if (-not $pick) { throw "The media has no $wanted edition of Windows Server 2025." }
        $ImageIndex = [int]$pick.index
    }
    $chosen = $editions | Where-Object { [int]$_.index -eq $ImageIndex } | Select-Object -First 1
    if (-not $chosen) { throw "Image $ImageIndex is not a supported Windows Server 2025 edition on this media." }
    Write-MvlPhase "Edition: $($chosen.name) (image $ImageIndex)." ok

    $recovery = ConvertTo-SecureString -String (New-MvlPassword) -AsPlainText -Force
    New-MvlServerMachine -Name $Name -ComputerName $ComputerName -IsoPath $media.path -MediaSha256 $media.sha256 -ImageIndex $ImageIndex `
        -DomainName $DomainName -NetbiosName $NetbiosName -Address $Address -PrefixLength $PrefixLength `
        -AdministratorPassword $AdministratorPassword -Hypervisor $hv.Kind | Out-Null
    $AdministratorPassword = $null
    # The recovery (DSRM) password is kept DPAPI-protected beside the machine for a later recovery boot.
    Set-Content -LiteralPath (Join-Path (Get-MvlVmDir $Name) 'recovery-credential.dpapi') -Value (ConvertFrom-SecureString -SecureString $recovery) -Encoding ASCII
    try {
        return (Invoke-MvlServerProvisioning -Name $Name -RecoveryPassword $recovery)
    } finally { $recovery.Dispose() }
}

function Get-MvlDomainControllerPlan {
    # Read-only preview for the guided flow: the names and address New-MvlDomainController would use.
    param(
        [Parameter(Mandatory)][string]$DomainName,
        [string]$ComputerName = 'DC01',
        [string]$NetbiosName,
        [ValidateSet('auto', 'vmware', 'virtualbox')][string]$Hypervisor = 'auto'
    )
    $DomainName = $DomainName.Trim().TrimEnd('.').ToLowerInvariant()
    $ComputerName = $ComputerName.ToUpperInvariant()
    if (-not $NetbiosName) { $NetbiosName = Get-MvlNetbiosSuggestion -DomainName $DomainName -ComputerName $ComputerName }
    . (Join-Path $script:MvlModuleRoot 'Guest\ServerForest.ps1')
    Assert-MvlServerForestNames -ComputerName $ComputerName -DomainName $DomainName -NetbiosName $NetbiosName.ToUpperInvariant()
    $hv = Get-MvlHypervisor -Prefer $Hypervisor -Quiet
    $net = $null; $netError = ''
    try { $net = Get-MvlHostOnlyNetwork -Kind $hv.Kind } catch { $netError = $_.Exception.Message }
    $serverMedia = Join-Path (Join-Path (Get-MvlHome) 'media') 'media-server-en-us.json'
    [pscustomobject]@{
        domain = $DomainName; netbios = $NetbiosName.ToUpperInvariant(); computer = $ComputerName
        signIn = "$($NetbiosName.ToUpperInvariant())\Administrator"; hypervisor = $hv.Kind
        address = $(if ($net) { $net.suggested } else { '' }); prefixLength = $(if ($net) { $net.prefixLength } else { 0 })
        hostAddress = $(if ($net) { $net.hostAddress } else { '' }); networkProblem = $netError
        mediaDownloaded = (Test-Path -LiteralPath $serverMedia)
        goldenReady = [bool](Get-MvlGoldenServerImage)
        goldenExchangeReady = [bool](Get-MvlGoldenServerImage -Kind exchange)
    }
}

function Get-MvlServerRecoveryStatus {
    param([Parameter(Mandatory)][string]$Name, [Parameter(Mandatory)][guid]$JobId)
    Test-MvlName $Name
    $state = Get-MvlState $Name
    if ($state.name -ne $Name -or $state.profile -ne 'server-forest' -or
        $state.hypervisor -ne 'virtualbox' -or $state.golden -ne $true -or
        $state.jobId -ne $JobId.ToString() -or $state.status -ne 'failed') {
        throw 'No matching failed VirtualBox golden server-forest job.'
    }
    if ($state.error -ne 'Timed out after 45 minutes waiting for the guest to ask for its recovery password.') {
        throw 'This job did not stop at the initial credential wait.'
    }
    $info = Invoke-MvlVbox @('showvminfo', (Get-MvlVboxName $state), '--machinereadable')
    $fields = @{}
    foreach ($line in ($info.StdOut -split '\r?\n')) {
        if ($line -match '^(CfgFile|macaddress1|VMState|UUID)="([^"]+)"$') { $fields[$Matches[1]] = $Matches[2] }
    }
    $dir = [IO.Path]::GetFullPath((Get-MvlVmDir $Name))
    $expected = [IO.Path]::GetFullPath($state.vmPath)
    if (-not $expected.StartsWith(($dir.TrimEnd('\') + '\'), [StringComparison]::OrdinalIgnoreCase) -or
        -not $fields.CfgFile -or [IO.Path]::GetFullPath($fields.CfgFile.Replace('\\','\')) -ne $expected -or
        $fields.macaddress1 -ne $state.macAddress) { throw 'VirtualBox registration does not match the saved job.' }
    if ($fields.VMState -notin @('saved','poweroff','running')) { throw 'The guest is in an unsupported or transitional power state.' }
    $enrolled = $state.PSObject.Properties['recoveryVmUuid'] -and $fields.UUID -and $fields.UUID -eq $state.recoveryVmUuid
    [pscustomobject]@{
        name = $Name
        jobId = $JobId.ToString()
        stage = 'initial-credential-wait'
        guestState = $fields.VMState
        credentialFilePresent = Test-Path -LiteralPath (Join-Path $dir 'recovery-credential.dpapi') -PathType Leaf
        canResume = [bool]($enrolled -and $fields.VMState -eq 'running' -and (Test-Path -LiteralPath (Join-Path $dir 'recovery-credential.dpapi') -PathType Leaf))
        reason = if (-not $enrolled) { 'This job has no matching recovery enrollment.' } elseif ($fields.VMState -ne 'running') { 'Start the owned guest before retrying.' } else { 'An authenticated challenge is required before resuming.' }
    }
}

function Test-MvlServerRecoveryReceipt {
    param($Proof, [guid]$JobId, [string]$Nonce, [long]$Expires)
    $now = [DateTimeOffset]::UtcNow.ToUnixTimeSeconds()
    return $Proof.job -ceq $JobId.ToString() -and $Proof.nonce -ceq $Nonce -and
        $Proof.expires -eq $Expires -and $now -lt $Expires -and $Expires -le $now + 120 -and
        $Proof.modulus -cmatch '\A[A-Za-z0-9+/]{342}==\z'
}

function Get-MvlAuthenticatedServerHandoff {
    param($State, [guid]$JobId, [string]$Dir)
    $nonce = [guid]::NewGuid().ToString('N')
    $attempt = New-Item -ItemType Directory -Path (Join-Path $dir "provisioning/recovery-$nonce") -ErrorAction Stop
    Copy-Item -LiteralPath (Join-Path $dir 'vm.json') -Destination (Join-Path $attempt.FullName 'prior-state.json') -ErrorAction Stop
    $request = Join-Path $attempt.FullName 'request.json'
    $receipt = Join-Path $attempt.FullName 'receipt.json'
    $expires = [DateTimeOffset]::UtcNow.AddSeconds(90).ToUnixTimeSeconds()
    @{job=$JobId.ToString(); nonce=$nonce; expires=$expires} | ConvertTo-Json -Compress | Set-Content -LiteralPath $request -Encoding ASCII
    $guestDir = 'C:\ProgramData\MaterialVmLabs\Server'
    Copy-MvlVboxToGuest $state $request "$guestDir\recovery-request.json" -TimeoutSeconds 10
    $authenticatedKey = $null
    while ([DateTimeOffset]::UtcNow.ToUnixTimeSeconds() -lt $expires) {
        try {
            Copy-MvlVboxFromGuest $state "$guestDir\recovery-public.json" $receipt -TimeoutSeconds 5
            if ((Get-Item -LiteralPath $receipt).Length -gt 2048) { throw 'Invalid recovery receipt size.' }
            $proof = Get-Content -LiteralPath $receipt -Raw | ConvertFrom-Json
            if (Test-MvlServerRecoveryReceipt $proof $JobId $nonce $expires) {
                $authenticatedKey = $proof.modulus
                break
            }
        } catch { } # A newly started guest may still be writing its public receipt.
        Start-Sleep -Seconds 2
    }
    if (-not $authenticatedKey -or [DateTimeOffset]::UtcNow.ToUnixTimeSeconds() -ge $expires) { throw 'The registered guest did not authenticate a fresh recovery receipt in time.' }
    return @{key=$authenticatedKey; path=$attempt.FullName}
}

function Resume-MvlServerForest {
    param([Parameter(Mandatory)][string]$Name, [Parameter(Mandatory)][guid]$JobId)
    Test-MvlName $Name
    $dir = Get-MvlVmDir $Name
    $lock = [IO.File]::Open((Join-Path $dir 'recovery.lock'), 'OpenOrCreate', 'ReadWrite', 'None')
    $credential = $null
    try {
        $status = Get-MvlServerRecoveryStatus $Name $JobId
        if (-not $status.canResume) { throw $status.reason }
        $state = Get-MvlState $Name
        $credential = Get-Content -LiteralPath (Join-Path $dir 'recovery-credential.dpapi') -Raw | ForEach-Object { ConvertTo-SecureString $_.Trim() -ErrorAction Stop }
        $handoff = Get-MvlAuthenticatedServerHandoff $state $JobId $dir
        if (-not (Get-MvlServerRecoveryStatus $Name $JobId).canResume) { throw 'The registered job changed during recovery authentication.' }
        return Invoke-MvlServerProvisioning -Name $Name -RecoveryPassword $credential -AuthenticatedResumeKey $handoff.key -RecoveryAttemptPath $handoff.path
    } finally {
        if ($credential) { $credential.Dispose() }
        $lock.Dispose()
    }
}
