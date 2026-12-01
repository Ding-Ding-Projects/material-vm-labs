Set-StrictMode -Version 2.0

# Golden images are built on a public GitHub-hosted runner and published only as ciphertext. This PC
# holds the one key that opens them: an RSA key pair made here, whose private half is sealed to this
# machine with Windows DPAPI and never leaves it. The runner only ever sees the public half, set as a
# repository secret through the GitHub CLI. Losing the key (a new PC, a reinstalled Windows) loses no
# data: the image is rebuilt from Microsoft's public downloads and encrypted to the new key.

$script:MvlGoldenEntropy = [Text.Encoding]::UTF8.GetBytes('MaterialVmLabs golden image key v1')

function Get-MvlNode {
    # The app sets MVL_NODE to its own runtime; otherwise the Node.js the setup scripts installed.
    if ($env:MVL_NODE -and (Test-Path -LiteralPath $env:MVL_NODE)) { return $env:MVL_NODE }
    $cmd = Get-Command node.exe -ErrorAction SilentlyContinue
    if ($cmd) { return $cmd.Source }
    throw 'Node.js was not found. Run download-dependencies.bat once, or start this from the Material VM Labs app.'
}

function Get-MvlGoldenKeyDir { return (Join-Path (Get-MvlHome) 'golden-key') }

function Get-MvlGoldenDir {
    # Where downloaded golden images live. MVL_GOLDEN_DIR moves them to a drive with more room.
    if ($env:MVL_GOLDEN_DIR) { $d = $env:MVL_GOLDEN_DIR } else { $d = Join-Path (Get-MvlHome) 'golden' }
    if (-not (Test-Path -LiteralPath $d)) { New-Item -ItemType Directory -Path $d -Force | Out-Null }
    return $d
}

function Invoke-MvlNodeScript {
    # Runs the golden image crypto script with an argument array and optional standard input; the input
    # (a private key) never appears in an argument, a file or a log.
    param([Parameter(Mandatory)][string[]]$Arguments, [string]$StandardInput, [string]$Script = 'golden-crypto.mjs')
    Add-Type -AssemblyName System.Security
    $psi = New-Object System.Diagnostics.ProcessStartInfo
    $psi.FileName = Get-MvlNode
    $script = Join-Path $script:MvlModuleRoot "Golden\$Script"
    $psi.Arguments = (@($script) + $Arguments | ForEach-Object { ConvertTo-MvlArgument $_ }) -join ' '
    $psi.UseShellExecute = $false; $psi.CreateNoWindow = $true
    $psi.RedirectStandardInput = $true; $psi.RedirectStandardOutput = $true; $psi.RedirectStandardError = $true
    if ($env:MVL_NODE) { $psi.EnvironmentVariables['ELECTRON_RUN_AS_NODE'] = '1' }
    $p = [Diagnostics.Process]::Start($psi)
    $out = $p.StandardOutput.ReadToEndAsync(); $err = $p.StandardError.ReadToEndAsync()
    if ($StandardInput) { $p.StandardInput.Write($StandardInput) }
    $p.StandardInput.Close()
    $p.WaitForExit()
    if ($p.ExitCode -ne 0) { throw ($err.Result.Trim() + ' ' + $out.Result.Trim()).Trim() }
    return $out.Result
}

function Get-MvlGoldenKey {
    # Returns this PC's golden image key (public half and its short id), making it on first use.
    $dir = Get-MvlGoldenKeyDir
    $pub = Join-Path $dir 'public.pem'; $sealed = Join-Path $dir 'private.dpapi'
    if (-not ((Test-Path -LiteralPath $pub) -and (Test-Path -LiteralPath $sealed))) {
        New-Item -ItemType Directory -Path $dir -Force | Out-Null
        Add-Type -AssemblyName System.Security
        $pair = Invoke-MvlNodeScript -Arguments @('keygen') | ConvertFrom-Json
        $bytes = [Text.Encoding]::UTF8.GetBytes($pair.privateKey)
        try {
            $blob = [Security.Cryptography.ProtectedData]::Protect($bytes, $script:MvlGoldenEntropy, [Security.Cryptography.DataProtectionScope]::LocalMachine)
            [IO.File]::WriteAllBytes($sealed, $blob)
        } finally { [Array]::Clear($bytes, 0, $bytes.Length); $pair.privateKey = $null }
        Set-Content -LiteralPath $pub -Value $pair.publicKey.Trim() -Encoding ASCII
        Write-MvlPhase "Made this PC's golden image key. Only this PC can open images built for it." ok
    }
    $pem = (Get-Content -LiteralPath $pub -Raw).Trim()
    $sha = [Security.Cryptography.SHA256]::Create()
    $id = (($sha.ComputeHash([Text.Encoding]::UTF8.GetBytes($pem)) | ForEach-Object { $_.ToString('x2') }) -join '').Substring(0, 16)
    return [pscustomobject]@{ keyId = $id; publicKey = $pem; publicKeyPath = $pub }
}

function Unprotect-MvlGoldenPrivateKey {
    Add-Type -AssemblyName System.Security
    $sealed = Join-Path (Get-MvlGoldenKeyDir) 'private.dpapi'
    if (-not (Test-Path -LiteralPath $sealed)) { throw 'This PC has no golden image key yet.' }
    try {
        $bytes = [Security.Cryptography.ProtectedData]::Unprotect([IO.File]::ReadAllBytes($sealed), $script:MvlGoldenEntropy, [Security.Cryptography.DataProtectionScope]::LocalMachine)
    } catch { throw 'The golden image key cannot be opened on this PC (it was sealed on another machine or Windows was reinstalled). Build a new image for this PC.' }
    try { return [Text.Encoding]::UTF8.GetString($bytes) } finally { [Array]::Clear($bytes, 0, $bytes.Length) }
}

function Unprotect-MvlGoldenImage {
    # Decrypts a downloaded golden image (its manifest and parts in one folder) into $Output.
    # -Gunzip writes the uncompressed image; -RemoveParts deletes each part once it is authenticated.
    # Returns the SHA-256 of what was written.
    param([Parameter(Mandatory)][string]$Manifest, [Parameter(Mandatory)][string]$Output, [switch]$SkipPartHashes, [switch]$Gunzip, [switch]$RemoveParts)
    $args2 = @('decrypt', $Manifest, $Output)
    if ($Gunzip) { $args2 += '--gunzip' }
    if ($RemoveParts) { $args2 += '--remove-parts' }
    if ($SkipPartHashes) {
        $args2 += '--skip-part-hashes'
        Write-MvlPhase 'Skipping the SHA-256 check of the downloaded parts, as set. Each part is still authenticated while it is decrypted.' warn
    }
    $text = Invoke-MvlNodeScript -Arguments $args2 -StandardInput (Unprotect-MvlGoldenPrivateKey)
    foreach ($l in ($text.Trim() -split "`n")) { if ($l.Trim()) { Write-MvlPhase $l.Trim() ok } }
    if ($text -match 'sha256 ([0-9a-f]{64})') { return $Matches[1] }
}
