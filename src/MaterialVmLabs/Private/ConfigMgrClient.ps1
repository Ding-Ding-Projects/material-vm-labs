Set-StrictMode -Version 2.0

function Invoke-MvlVboxConfigMgrClient {
    param([Parameter(Mandatory)]$Member, [Parameter(Mandatory)]$Controller, [Parameter(Mandatory)][string[]]$SiteArgs)

    $job = 'mvl-cm-' + [guid]::NewGuid().ToString('N')
    $guestStage = "C:\Windows\System32\config\$job"
    $hostStage = Join-Path ([IO.Path]::GetTempPath()) $job
    $hostSetup = Join-Path $hostStage 'ccmsetup.exe'
    $guestScript = "$guestStage\configmgr-client.ps1"
    $guestSetup = "$guestStage\ccmsetup.exe"
    # The role installer sets SMSInstallDir to this location on the recorded controller.
    $controllerSetup = 'C:\Program Files\Microsoft Configuration Manager\Client\ccmsetup.exe'
    $hostCreated = $false
    $guestCreated = $false
    try {
        $null = New-Item -ItemType Directory -Path $hostStage -ErrorAction Stop
        $hostCreated = $true
        Invoke-MvlBackend $Controller FromGuest @{ GuestPath = $controllerSetup; HostPath = $hostSetup; TimeoutSeconds = 120 }
        Invoke-MvlVboxGuest $Member @('mkdir', $guestStage) -TimeoutSeconds 30 | Out-Null
        $guestCreated = $true
        Invoke-MvlBackend $Member ToGuest @{ HostPath = $hostSetup; GuestPath = $guestSetup; TimeoutSeconds = 120 }
        Invoke-MvlBackend $Member ToGuest @{
            HostPath = (Join-Path $script:MvlModuleRoot 'Guest\configmgr-client.ps1'); GuestPath = $guestScript; TimeoutSeconds = 120
        }
        return Invoke-MvlBackend $Member Run @{
            Program = 'C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe'
            ProgramArgs = (@('-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', $guestScript, '-SiteBootstrap') + $SiteArgs)
        }
    } finally {
        if ($hostCreated) {
            try {
                Remove-Item -LiteralPath $hostSetup -Force -ErrorAction SilentlyContinue
                [IO.Directory]::Delete($hostStage)
            } catch { Write-MvlPhase "Could not remove local client staging folder $hostStage." warn }
        }
        if ($guestCreated) {
            try {
                Invoke-MvlVboxGuest $Member @('rm', '--force', $guestSetup, $guestScript) -TimeoutSeconds 30 -AllowFailure | Out-Null
                $removed = Invoke-MvlVboxGuest $Member @('rmdir', $guestStage) -TimeoutSeconds 30 -AllowFailure
                if ($removed.ExitCode -ne 0) { Write-MvlPhase "Could not remove client staging folder $guestStage on '$($Member.name)'." warn }
            } catch { Write-MvlPhase "Could not remove client staging folder $guestStage on '$($Member.name)'." warn }
        }
    }
}
