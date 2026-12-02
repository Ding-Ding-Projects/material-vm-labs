Set-StrictMode -Version 2.0

function New-MvlVboxPasswordPipe {
    param([Parameter(Mandatory)][string]$Name)
    $security = [IO.Pipes.PipeSecurity]::new()
    $security.SetAccessRuleProtection($true, $false)
    $user = [Security.Principal.WindowsIdentity]::GetCurrent().User
    $network = [Security.Principal.SecurityIdentifier]::new('S-1-5-2')
    $security.AddAccessRule([IO.Pipes.PipeAccessRule]::new($network, 'FullControl', 'Deny'))
    $security.AddAccessRule([IO.Pipes.PipeAccessRule]::new($user, 'FullControl', 'Allow'))

    if ('IO.Pipes.NamedPipeServerStreamAcl' -as [type]) {
        return [IO.Pipes.NamedPipeServerStreamAcl]::Create($Name, 'Out', 1, 'Byte', 'Asynchronous', 0, 512, $security, 'None', 0)
    }
    return [IO.Pipes.NamedPipeServerStream]::new($Name, 'Out', 1, 'Byte', 'Asynchronous', 0, 512, $security, 'None')
}

function Invoke-MvlVboxWithPasswordPipe {
    param([string[]]$Arguments, [string]$Name, [byte[]]$CredentialBytes, [switch]$AllowFailure,
        [scriptblock]$Watch, [int]$TimeoutSeconds = 0)
    if ($CredentialBytes.Length -lt 1 -or $CredentialBytes.Length -gt 511) { throw 'Invalid VirtualBox credential pipe payload length.' }
    if (-not ('MaterialVmLabs.VboxPipeClient' -as [type])) {
        Add-Type -Namespace MaterialVmLabs -Name VboxPipeClient -MemberDefinition @'
[System.Runtime.InteropServices.DllImport("kernel32.dll", SetLastError = true)]
public static extern bool GetNamedPipeClientProcessId(Microsoft.Win32.SafeHandles.SafePipeHandle pipe, out uint processId);
'@ -ErrorAction Stop
    }
    $pipe = New-MvlVboxPasswordPipe $Name
    try {
        $connection = $pipe.WaitForConnectionAsync()
        $connectLimit = if ($TimeoutSeconds -gt 0) { [Math]::Min(5, $TimeoutSeconds) } else { 5 }
        $send = {
            param($readerProcess)
            try {
                $elapsed = [Diagnostics.Stopwatch]::StartNew()
                while (!$connection.IsCompleted -and !$readerProcess.HasExited -and $elapsed.Elapsed.TotalSeconds -lt $connectLimit) {
                    Start-Sleep -Milliseconds 25
                }
                # Keep the original exit code and diagnostics when VBoxManage rejects an operation early.
                if ($readerProcess.HasExited) { return }
                if (!$connection.IsCompleted) { throw 'VBoxManage did not open its credential pipe within the connection deadline.' }
                $connection.GetAwaiter().GetResult()
                [uint32]$clientId = 0
                if (![MaterialVmLabs.VboxPipeClient]::GetNamedPipeClientProcessId($pipe.SafePipeHandle, [ref]$clientId) -or $clientId -ne $readerProcess.Id) {
                    throw 'Could not authenticate VBoxManage as the credential pipe reader.'
                }
                try { $pipe.Write($CredentialBytes, 0, $CredentialBytes.Length) }
                catch [IO.IOException] {
                    if (!$readerProcess.HasExited) { throw 'VBoxManage disconnected before accepting the credential pipe input.' }
                }
            } finally { $pipe.Dispose() }
        }
        return Invoke-MvlVbox $Arguments -AllowFailure:$AllowFailure -OnStarted $send -Watch $Watch -TimeoutSeconds $TimeoutSeconds
    } finally { $pipe.Dispose() }
}
