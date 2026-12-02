$ErrorActionPreference = 'Stop'
. (Join-Path $PSScriptRoot '../src/MaterialVmLabs/Private/ServerMachine.ps1')
$job = [guid]::NewGuid()
$dir = Join-Path ([IO.Path]::GetTempPath()) ('mvl-recovery-' + $job)
$cfg = Join-Path $dir 'mvl-example.vbox'
$machine = [pscustomobject]@{name='example'; profile='server-forest'; jobId=$job.ToString(); status='failed'; hypervisor='virtualbox'; golden=$true; vmPath=$cfg; macAddress='080027123456'; error='Timed out after 45 minutes waiting for the guest to ask for its recovery password.'}
function Test-MvlName($Name) {}
function Get-MvlState($Name) { $machine }
function Get-MvlVmDir($Name) { $dir }
function Get-MvlVboxName($State) { 'mvl-example' }
function Invoke-MvlVbox($Arguments) {
    if (($Arguments -join ' ') -ne 'showvminfo mvl-example --machinereadable') { throw 'Unexpected hypervisor command.' }
    @{ StdOut = ('CfgFile="{0}"' -f $registration), 'macaddress1="080027123456"', ('VMState="{0}"' -f $power) -join [Environment]::NewLine }
}
function Assert-Rejection($Action, $Expected) {
    try { & $Action | Out-Null } catch { if ($_.Exception.Message -like $Expected) { return }; throw }
    throw 'Expected a rejection.'
}
$registration = $cfg
foreach ($power in 'saved','running','poweroff') {
    $status = Get-MvlServerRecoveryStatus -Name example -JobId $job
    if ($status.canResume -ne $false -or $status.guestState -ne $power -or $status.jobId -ne $job.ToString()) { throw 'Wrong recovery result.' }
}
Assert-Rejection { Get-MvlServerRecoveryStatus example ([guid]::NewGuid()) } 'No matching*'
$power = 'saving'
Assert-Rejection { Get-MvlServerRecoveryStatus example $job } '*transitional*'
$registration = "$cfg.wrong"
Assert-Rejection { Get-MvlServerRecoveryStatus example $job } '*registration*'
Write-Output 'Recovery inspection fixture passed, including 3 power states and 3 rejected identities/states.'

# Exercise the public recovery orchestration with local synthetic credentials and
# fixed-path fake guest transfers. No hypervisor or real credential is touched.
$machine | Add-Member recoveryVmUuid ([guid]::NewGuid().ToString())
$registration = $cfg
$power = 'running'
function Invoke-MvlVbox($Arguments) {
    if (($Arguments -join ' ') -ne 'showvminfo mvl-example --machinereadable') { throw 'Unexpected command.' }
    @{StdOut = ('CfgFile="{0}"' -f $cfg), 'macaddress1="080027123456"', 'VMState="running"', ('UUID="{0}"' -f $machine.recoveryVmUuid) -join [Environment]::NewLine}
}
function Copy-MvlVboxToGuest($State, $HostPath, $GuestPath, $TimeoutSeconds) {
    if ($GuestPath -ne 'C:\ProgramData\MaterialVmLabs\Server\recovery-request.json') { throw 'Unexpected guest path.' }
    $script:challenge = Get-Content -LiteralPath $HostPath -Raw | ConvertFrom-Json
}
function Copy-MvlVboxFromGuest($State, $GuestPath, $HostPath, $TimeoutSeconds) {
    if ($GuestPath -ne 'C:\ProgramData\MaterialVmLabs\Server\recovery-public.json') { throw 'Unexpected guest path.' }
    @{job=$script:challenge.job; nonce=$script:challenge.nonce; expires=$script:challenge.expires; modulus=[Convert]::ToBase64String([byte[]]::new(256))} |
        ConvertTo-Json -Compress | Set-Content -LiteralPath $HostPath
}
function Invoke-MvlServerProvisioning($Name, [securestring]$RecoveryPassword, $AuthenticatedResumeKey) {
    if (-not $RecoveryPassword -or -not $AuthenticatedResumeKey) { throw 'Missing authenticated resume inputs.' }
    return 'resumed'
}
New-Item -ItemType Directory -Path (Join-Path $dir 'provisioning') -Force | Out-Null
try {
    $machine | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $dir 'vm.json')
    ConvertTo-SecureString -AsPlainText 'synthetic test input' -Force | ConvertFrom-SecureString | Set-Content -LiteralPath (Join-Path $dir 'recovery-credential.dpapi')
    if ((Resume-MvlServerForest example $job) -ne 'resumed') { throw 'Authenticated handoff missing.' }
    $mutex = [IO.File]::Open((Join-Path $dir 'recovery.lock'),'OpenOrCreate','ReadWrite','None')
    try { Assert-Rejection { Resume-MvlServerForest example $job } '*used by another process*' } finally { $mutex.Dispose() }
    'Authenticated fixed-path handoff and simultaneous attempt rejection passed.'
} finally {
    if ([IO.Path]::GetFileName($dir) -eq "mvl-recovery-$job" -and (Split-Path -Parent $dir) -eq [IO.Path]::GetTempPath().TrimEnd('\')) {
        Remove-Item -LiteralPath $dir -Recurse -Force
    }
}
$expiry = [DateTimeOffset]::UtcNow.AddSeconds(60).ToUnixTimeSeconds()
$proof = @{ job=$job.ToString(); nonce='abc'; expires=$expiry; modulus=[Convert]::ToBase64String([byte[]]::new(256)) }
if (!(Test-MvlServerRecoveryReceipt $proof $job 'abc' $expiry)) { throw 'Valid proof rejected.' }
if ((Test-MvlServerRecoveryReceipt $proof $job 'changed' $expiry) -or
    (Test-MvlServerRecoveryReceipt $proof ([guid]::NewGuid()) 'abc' $expiry)) { throw 'Wrong nonce or job accepted.' }
$proof.expires = [DateTimeOffset]::UtcNow.AddMinutes(-1).ToUnixTimeSeconds()
if (Test-MvlServerRecoveryReceipt $proof $job 'abc' $proof.expires) { throw 'Expired proof accepted.' }
'Fresh, wrong-job, replayed nonce and expired proof checks passed.'
