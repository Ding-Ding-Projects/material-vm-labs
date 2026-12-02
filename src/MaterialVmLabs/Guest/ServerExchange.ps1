$ErrorActionPreference = 'Stop'
Set-StrictMode -Version 2.0
. (Join-Path $PSScriptRoot 'ServerCredential.ps1')
. (Join-Path $PSScriptRoot 'ServerChannel.ps1')

if (-not [Security.Principal.WindowsIdentity]::GetCurrent().IsSystem) {
    throw 'The Server credential exchange requires the guest setup account.'
}
$config = Get-Content -LiteralPath (Join-Path $PSScriptRoot 'server.json') -Raw | ConvertFrom-Json
$channel = @{ Hypervisor = $config.hypervisor }
$job = [guid]$config.jobId
$key = [Security.Cryptography.RSACng]::new(2048)
$credential = $null
$challengePath = Join-Path $PSScriptRoot 'recovery-request.json'
$receiptPath = Join-Path $PSScriptRoot 'recovery-public.json'
$answered = $null
# A transcript makes a failure inside the guest readable. It never holds the password: the password
# exists only as a SecureString and is never written out.
Start-Transcript -LiteralPath (Join-Path $PSScriptRoot 'server-exchange.log') -Append | Out-Null
try {
    $public = Export-MvlServerCredentialKey $key
    $advertisement = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes("$job|${public}"))
    $deadline = [DateTime]::UtcNow.AddMinutes(20)
    do {
        # The host writes this public challenge through authenticated Guest Additions.
        # ServerStage restricts this entire directory to SYSTEM and Administrators.
        if ($config.hypervisor -eq 'virtualbox' -and (Test-Path -LiteralPath $challengePath -PathType Leaf)) {
            try {
                $request = Get-Content -LiteralPath $challengePath -Raw | ConvertFrom-Json
                $now = [DateTimeOffset]::UtcNow.ToUnixTimeSeconds()
                if ($request.job -ceq $job.ToString() -and $request.nonce -cmatch '\A[0-9a-f]{32}\z' -and
                    $request.nonce -cne $answered -and $request.expires -gt $now -and $request.expires -le $now + 120) {
                    $response = @{job=$job.ToString(); nonce=$request.nonce; expires=$request.expires; modulus=$public}
                    [IO.File]::WriteAllText($receiptPath, ($response | ConvertTo-Json -Compress))
                    $answered = $request.nonce
                }
            } catch { } # A transfer in progress is retried on the next poll.
        }
        if (Invoke-MvlServerChannel @channel -Operation set -Field PublicKey -Value $advertisement) {
            $packet = Invoke-MvlServerChannel @channel -Operation get -Field Credential
            if ($packet) {
                try { $credential = Unprotect-MvlServerCredential -JobId $job -Key $key -Packet $packet }
                catch [Security.Cryptography.CryptographicException] { }
                if ($credential) { break }
            }
        }
        Start-Sleep -Seconds 3
    } while ([DateTime]::UtcNow -lt $deadline)
    if (-not $credential) { throw 'Timed out waiting for the protected DSRM credential.' }
    'Recovery password received; starting provisioning.'
    & (Join-Path $PSScriptRoot 'ServerProvision.ps1') -RecoveryPassword $credential
    'Provisioning step finished.'
} catch {
    "Credential exchange or provisioning failed: $($_.Exception.Message)"
    throw
} finally {
    $key.Dispose()
    if ($credential) { $credential.Dispose() }
    Stop-Transcript | Out-Null
    # Last action: this task has done its one job. A retry at the next boot would only meet the receipt.
    Unregister-ScheduledTask -TaskName 'MaterialVmLabs-ServerExchange' -Confirm:$false -ErrorAction SilentlyContinue
}
