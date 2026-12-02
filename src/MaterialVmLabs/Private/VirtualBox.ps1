Set-StrictMode -Version 2.0

# VirtualBox backend: the automatic fallback. Presents a real virtual TPM 2.0 and UEFI
# Secure Boot with Microsoft keys, so no setup requirement waiver is ever needed here.

function Invoke-MvlVbox {
    param([string[]]$Arguments, [switch]$AllowFailure, [scriptblock]$OnStarted, [scriptblock]$Watch, [int]$TimeoutSeconds = 0, [int]$WatchSeconds = 2)
    $hv = Find-MvlVirtualBox
    return Invoke-MvlNative -FilePath $hv.VBoxManage -ArgumentList $Arguments -AllowFailure:$AllowFailure -Display 'VBoxManage' -OnStarted $OnStarted -Watch $Watch -WatchSeconds $WatchSeconds -TimeoutSeconds $TimeoutSeconds
}
function Get-MvlVboxName { param($State) return "mvl-$($State.name)" }

function Close-MvlVboxOwnedDisk {
    param([Parameter(Mandatory)][string]$Path)
    $media = Invoke-MvlVbox @('list', 'hdds')
    if ($media.StdOut -match ('(?im)^Location:[ \t]*' + [regex]::Escape($Path) + '[ \t]*\r?$')) {
        Invoke-MvlVbox @('closemedium', 'disk', $Path) | Out-Null
    }
}

function New-MvlVboxGoldenDisk {
    param($State, $Hv, [IO.Stream]$Source, [string]$FileName)
    $dir = Get-MvlVmDir $State.name
    $disk = Join-Path $dir 'disk.vdi'
    $owned = Get-MvlState $State.name
    $folder = Get-Item -LiteralPath $dir -Force
    $parent = $folder.Parent
    while ($parent) {
        if ($parent.Attributes -band [IO.FileAttributes]::ReparsePoint) { throw 'The golden disk destination has a redirected ancestor.' }
        $parent = $parent.Parent
    }
    if (($folder.Attributes -band [IO.FileAttributes]::ReparsePoint) -or
        $owned.status -ne 'creating' -or $owned.jobId -ne $State.jobId -or
        (Get-Item -LiteralPath $Disk -Force -ErrorAction SilentlyContinue)) {
        throw 'The VirtualBox golden disk destination is not a fresh, owned machine folder.'
    }
    if ($FileName -notmatch '\Agolden-(configmgr|exchange)\.vmdk\z') { throw 'The golden source has an unexpected file name.' }
    $signature = Get-AuthenticodeSignature -LiteralPath $Hv.VBoxManage
    if ($signature.Status -ne 'Valid' -or -not $signature.SignerCertificate -or
        $signature.SignerCertificate.Subject -notmatch 'O="?Oracle (America, Inc\.|Corporation)"?(?:,|$)') {
        throw 'The VirtualBox disk converter does not have a valid Oracle signature.'
    }

    # VBoxManage registers a file it clones. Only give it a private copy so the
    # downloaded image never enters the VirtualBox media registry.
    $stage = Join-Path $dir ('.golden-clone-' + [guid]::NewGuid().ToString('N'))
    New-Item -ItemType Directory -Path $stage -ErrorAction Stop | Out-Null
    $copy = Join-Path $stage $FileName
    try {
        try {
            $output = [IO.File]::Open($copy, 'CreateNew', 'Write', 'None')
            try { $Source.Position = 0; $Source.CopyTo($output) } finally { $output.Dispose() }
            if ((Get-Item -LiteralPath $copy).Length -ne $Source.Length) { throw 'The staged golden image is incomplete.' }
            Invoke-MvlVbox @('clonemedium', $copy, $Disk, 'disk', '--format', 'VDI') | Out-Null
            if (-not (Test-Path -LiteralPath $Disk -PathType Leaf) -or (Get-Item -LiteralPath $Disk).Length -le 0) {
                throw 'VirtualBox did not create the golden disk.'
            }
            $info = Invoke-MvlVbox @('showmediuminfo', 'disk', $Disk)
            $capacity = [int]$State.diskGB * 1024
            if ($info.StdOut -notmatch '(?m)^State:[ \t]*created[ \t]*\r?$' -or
                $info.StdOut -notmatch '(?m)^Storage format:[ \t]*VDI[ \t]*\r?$' -or
                $info.StdOut -notmatch '(?m)^Parent UUID:[ \t]*base[ \t]*\r?$' -or
                $info.StdOut -notmatch "(?m)^Capacity:[ \t]*$capacity MBytes[ \t]*\r?$") {
                throw 'The cloned disk is not a standalone VDI with the expected capacity.'
            }
        } finally {
            Close-MvlVboxOwnedDisk $copy
            if (Test-Path -LiteralPath $copy) { Remove-Item -LiteralPath $copy -Force -ErrorAction Stop }
            [IO.Directory]::Delete($stage)
        }
    } catch {
        # The destination did not exist before this operation. Never remove a
        # registered medium file until VirtualBox releases its registration.
        Close-MvlVboxOwnedDisk $Disk
        if (Test-Path -LiteralPath $Disk) { Remove-Item -LiteralPath $Disk -Force -ErrorAction Stop }
        throw
    }
}

