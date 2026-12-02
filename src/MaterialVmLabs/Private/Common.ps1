Set-StrictMode -Version 2.0

# Shared helpers: state root, phase logging, native process calls, per-VM state and
# DPAPI-protected guest credentials. Nothing here ever writes a credential in plain text.

$script:MvlModuleRoot = Split-Path -Parent $PSScriptRoot
$script:MvlRepoRoot = Split-Path -Parent (Split-Path -Parent $script:MvlModuleRoot)

function Get-MvlHome {
    if ($env:MVL_HOME) { $root = $env:MVL_HOME }
    else { $root = Join-Path $env:LOCALAPPDATA 'MaterialVmLabs' }
    foreach ($sub in @('', 'media', 'vms', 'runs')) {
        $p = Join-Path $root $sub
        if (-not (Test-Path -LiteralPath $p)) { New-Item -ItemType Directory -Path $p -Force | Out-Null }
    }
    return (Resolve-Path -LiteralPath $root).Path
}

function Write-MvlPhase {
    param([Parameter(Mandatory)][string]$Message, [ValidateSet('info', 'ok', 'warn', 'fail')][string]$Level = 'info')
    $stamp = (Get-Date).ToString('HH:mm:ss')
    $tag = @{ info = '[..]'; ok = '[ok]'; warn = '[!!]'; fail = '[xx]' }[$Level]
    $line = "$stamp $tag $Message"
    if ($Level -eq 'fail') { [Console]::Error.WriteLine($line) } else { Write-Host $line }
}

# curl exit codes that mean the connection dropped, stalled or never came up, as opposed to a real answer
# such as 404 (22) or a bad certificate. These are retried for as long as it takes.
$script:MvlCurlNetworkExitCodes = @(5, 6, 7, 16, 18, 28, 35, 52, 55, 56, 92)

function Test-MvlInternet {
    # True when a TCP connection to the host on port 443 opens within five seconds.
    param([Parameter(Mandatory)][string]$HostName)
    $client = New-Object Net.Sockets.TcpClient
    try { $task = $client.ConnectAsync($HostName, 443); return ($task.Wait(5000) -and $client.Connected) }
    catch { return $false }
    finally { $client.Close() }
}

function Save-MvlDownload {
    # Downloads a URL to a file and survives the network going away: Wi-Fi can drop and come back at any
    # time. A dropped or stalled transfer waits, with no deadline, until the host answers again and then
    # resumes from the bytes already on disk. Only a real error (404, refused, bad certificate) stops it.
    # A stall is "under 1 KB/s for two minutes", never a total time limit, so slow links still finish.
    param([Parameter(Mandatory)][string]$Url, [Parameter(Mandatory)][string]$Path, [string[]]$ExtraArgs = @())
    $curl = Join-Path $env:SystemRoot 'System32\curl.exe'
    $hostName = ([Uri]$Url).Host
    for ($try = 1; ; $try++) {
        $r = Invoke-MvlNative -FilePath $curl -ArgumentList (@('-fL', '--retry', '3', '--retry-connrefused', '--connect-timeout', '30', '--speed-limit', '1024', '--speed-time', '120', '-C', '-') + $ExtraArgs + @('-o', $Path, $Url)) -AllowFailure -Display 'curl'
        if ($r.ExitCode -eq 0) { return }
        if ($r.ExitCode -eq 33) {
            # The server will not resume this file; start it again from the beginning.
            Remove-Item -LiteralPath $Path -Force -ErrorAction SilentlyContinue; continue
        }
        if ($r.ExitCode -notin $script:MvlCurlNetworkExitCodes) { throw "Download of $Url failed (curl exit $($r.ExitCode)): $(($r.StdErr + ' ' + $r.StdOut).Trim())" }
        if (-not (Test-MvlInternet $hostName)) {
            Write-MvlPhase "The internet connection dropped while downloading from $hostName. Waiting for it to come back; the download resumes where it stopped." warn
            while (-not (Test-MvlInternet $hostName)) { Start-Sleep -Seconds 15 }
            Write-MvlPhase 'The connection is back; resuming the download.' ok
        } else {
            Write-MvlPhase "The download from $hostName was interrupted (curl exit $($r.ExitCode), try $try); resuming." warn
            Start-Sleep -Seconds 5
        }
    }
}

