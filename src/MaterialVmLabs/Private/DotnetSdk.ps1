Set-StrictMode -Version 2.0

# The .NET SDK dependency that builds the guest Setup app (guest-setup\). When no usable SDK is found it
# is installed automatically, per user and without administrator rights, with Microsoft's official
# dotnet-install.ps1 into %LOCALAPPDATA%\MaterialVmLabs\deps\dotnet. The script's Authenticode signature
# must be valid and issued to Microsoft before it runs. winget and then Chocolatey are tried only when
# that route fails. This file has no other module dependency so scripts\build.ps1 can dot-source it.

$script:MvlDotnetSdkMajor = 8
$script:MvlDotnetInstallUrl = 'https://dot.net/v1/dotnet-install.ps1'

function Write-MvlDotnetPhase {
    param([string]$Message, [string]$Level = 'info')
    if (Get-Command Write-MvlPhase -ErrorAction SilentlyContinue) { Write-MvlPhase $Message $Level; return }
    $tag = @{ info = '[..]'; ok = '[ok]'; warn = '[!!]'; fail = '[xx]' }[$Level]
    Write-Host ("{0} {1} {2}" -f (Get-Date).ToString('HH:mm:ss'), $tag, $Message)
}

function Get-MvlDotnetUserDir {
    $base = if ($env:MVL_HOME) { $env:MVL_HOME } else { Join-Path $env:LOCALAPPDATA 'MaterialVmLabs' }
    return (Join-Path (Join-Path $base 'deps') 'dotnet')
}

function Test-MvlDotnetSdk {
    <# True when this dotnet.exe lists an SDK of the required major version or newer. #>
    param([Parameter(Mandatory)][string]$DotnetExe, [int]$Major = $script:MvlDotnetSdkMajor)
    if (-not (Test-Path -LiteralPath $DotnetExe)) { return $false }
    try { $lines = & $DotnetExe --list-sdks 2>$null } catch { return $false }
    if ($LASTEXITCODE -ne 0) { return $false }
    foreach ($l in @($lines)) {
        if ("$l" -match '^(\d+)\.') { if ([int]$Matches[1] -ge $Major) { return $true } }
    }
    return $false
}

function Find-MvlDotnetSdk {
    <# The first dotnet.exe that has a usable SDK: the per-user copy, then PATH, then Program Files. #>
    $candidates = New-Object System.Collections.Generic.List[string]
    $candidates.Add((Join-Path (Get-MvlDotnetUserDir) 'dotnet.exe'))
    $onPath = Get-Command dotnet.exe -ErrorAction SilentlyContinue
    if ($onPath) { $candidates.Add($onPath.Source) }
    if ($env:ProgramFiles) { $candidates.Add((Join-Path $env:ProgramFiles 'dotnet\dotnet.exe')) }
    foreach ($c in $candidates) { if (Test-MvlDotnetSdk -DotnetExe $c) { return $c } }
    return $null
}

function Install-MvlDotnetSdkOfficial {
    $dir = Get-MvlDotnetUserDir
    New-Item -ItemType Directory -Path $dir -Force | Out-Null
    $script = Join-Path ([IO.Path]::GetTempPath()) ("mvl-dotnet-install-{0}.ps1" -f ([guid]::NewGuid().ToString('N')))
    try {
        Write-MvlDotnetPhase "Downloading Microsoft's dotnet-install.ps1 from $script:MvlDotnetInstallUrl."
        if (Get-Command Save-MvlDownload -ErrorAction SilentlyContinue) { Save-MvlDownload -Url $script:MvlDotnetInstallUrl -Path $script }
        else {
            [Net.ServicePointManager]::SecurityProtocol = [Net.ServicePointManager]::SecurityProtocol -bor [Net.SecurityProtocolType]::Tls12
            Invoke-WebRequest -Uri $script:MvlDotnetInstallUrl -OutFile $script -UseBasicParsing
        }
        $sig = Get-AuthenticodeSignature -LiteralPath $script
        $subject = if ($sig.SignerCertificate) { $sig.SignerCertificate.Subject } else { '' }
        if ($sig.Status -ne 'Valid' -or $subject -notmatch 'O=Microsoft Corporation') {
            throw "dotnet-install.ps1 is not validly signed by Microsoft (status $($sig.Status), signer '$subject'); it was not run."
        }
        Write-MvlDotnetPhase "Signature valid ($subject). Installing the .NET $script:MvlDotnetSdkMajor SDK into $dir (per user, no administrator)."
        $ps = Join-Path $PSHOME 'powershell.exe'
        if (-not (Test-Path -LiteralPath $ps)) { $ps = (Get-Process -Id $PID).Path }
        & $ps -NoProfile -ExecutionPolicy Bypass -File $script -Channel "$script:MvlDotnetSdkMajor.0" -InstallDir $dir -NoPath
        if ($LASTEXITCODE -ne 0) { throw "dotnet-install.ps1 exited $LASTEXITCODE." }
    } finally { Remove-Item -LiteralPath $script -Force -ErrorAction SilentlyContinue }
}

function Update-MvlProcessPath {
    $env:Path = [Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + [Environment]::GetEnvironmentVariable('Path', 'User')
}

function Install-MvlDotnetSdk {
    <# Returns the path of a dotnet.exe with a usable SDK, installing the SDK first when none is found. #>
    $found = Find-MvlDotnetSdk
    if ($found) { return $found }
    Write-MvlDotnetPhase "The .NET $script:MvlDotnetSdkMajor SDK (dependency) is missing; installing it automatically." warn
    $problems = New-Object System.Collections.Generic.List[string]

    try { Install-MvlDotnetSdkOfficial } catch { $problems.Add("official installer: $($_.Exception.Message)") }
    $found = Find-MvlDotnetSdk
    if ($found) { Write-MvlDotnetPhase "The .NET SDK is ready: $found" ok; return $found }

    $winget = Get-Command winget.exe -ErrorAction SilentlyContinue
    if ($winget) {
        Write-MvlDotnetPhase 'Trying winget (Microsoft.DotNet.SDK.8).'
        & $winget.Source install --id "Microsoft.DotNet.SDK.$script:MvlDotnetSdkMajor" -e --silent --accept-source-agreements --accept-package-agreements --disable-interactivity | Out-Host
        if ($LASTEXITCODE -ne 0) { $problems.Add("winget exited $LASTEXITCODE") }
        Update-MvlProcessPath
        $found = Find-MvlDotnetSdk
        if ($found) { Write-MvlDotnetPhase "The .NET SDK is ready: $found" ok; return $found }
    } else { $problems.Add('winget is not available') }

    $choco = Get-Command choco.exe -ErrorAction SilentlyContinue
    if ($choco) {
        Write-MvlDotnetPhase 'Trying Chocolatey (dotnet-8.0-sdk).'
        & $choco.Source install "dotnet-$script:MvlDotnetSdkMajor.0-sdk" -y --no-progress | Out-Host
        if ($LASTEXITCODE -ne 0) { $problems.Add("Chocolatey exited $LASTEXITCODE") }
        Update-MvlProcessPath
        $found = Find-MvlDotnetSdk
        if ($found) { Write-MvlDotnetPhase "The .NET SDK is ready: $found" ok; return $found }
    } else { $problems.Add('Chocolatey is not available') }

    throw ("The .NET $script:MvlDotnetSdkMajor SDK (dependency) could not be installed automatically: " + ($problems -join '; ') +
        ". Install it from https://dotnet.microsoft.com/download/dotnet/8.0 and run the command again.")
}
