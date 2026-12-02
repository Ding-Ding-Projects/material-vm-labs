Set-StrictMode -Version 2.0

. (Join-Path $PSScriptRoot 'ServerCredential.ps1')

function Receive-MvlDomainCredential {
    param([Parameter(Mandatory)][guid]$JobId)
    if ($JobId -eq [guid]::Empty) { throw 'No credential exchange job was provided.' }

    # The authenticated host file-copy channel reads the advert from a directory protected
    # by the guest OS. Unlike a public guest property, an ordinary guest user cannot replace it.
    $root = Join-Path $env:SystemRoot "System32\config\mvl-domain-$($JobId.ToString('N'))"
    $advert = "$root.key"
    $packet = "$root.packet"
    $key = [Security.Cryptography.RSACng]::new(3072)
    $ownsExchange = $false
    try {
        $stream = [IO.File]::Open($advert, [IO.FileMode]::CreateNew, [IO.FileAccess]::Write)
        $ownsExchange = $true
        try {
            $bytes = [Text.Encoding]::ASCII.GetBytes((Export-MvlServerCredentialKey -Key $key -DomainOperation))
            $stream.Write($bytes, 0, $bytes.Length)
        } finally { $stream.Dispose() }

        $deadline = [datetime]::UtcNow.AddMinutes(2)
        do {
            if ([IO.File]::Exists($packet)) {
                try { $ciphertext = [IO.File]::ReadAllText($packet) }
                catch [IO.IOException] { $ciphertext = '' }
                # The host may still be copying. RSA-3072 packets occupy exactly 512 ASCII bytes.
                if ($ciphertext -cmatch '\A[A-Za-z0-9+/]{512}\z') {
                    return Unprotect-MvlServerCredential -JobId $JobId -Key $key -Packet $ciphertext -DomainOperation
                }
            }
            Start-Sleep -Seconds 2
        } while ([datetime]::UtcNow -lt $deadline)
        throw 'Timed out waiting for the protected domain credential.'
    } finally {
        $key.Dispose()
        if ($ownsExchange) { Remove-Item -LiteralPath @($advert, $packet) -Force -ErrorAction SilentlyContinue }
    }
}
