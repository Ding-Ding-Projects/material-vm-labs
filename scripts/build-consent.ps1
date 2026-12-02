param(
    [Parameter(Mandatory)][ValidateSet('build', 'build-installer')][string]$EntryPoint,
    [switch]$CheckOnly,
    [ValidateSet(0, 1)][int]$RunAfter = 0
)

$ErrorActionPreference = 'Stop'
if ($CheckOnly) {
    try {
        $identity = [Security.Principal.WindowsIdentity]::GetCurrent()
        try {
            $principal = [Security.Principal.WindowsPrincipal]::new($identity)
            if ($principal.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)) { exit 0 }
        } finally { $identity.Dispose() }
        exit 1
    } catch {
        [Console]::Error.WriteLine('Could not determine the current build elevation state.')
        exit 2
    }
}

$root = Split-Path -Parent $PSScriptRoot
$start = @{
    FilePath = Join-Path $root "$EntryPoint.bat"
    WorkingDirectory = $root
    Verb = 'RunAs'
    Wait = $true
    PassThru = $true
    ErrorAction = 'Stop'
}
if ($EntryPoint -eq 'build' -and $RunAfter) { $start.ArgumentList = @('--run') }
Write-Host 'Requesting administrator approval. Cancelling the prompt stops this build.'
try {
    $process = Start-Process @start
    exit $process.ExitCode
} catch {
    $cause = $_.Exception
    while ($cause) {
        if ($cause -is [ComponentModel.Win32Exception] -and $cause.NativeErrorCode -eq 1223) {
            [Console]::Error.WriteLine('Administrator approval was cancelled. The build did not start.')
            exit 1223
        }
        $cause = $cause.InnerException
    }
    [Console]::Error.WriteLine("Could not start $EntryPoint.bat with administrator approval: $($_.Exception.Message)")
    exit 1
}