function New-MvlVboxVm {
    param([Parameter(Mandatory)]$State, [string]$InstallIso, [Parameter(Mandatory)][string]$SeedIso,
          [IO.Stream]$GoldenSource, [string]$GoldenFileName)
    $hv = Find-MvlVirtualBox
    $dir = Get-MvlVmDir $State.name
    $vm = Get-MvlVboxName $State
    $disk = Join-Path $dir 'disk.vdi'
    if ($GoldenSource) {
        if ($InstallIso) { throw 'A generalized golden disk cannot be used with an installation disc.' }
        New-MvlVboxGoldenDisk -State $State -Hv $hv -Source $GoldenSource -FileName $GoldenFileName
    } elseif (-not $InstallIso) { throw 'An installation disc or a golden image is needed.' }
    $osType = if ($State.PSObject.Properties['profile'] -and $State.profile -eq 'server-forest') { 'Windows2025_64' } else { 'Windows11_64' }
    Invoke-MvlVbox @('createvm', '--name', $vm, '--ostype', $osType, '--basefolder', $dir, '--register') | Out-Null
    $nic = Get-MvlVboxNicArgs $State.network
    if ($State.PSObject.Properties['macAddress']) { $nic += @('--macaddress1', $State.macAddress) }
    Invoke-MvlVbox (@('modifyvm', $vm, '--firmware', 'efi', '--tpm-type', '2.0', '--memory', "$($State.memoryMB)", '--cpus', "$($State.cpus)",
            '--graphicscontroller', 'vboxsvga', '--vram', '128', '--audio-enabled', 'off', '--clipboard-mode', 'disabled', '--drag-and-drop', 'disabled',
            '--usb-ohci', 'off', '--usb-ehci', 'off', '--usb-xhci', 'off') + $nic) | Out-Null
    # DVD first, then disk, no network boot: the default order tries the network first and
    # reaches the CD prompt only after a long wait (seen 2026-11-17).
    $boot = if ($GoldenSource) { @('disk', 'none') } else { @('dvd', 'disk') }
    Invoke-MvlVbox @('modifyvm', $vm, '--boot1', $boot[0], '--boot2', $boot[1], '--boot3', 'none', '--boot4', 'none') | Out-Null
    Invoke-MvlVbox @('modifynvram', $vm, 'inituefivarstore') | Out-Null
    Invoke-MvlVbox @('modifynvram', $vm, 'enrollmssignatures') | Out-Null
    Invoke-MvlVbox @('modifynvram', $vm, 'enrollorclpk') | Out-Null
    Invoke-MvlVbox @('modifynvram', $vm, 'secureboot', '--enable') | Out-Null
    if (-not $GoldenSource) {
        Invoke-MvlVbox @('createmedium', 'disk', '--filename', $disk, '--size', "$([int]$State.diskGB * 1024)", '--format', 'VDI') | Out-Null
    }
    Invoke-MvlVbox @('storagectl', $vm, '--name', 'SATA', '--add', 'sata', '--controller', 'IntelAhci', '--portcount', '4') | Out-Null
    Invoke-MvlVbox @('storageattach', $vm, '--storagectl', 'SATA', '--port', '0', '--device', '0', '--type', 'hdd', '--medium', $disk) | Out-Null
    $port = 1
    $optical = if ($GoldenSource) { @($SeedIso, $hv.ToolsIso) } else { @($InstallIso, $SeedIso, $hv.ToolsIso) }
    foreach ($iso in $optical) {
        Invoke-MvlVbox @('storageattach', $vm, '--storagectl', 'SATA', '--port', "$port", '--device', '0', '--type', 'dvddrive', '--medium', $iso) | Out-Null
        $port++
    }
    if ($State.PSObject.Properties['sharedFolder'] -and $State.sharedFolder) {
        # One folder shared with this PC; the guest sees \\VBOXSVR\<name>.
        Invoke-MvlVbox @('sharedfolder', 'add', $vm, '--name', $State.name, '--hostpath', $State.sharedFolder.hostPath, '--automount') | Out-Null
    }
    $vbox = Get-ChildItem -LiteralPath $dir -Recurse -Filter '*.vbox' | Select-Object -First 1
    return $vbox.FullName
}