function Invoke-MvlNative {
    # Runs an executable with an argument array, returns exit code and captured output.
    param(
        [Parameter(Mandatory)][string]$FilePath,
        [string[]]$ArgumentList = @(),
        [switch]$AllowFailure,
        [string]$Display,
        # 0 waits for as long as it takes. Otherwise the program is stopped and exit code 124 is returned.
        [int]$TimeoutSeconds = 0,
        # Asked once a minute while the program runs: 'alive', 'gone' or 'unknown'. Two 'gone' answers in a row
        # stop it and return exit code 74.
        [scriptblock]$Watch,
        [int]$WatchSeconds = 60,
        [byte[]]$StandardInputBytes
    )
    $psi = New-Object System.Diagnostics.ProcessStartInfo
    $psi.FileName = $FilePath
    $psi.Arguments = ($ArgumentList | ForEach-Object { ConvertTo-MvlArgument $_ }) -join ' '
    $psi.UseShellExecute = $false
    $psi.RedirectStandardOutput = $true
    $psi.RedirectStandardError = $true
    $psi.RedirectStandardInput = $null -ne $StandardInputBytes
    $psi.CreateNoWindow = $true
    $useRawPipes = $false
    if ($psi.RedirectStandardInput) {
        if ($psi.PSObject.Properties['StandardInputEncoding']) {
            $psi.StandardInputEncoding = [Text.UTF8Encoding]::new($false)
        } else {
            # Windows PowerShell 5.1 inherits Console.InputEncoding and may write its preamble
            # during Process.Start, before BaseStream is accessible. Never change the console.
            $useRawPipes = [Console]::InputEncoding.GetPreamble().Length -ne 0
        }
    }
    if ($useRawPipes) {
        if (-not ('MaterialVmLabs.RawInputProcess' -as [type])) {
            Add-Type -Path (Join-Path $script:MvlModuleRoot 'Private\RawInputProcess.cs') -ErrorAction Stop
        }
        $proc = [MaterialVmLabs.RawInputProcess]::Start($psi.FileName, $psi.Arguments)
    } else {
        $proc = [System.Diagnostics.Process]::Start($psi)
    }
    try {
        $outTask = $proc.StandardOutput.ReadToEndAsync()
        $errTask = $proc.StandardError.ReadToEndAsync()
        if ($psi.RedirectStandardInput) {
            $inputStream = if ($useRawPipes) { $proc.StandardInputStream } else { $proc.StandardInput.BaseStream }
            try { $inputStream.Write($StandardInputBytes, 0, $StandardInputBytes.Length) }
            catch [IO.IOException] {
                # A child that rejects its options can close the pipe before reading it.
                # Preserve the child's exit code and diagnostics in that case.
            }
            finally { $inputStream.Dispose() }
        }
        $stopCode = 0
        if ($TimeoutSeconds -gt 0) {
            if (-not $proc.WaitForExit($TimeoutSeconds * 1000)) { $stopCode = 124 }
        } elseif ($Watch) {
            $gone = 0
            while (-not $proc.WaitForExit($WatchSeconds * 1000)) {
                if ((& $Watch) -eq 'gone') { $gone++ } else { $gone = 0 }
                if ($gone -ge 2) { $stopCode = 74; break }
            }
        }
        if ($stopCode) { try { $proc.Kill() } catch { $stopCode = 0 } }
        $proc.WaitForExit()
        $result = [pscustomobject]@{
            ExitCode = $(if ($stopCode) { $stopCode } else { $proc.ExitCode })
            StdOut   = $outTask.Result
            StdErr   = $errTask.Result
        }
    } finally { $proc.Dispose() }
    if (-not $AllowFailure -and $result.ExitCode -ne 0) {
        $name = if ($Display) { $Display } else { [IO.Path]::GetFileName($FilePath) }
        $detail = ($result.StdErr + "`n" + $result.StdOut).Trim()
        throw "$name failed with exit code $($result.ExitCode): $detail"
    }
    return $result
}

function ConvertTo-MvlArgument {
    param([AllowEmptyString()][string]$Value)
    if ($null -eq $Value -or $Value -eq '') { return '""' }
    if ($Value -notmatch '[\s"]') { return $Value }
    $escaped = $Value -replace '(\\*)"', '$1$1\"'
    $escaped = $escaped -replace '(\\+)$', '$1$1'
    return '"' + $escaped + '"'
}

function Test-MvlName {
    param([Parameter(Mandatory)][string]$Name)
    if ($Name -notmatch '^[a-z0-9][a-z0-9-]{1,30}$') {
        throw "Invalid lab machine name '$Name'. Use 2-31 lowercase letters, digits or hyphens."
    }
}

