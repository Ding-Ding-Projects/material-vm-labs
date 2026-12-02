# Return the local continuation code only when the current process can proceed.
# A relaunched entrypoint owns the build and its exit code is final for the original caller.
$ErrorActionPreference = 'Stop'
$identity = [Security.Principal.WindowsIdentity]::GetCurrent()
$principal = [Security.Principal.WindowsPrincipal]::new($identity)
if ($principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { exit -221 }
if ($env:MVL_BUILD_SILENT -eq '1') {
    Write-Host 'Silent build: continuing without elevation. Any dependency requiring elevation will report that explicitly.'
    exit -221
}

Write-Host 'Requesting native elevation before building or installing build dependencies.'
try {
    $launch = @{ FilePath = $env:MVL_BUILD_ENTRYPOINT; Verb = 'RunAs'; Wait = $true; PassThru = $true }
    if ($env:MVL_BUILD_RUN -eq '1') { $launch.ArgumentList = '--run' }
    $process = Start-Process @launch
    exit $process.ExitCode
} catch {
    $failure = $_.Exception
    while ($failure.InnerException) { $failure = $failure.InnerException }
    if ($failure -is [ComponentModel.Win32Exception] -and $failure.NativeErrorCode -eq 1223) {
        Write-Host 'Build cancelled: the native elevation prompt was declined.'
        exit 1223
    }
    Write-Host "Unable to start the elevated build: $($failure.Message)"
    exit 1
}