function Set-MvlVboxMediaDetached {
    param([Parameter(Mandatory)]$State)
    $vm = Get-MvlVboxName $State
    foreach ($port in 1..3) { Invoke-MvlVbox @('storageattach', $vm, '--storagectl', 'SATA', '--port', "$port", '--device', '0', '--medium', 'none') -AllowFailure | Out-Null }
}

function Get-MvlVboxPower {
    param([Parameter(Mandatory)]$State)
    $r = Invoke-MvlVbox @('showvminfo', (Get-MvlVboxName $State), '--machinereadable') -AllowFailure
    if ($r.StdOut -match 'VMState="running"') { return 'running' }
    if ($r.StdOut -match 'VMState="(saved|paused)"') { return 'suspended' }
    return 'off'
}
function Start-MvlVboxVm { param($State, [scriptblock]$BootWatch) Invoke-MvlVbox @('startvm', (Get-MvlVboxName $State), '--type', 'headless') -Watch $BootWatch -WatchSeconds 1 | Out-Null }
function Stop-MvlVboxVm {
    param($State, [switch]$Hard)
    $action = if ($Hard) { 'poweroff' } else { 'acpipowerbutton' }
    Invoke-MvlVbox @('controlvm', (Get-MvlVboxName $State), $action) -AllowFailure | Out-Null
}
function New-MvlVboxSnapshot { param($State, [string]$Snapshot) Invoke-MvlVbox @('snapshot', (Get-MvlVboxName $State), 'take', $Snapshot) | Out-Null }
function Restore-MvlVboxSnapshot { param($State, [string]$Snapshot) Invoke-MvlVbox @('snapshot', (Get-MvlVboxName $State), 'restore', $Snapshot) | Out-Null }
function Remove-MvlVboxVm {
    param($State)
    if ((Get-MvlVboxPower $State) -eq 'running') { Stop-MvlVboxVm $State -Hard; Start-Sleep -Seconds 3 }
    Invoke-MvlVbox @('unregistervm', (Get-MvlVboxName $State), '--delete') -AllowFailure | Out-Null
}
function Read-MvlVboxGuestVar {
    param($State, [string]$Var)
    $r = Invoke-MvlVbox @('guestproperty', 'get', (Get-MvlVboxName $State), "/MVL/$Var") -AllowFailure
    if ($r.StdOut -match '^Value:\s*(.*)$') { return $Matches[1].Trim() }
    return ''
}
function Write-MvlVboxGuestVar {
    param($State, [string]$Var, [AllowEmptyString()][string]$Value)
    if ($Value) { Invoke-MvlVbox @('guestproperty', 'set', (Get-MvlVboxName $State), "/MVL/$Var", $Value, '--flags', 'TRANSIENT') | Out-Null }
    else { Invoke-MvlVbox @('guestproperty', 'delete', (Get-MvlVboxName $State), "/MVL/$Var") -AllowFailure | Out-Null }
}
function Send-MvlVboxBootKey { param($State) Invoke-MvlVbox @('controlvm', (Get-MvlVboxName $State), 'keyboardputscancode', '39', 'b9') -TimeoutSeconds 2 | Out-Null }
function Save-MvlVboxScreenshot {
    param($State, [string]$Path, [int]$TimeoutSeconds = 0)
    $r = Invoke-MvlVbox @('controlvm', (Get-MvlVboxName $State), 'screenshotpng', $Path) -AllowFailure -TimeoutSeconds $TimeoutSeconds
    return ($r.ExitCode -eq 0)
}
function Invoke-MvlVboxGuest {
    param($State, [string[]]$Arguments, [switch]$AllowFailure, [scriptblock]$Watch, [int]$TimeoutSeconds = 0)
    $pw = Unprotect-MvlSecret $State.name
    # VBoxManage reads at most 511 bytes and stops at the first ASCII control character.
    $utf8 = [Text.UTF8Encoding]::new($false, $true)
    if ($pw -match '[\x00-\x1f\x7f]' -or $utf8.GetByteCount($pw) -gt 510) {
        throw 'VirtualBox guest authentication requires a password of at most 510 UTF-8 bytes without ASCII control characters.'
    }
    $user = Get-MvlGuestSignIn $State
    $name = 'mvl-vbox-' + [guid]::NewGuid().ToString('N')
    $cred = @('--username', $user.name, '--passwordfile', "\\.\pipe\$name")
    if ($user.domain) { $cred += @('--domain', $user.domain) }
    $rest = @()
    if ($Arguments.Length -gt 1) { $rest = @($Arguments[1..($Arguments.Length - 1)]) }
    $all = @('guestcontrol', (Get-MvlVboxName $State), $Arguments[0]) + $cred + $rest
    $passwordInput = $utf8.GetBytes("$pw`n")
    try { return Invoke-MvlVboxWithPasswordPipe $all $name $passwordInput -AllowFailure:$AllowFailure -Watch $Watch -TimeoutSeconds $TimeoutSeconds }
    finally { [Array]::Clear($passwordInput, 0, $passwordInput.Length) }
}
function Copy-MvlVboxToGuest { param($State, [string]$HostPath, [string]$GuestPath, [int]$TimeoutSeconds = 0) Invoke-MvlVboxGuest $State @('copyto', $HostPath, $GuestPath) -TimeoutSeconds $TimeoutSeconds | Out-Null }
function Copy-MvlVboxFromGuest { param($State, [string]$GuestPath, [string]$HostPath, [int]$TimeoutSeconds = 0) Invoke-MvlVboxGuest $State @('copyfrom', $GuestPath, $HostPath) -TimeoutSeconds $TimeoutSeconds | Out-Null }
function Get-MvlVboxNicArgs {
    param([string]$Mode)
    switch ($Mode) {
        'hostonly' { return @('--nic1', 'hostonly', '--host-only-adapter1', 'VirtualBox Host-Only Ethernet Adapter') }
        'bridged' {
            # Bridge onto the host adapter that carries the default route.
            $route = Get-NetRoute -DestinationPrefix '0.0.0.0/0' -ErrorAction SilentlyContinue | Sort-Object RouteMetric | Select-Object -First 1
            $desc = if ($route) { (Get-NetAdapter -InterfaceIndex $route.InterfaceIndex).InterfaceDescription } else { '' }
            if (-not $desc) { throw 'No host adapter with a default route to bridge onto.' }
            return @('--nic1', 'bridged', '--bridge-adapter1', $desc)
        }
        default { return @('--nic1', 'nat') }
    }
}
function Set-MvlVboxNetwork { param($State, [string]$Mode) Invoke-MvlVbox (@('modifyvm', (Get-MvlVboxName $State)) + (Get-MvlVboxNicArgs $Mode)) | Out-Null }
function Get-MvlVboxNetwork {
    param($State)
    $r = Invoke-MvlVbox @('showvminfo', (Get-MvlVboxName $State), '--machinereadable') -AllowFailure
    if ($r.StdOut -match 'nic1="([^"]+)"') { return $Matches[1].ToLowerInvariant() -replace 'hostonly', 'hostonly' }
    return 'nat'
}
function Get-MvlVboxIp {
    param($State)
    $r = Invoke-MvlVbox @('guestproperty', 'get', (Get-MvlVboxName $State), '/VirtualBox/GuestInfo/Net/0/V4/IP') -AllowFailure
    if ($r.StdOut -match '^Value:\s*(\d{1,3}(\.\d{1,3}){3})') { return $Matches[1] }
    return ''
}
function New-MvlVboxGuestDir { param($State, [string]$GuestPath) Invoke-MvlVboxGuest $State @('mkdir', '--parents', $GuestPath) | Out-Null }
function Test-MvlVboxGuestFile {
    param($State, [string]$GuestPath, [int]$TimeoutSeconds = 0)
    $r = Invoke-MvlVboxGuest $State @('stat', $GuestPath) -AllowFailure -TimeoutSeconds $TimeoutSeconds
    return ($r.ExitCode -eq 0)
}
function Start-MvlVboxGuestProgram {
    param($State, [string]$Program, [string[]]$ProgramArgs, [switch]$NoWait, [switch]$Interactive, [scriptblock]$CredentialWatch, [int]$TimeoutSeconds = 0)
    # guestcontrol runs in the guest user's context; $Interactive is accepted for parity.
    $a = @('start')
    if (-not $NoWait) { $a = @('run', '--wait-stdout', '--wait-stderr') }
    if ($TimeoutSeconds -gt 0) { $a += @('--timeout', "$($TimeoutSeconds * 1000)") }
    $hostTimeout = if ($TimeoutSeconds -gt 0) { $TimeoutSeconds + 5 } else { 0 }
    return Invoke-MvlVboxGuest $State ($a + @('--exe', $Program, '--') + @($Program) + $ProgramArgs) -AllowFailure -Watch $CredentialWatch -TimeoutSeconds $hostTimeout
}
function Test-MvlVboxGuestReady {
    param($State)
    $r = Invoke-MvlVbox @('guestproperty', 'get', (Get-MvlVboxName $State), '/VirtualBox/GuestAdd/Version') -AllowFailure
    return ($r.StdOut -match '^Value:')
}