function Get-MvlVmDir {
    param([Parameter(Mandatory)][string]$Name)
    Test-MvlName $Name
    return (Join-Path (Join-Path (Get-MvlHome) 'vms') $Name)
}

function Save-MvlState {
    param([Parameter(Mandatory)]$State)
    $dir = Get-MvlVmDir $State.name
    if (-not (Test-Path -LiteralPath $dir)) { New-Item -ItemType Directory -Path $dir -Force | Out-Null }
    $State.updated = (Get-Date).ToUniversalTime().ToString('o')
    $State | ConvertTo-Json -Depth 8 | Set-Content -LiteralPath (Join-Path $dir 'vm.json') -Encoding UTF8
}

function Get-MvlState {
    param([Parameter(Mandatory)][string]$Name)
    $file = Join-Path (Get-MvlVmDir $Name) 'vm.json'
    if (-not (Test-Path -LiteralPath $file)) { throw "No lab machine named '$Name'." }
    return (Get-Content -LiteralPath $file -Raw | ConvertFrom-Json)
}

function Get-MvlAllStates {
    $vms = Join-Path (Get-MvlHome) 'vms'
    Get-ChildItem -LiteralPath $vms -Directory | ForEach-Object {
        $f = Join-Path $_.FullName 'vm.json'
        if (Test-Path -LiteralPath $f) { Get-Content -LiteralPath $f -Raw | ConvertFrom-Json }
    }
}

function New-MvlPassword {
    # 24 characters from an unambiguous alphabet plus required classes, from a CSPRNG.
    $alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789'
    $bytes = New-Object byte[] 24
    [System.Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
    $chars = foreach ($b in $bytes) { $alphabet[$b % $alphabet.Length] }
    return ('Dc9!' + (-join $chars))
}

function Protect-MvlSecret {
    param([Parameter(Mandatory)][string]$Name, [Parameter(Mandatory)][string]$Plain)
    $secure = ConvertTo-SecureString -String $Plain -AsPlainText -Force
    $blob = ConvertFrom-SecureString -SecureString $secure   # DPAPI, current user only
    Set-Content -LiteralPath (Join-Path (Get-MvlVmDir $Name) 'guest-credential.dpapi') -Value $blob -Encoding ASCII
}

function Get-MvlGuestSignIn {
    # A promoted domain controller has no local accounts, so its guest operations sign in as
    # DOMAIN\user (seen 2026-11-30: vmrun refused the bare name with "Invalid user name or password").
    param([Parameter(Mandatory)]$State)
    $domain = ''
    if ($State.PSObject.Properties['profile'] -and $State.profile -eq 'server-forest' -and
        $State.PSObject.Properties['forest'] -and $State.forest -and $State.PSObject.Properties['netbiosName']) {
        $domain = [string]$State.netbiosName
    }
    [pscustomobject]@{ name = [string]$State.userName; domain = $domain; qualified = $(if ($domain) { "$domain\$($State.userName)" } else { [string]$State.userName }) }
}

function Unprotect-MvlSecret {
    param([Parameter(Mandatory)][string]$Name)
    $blob = Get-Content -LiteralPath (Join-Path (Get-MvlVmDir $Name) 'guest-credential.dpapi') -Raw
    $secure = ConvertTo-SecureString -String $blob.Trim()
    $bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
    try { return [Runtime.InteropServices.Marshal]::PtrToStringBSTR($bstr) }
    finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr) }
}

function Get-MvlFileSha256 {
    param([Parameter(Mandatory)][string]$Path)
    return (Get-FileHash -LiteralPath $Path -Algorithm SHA256).Hash.ToLowerInvariant()
}

function Wait-MvlCondition {
    param(
        [Parameter(Mandatory)][scriptblock]$Condition,
        [int]$TimeoutMinutes = 120,
        [int]$IntervalSeconds = 20,
        [string]$Waiting = 'condition',
        [scriptblock]$OnTick
    )
    $deadline = (Get-Date).AddMinutes($TimeoutMinutes)
    $tick = 0
    while ((Get-Date) -lt $deadline) {
        if (& $Condition) { return $true }
        $tick++
        if ($OnTick) { & $OnTick $tick }
        Start-Sleep -Seconds $IntervalSeconds
    }
    throw "Timed out after $TimeoutMinutes minutes waiting for $Waiting."
}
