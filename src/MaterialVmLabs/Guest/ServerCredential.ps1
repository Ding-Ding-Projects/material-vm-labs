Set-StrictMode -Version 2.0

# The caller must obtain the public key directly from the hypervisor channel for
# the owned guest. The private key is ephemeral and stays inside that guest.
function Export-MvlServerCredentialKey {
    param([Parameter(Mandatory)][Security.Cryptography.RSA]$Key, [switch]$DomainOperation)
    $public = $Key.ExportParameters($false)
    $keyBytes = if ($DomainOperation) { 384 } else { 256 }
    if ($public.Modulus.Length -ne $keyBytes -or [Convert]::ToBase64String($public.Exponent) -cne 'AQAB') {
        throw 'Invalid guest credential public key size or exponent.'
    }
    return [Convert]::ToBase64String($public.Modulus)
}

function Protect-MvlServerCredential {
    param(
        [Parameter(Mandatory)][guid]$JobId,
        [Parameter(Mandatory)][string]$PublicModulus,
        [Parameter(Mandatory)][securestring]$Credential,
        [switch]$DomainOperation
    )
    $minimum = if ($DomainOperation) { 8 } else { 15 }
    $maximum = if ($DomainOperation) { 127 } else { 80 }
    $keyBytes = if ($DomainOperation) { 384 } else { 256 }
    if ($Credential.Length -lt $minimum -or $Credential.Length -gt $maximum) {
        throw "The guest credential must contain $minimum to $maximum UTF-16 code units."
    }
    if ($PublicModulus.Length -ne 4 * [Math]::Ceiling($keyBytes / 3)) { throw 'Invalid guest public key length.' }
    $parameters = [Security.Cryptography.RSAParameters]::new()
    $parameters.Modulus = [Convert]::FromBase64String($PublicModulus)
    if ($parameters.Modulus.Length -ne $keyBytes) { throw 'Invalid guest public key.' }
    $parameters.Exponent = [byte[]](1, 0, 1)

    $key = [Security.Cryptography.RSACng]::new()
    $buffer = [byte[]]::new(16 + 2 * $Credential.Length)
    $pointer = [IntPtr]::Zero
    try {
        $key.ImportParameters($parameters)
        $JobId.ToByteArray().CopyTo($buffer, 0)
        $pointer = [Runtime.InteropServices.Marshal]::SecureStringToGlobalAllocUnicode($Credential)
        [Runtime.InteropServices.Marshal]::Copy($pointer, $buffer, 16, 2 * $Credential.Length)
        $packet = $key.Encrypt($buffer, [Security.Cryptography.RSAEncryptionPadding]::OaepSHA256)
        return [Convert]::ToBase64String($packet)
    } finally {
        if ($pointer -ne [IntPtr]::Zero) { [Runtime.InteropServices.Marshal]::ZeroFreeGlobalAllocUnicode($pointer) }
        [Array]::Clear($buffer, 0, $buffer.Length)
        $key.Dispose()
    }
}

function Unprotect-MvlServerCredential {
    param(
        [Parameter(Mandatory)][guid]$JobId,
        [Parameter(Mandatory)][Security.Cryptography.RSA]$Key,
        [Parameter(Mandatory)][string]$Packet,
        [switch]$DomainOperation
    )
    $minimum = if ($DomainOperation) { 32 } else { 46 }
    $maximum = if ($DomainOperation) { 270 } else { 176 }
    $keyBytes = if ($DomainOperation) { 384 } else { 256 }
    if ($Packet.Length -ne 4 * [Math]::Ceiling($keyBytes / 3)) { throw 'Invalid guest credential packet length.' }
    $ciphertext = [Convert]::FromBase64String($Packet)
    if ($ciphertext.Length -ne $keyBytes) { throw 'Invalid guest credential packet.' }
    $buffer = $Key.Decrypt($ciphertext, [Security.Cryptography.RSAEncryptionPadding]::OaepSHA256)
    $credential = [Security.SecureString]::new()
    try {
        if ($buffer.Length -lt $minimum -or $buffer.Length -gt $maximum -or $buffer.Length % 2) {
            throw 'The Server credential packet contains an invalid password length.'
        }
        $receivedJob = [guid]::new([byte[]]($buffer[0..15]))
        if ($receivedJob -ne $JobId) { throw 'The Server credential packet belongs to another provisioning job.' }
        for ($offset = 16; $offset -lt $buffer.Length; $offset += 2) {
            $character = [char][BitConverter]::ToUInt16($buffer, $offset)
            if ($character -eq [char]0) { throw 'The Server credential contains an unsupported null character.' }
            $credential.AppendChar($character)
        }
        $credential.MakeReadOnly()
        return $credential
    } catch {
        $credential.Dispose()
        throw
    } finally { [Array]::Clear($buffer, 0, $buffer.Length) }
}
