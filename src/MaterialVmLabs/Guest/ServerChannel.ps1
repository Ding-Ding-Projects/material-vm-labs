Set-StrictMode -Version 2.0

function Invoke-MvlServerChannel {
    param(
        [Parameter(Mandatory)][ValidateSet('vmware', 'virtualbox')][string]$Hypervisor,
        [Parameter(Mandatory)][ValidateSet('get', 'set')][string]$Operation,
        [Parameter(Mandatory)][ValidateSet('PublicKey', 'Credential', 'Status')][string]$Field,
        [ValidatePattern('\A[A-Za-z0-9+/=]*\z')][string]$Value = '',
        # Tests only: a stand-in for rpctool.exe or VBoxControl.exe.
        [string]$ToolPath = ''
    )
    if ($Hypervisor -eq 'vmware') {
        $exe = if ($ToolPath) { $ToolPath } else { Join-Path $env:ProgramFiles 'VMware\VMware Tools\rpctool.exe' }
        if (-not (Test-Path -LiteralPath $exe)) { return }
        $arguments = @("info-$Operation guestinfo.mvl.server.$Field $Value".TrimEnd())
    } else {
        # Guest Additions 7.x put VBoxControl.exe in System32; older ones used their Program Files folder.
        $exe = if ($ToolPath) { $ToolPath } else {
            @((Join-Path $env:SystemRoot 'System32\VBoxControl.exe'), (Join-Path $env:ProgramFiles 'Oracle\VirtualBox Guest Additions\VBoxControl.exe')) |
                Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1
        }
        if (-not $exe) { return }
        $arguments = if ($Operation -eq 'set') { @('guestproperty', 'set', "/MVL/Server$Field", $Value) }
        else { @('guestproperty', 'get', "/MVL/Server$Field") }
    }
    # A value that is not there yet is normal: the tool says so on stderr and exits non-zero. Under the
    # caller's ErrorActionPreference = Stop, Windows PowerShell 5.1 turns that stderr line into a
    # terminating error, which killed the credential exchange on its first poll (seen 2026-11-30).
    # Errors are therefore only noted in this scope, and the exit code decides.
    $ErrorActionPreference = 'Continue'
    $output = @(& $exe @arguments 2>$null)
    if ($LASTEXITCODE -ne 0) { return }
    if ($Operation -eq 'set') { return $true }
    $valueText = ($output -join '').Trim() -replace '^Value:\s*', ''
    if ($valueText -cmatch '\A[A-Za-z0-9+/=]+\z') { return $valueText }
}
