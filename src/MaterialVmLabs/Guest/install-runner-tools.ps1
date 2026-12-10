# Runs inside a lab machine that hosts a runner: installs the tools a converted workflow needs that
# have no setup action (mvl runner convert --install-deps). Each tool is tried with winget, then
# Chocolatey, and counts as installed only when it is found afterwards. Tools that cannot run in a
# lab machine say why instead of being attempted. The result for every tool, with the route used or
# each route's exit code, is written to C:\MaterialVmLabs\runner-tools.json, which the host reads back.
# Exit 0 when every requested tool is present afterwards, 1 otherwise. Windows PowerShell 5.1.
param([Parameter(Mandatory)][string]$Tools, [string]$ResultPath = 'C:\MaterialVmLabs\runner-tools.json', [switch]$DefineOnly)
$ErrorActionPreference = 'Continue'

$script:Catalog = [ordered]@{
    vsbuildtools = @{ label = 'Visual Studio Build Tools'; winget = 'Microsoft.VisualStudio.2022.BuildTools'
        wingetOverride = '--quiet --wait --norestart --nocache --add Microsoft.VisualStudio.Workload.MSBuildTools --add Microsoft.VisualStudio.Workload.VCTools --includeRecommended'
        choco = 'visualstudio2022buildtools'; chocoParams = '--add Microsoft.VisualStudio.Workload.MSBuildTools --add Microsoft.VisualStudio.Workload.VCTools --includeRecommended --passive --norestart' }
    cmake       = @{ label = 'CMake'; winget = 'Kitware.CMake'; choco = 'cmake'; chocoParams = 'ADD_CMAKE_TO_PATH=System' }
    ninja       = @{ label = 'Ninja'; winget = 'Ninja-build.Ninja'; choco = 'ninja' }
    pwsh        = @{ label = 'PowerShell 7'; winget = 'Microsoft.PowerShell'; choco = 'powershell-core' }
    gitbash     = @{ label = 'Git for Windows (bash)'; winget = 'Git.Git'; choco = 'git' }
    wix         = @{ label = 'WiX Toolset'; winget = 'WiXToolset.WiXToolset'; choco = 'wixtoolset' }
    windowssdk  = @{ label = 'Windows SDK (signtool)'; winget = 'Microsoft.WindowsSDK.10.0.22621'; choco = $null }
    nsis        = @{ label = 'NSIS'; winget = 'NSIS.NSIS'; choco = 'nsis' }
    innosetup   = @{ label = 'Inno Setup'; winget = 'JRSoftware.InnoSetup'; choco = 'innosetup' }
    sevenzip    = @{ label = '7-Zip'; winget = '7zip.7zip'; choco = '7zip' }
    gh          = @{ label = 'GitHub CLI'; winget = 'GitHub.cli'; choco = 'gh' }
    rust        = @{ label = 'Rust'; winget = 'Rustlang.Rustup'; choco = 'rustup.install' }
    ruby        = @{ label = 'Ruby'; winget = 'RubyInstallerTeam.RubyWithDevKit.3.3'; choco = 'ruby' }
    php         = @{ label = 'PHP'; winget = $null; choco = 'php' }
    vcpkg       = @{ label = 'vcpkg'; unsupported = 'vcpkg is a Git checkout, not a package: add a step that clones microsoft/vcpkg and runs bootstrap-vcpkg.bat.' }
    docker      = @{ label = 'Docker'; unsupported = 'Docker Desktop needs nested virtualization, which a lab machine does not offer; run container jobs on a GitHub-hosted runner.' }
    chocolatey  = @{ label = 'Chocolatey'; unsupported = 'Chocolatey is not installed for you here; a job that calls choco should install its packages with winget, or use a machine set up "for you", which has Chocolatey.' }
}

function Update-GuestPath {
    $env:Path = [Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + [Environment]::GetEnvironmentVariable('Path', 'User')
}

function Test-RunnerTool([string]$Id) {
    Update-GuestPath
    $pf = $env:ProgramFiles; $pf86 = ${env:ProgramFiles(x86)}
    switch ($Id) {
        'vsbuildtools' {
            $vswhere = Join-Path $pf86 'Microsoft Visual Studio\Installer\vswhere.exe'
            if (-not (Test-Path -LiteralPath $vswhere)) { return $false }
            return [bool](& $vswhere -products * -requires Microsoft.Component.MSBuild -property installationPath 2>$null)
        }
        'cmake' { return [bool]((Get-Command cmake.exe -ErrorAction SilentlyContinue) -or (Test-Path (Join-Path $pf 'CMake\bin\cmake.exe'))) }
        'ninja' { return [bool](Get-Command ninja.exe -ErrorAction SilentlyContinue) }
        'pwsh' { return [bool]((Get-Command pwsh.exe -ErrorAction SilentlyContinue) -or (Test-Path (Join-Path $pf 'PowerShell\7\pwsh.exe'))) }
        'gitbash' { return [bool](Test-Path (Join-Path $pf 'Git\bin\bash.exe')) }
        'wix' { return [bool]((Get-Command candle.exe -ErrorAction SilentlyContinue) -or (Get-ChildItem -Path $pf86 -Filter 'WiX Toolset*' -Directory -ErrorAction SilentlyContinue)) }
        'windowssdk' { return [bool](Get-ChildItem -Path (Join-Path $pf86 'Windows Kits\10\bin') -Recurse -Filter signtool.exe -ErrorAction SilentlyContinue | Select-Object -First 1) }
        'nsis' { return [bool]((Get-Command makensis.exe -ErrorAction SilentlyContinue) -or (Test-Path (Join-Path $pf86 'NSIS\makensis.exe'))) }
        'innosetup' { return [bool]((Get-Command iscc.exe -ErrorAction SilentlyContinue) -or (Get-ChildItem -Path $pf86 -Filter 'Inno Setup*' -Directory -ErrorAction SilentlyContinue)) }
        'sevenzip' { return [bool]((Get-Command 7z.exe -ErrorAction SilentlyContinue) -or (Test-Path (Join-Path $pf '7-Zip\7z.exe'))) }
        'gh' { return [bool]((Get-Command gh.exe -ErrorAction SilentlyContinue) -or (Test-Path (Join-Path $pf 'GitHub CLI\gh.exe'))) }
        'rust' { return [bool]((Get-Command rustup.exe -ErrorAction SilentlyContinue) -or (Test-Path (Join-Path $env:USERPROFILE '.cargo\bin\rustup.exe'))) }
        'ruby' { return [bool](Get-Command ruby.exe -ErrorAction SilentlyContinue) }
        'php' { return [bool](Get-Command php.exe -ErrorAction SilentlyContinue) }
        default { return $false }
    }
}

function Install-RunnerTool([string]$Id) {
    $entry = $script:Catalog[$Id]
    if (-not $entry) { return [ordered]@{ id = $Id; label = $Id; state = 'unknown'; detail = 'Not a tool this installer knows.' } }
    $r = [ordered]@{ id = $Id; label = $entry.label; state = ''; route = $null; detail = '' }
    if ($entry.ContainsKey('unsupported')) { $r.state = 'not possible here'; $r.detail = $entry.unsupported; return $r }
    if (Test-RunnerTool $Id) { $r.state = 'already present'; return $r }
    $trail = New-Object System.Collections.Generic.List[string]
    $wg = Get-Command winget.exe -ErrorAction SilentlyContinue
    if ($entry.winget -and $wg) {
        $ia = @('install', '--id', $entry.winget, '-e', '--source', 'winget', '--silent', '--accept-package-agreements', '--accept-source-agreements', '--disable-interactivity')
        if ($entry.ContainsKey('wingetOverride')) { $ia += @('--override', $entry.wingetOverride) }
        & $wg.Source @ia *> $null
        $code = $LASTEXITCODE
        if (Test-RunnerTool $Id) { $r.state = 'installed'; $r.route = 'winget'; return $r }
        $trail.Add(("winget {0}: exit {1}" -f $entry.winget, $code))
    } elseif ($entry.winget) { $trail.Add('winget: not available in this guest') }
    $choco = Get-Command choco.exe -ErrorAction SilentlyContinue
    if ($entry.choco -and $choco) {
        $ia = @('install', $entry.choco, '-y', '--no-progress')
        if ($entry.ContainsKey('chocoParams')) { $ia += @('--package-parameters', $entry.chocoParams) }
        & $choco.Source @ia *> $null
        $code = $LASTEXITCODE
        if (Test-RunnerTool $Id) { $r.state = 'installed'; $r.route = 'Chocolatey'; return $r }
        $trail.Add(("Chocolatey {0}: exit {1}" -f $entry.choco, $code))
    } elseif ($entry.choco) { $trail.Add('Chocolatey: not available in this guest') }
    $r.state = 'failed'; $r.detail = ($trail -join '; ')
    return $r
}

if ($DefineOnly) { return }
$ids = @($Tools -split ',' | ForEach-Object { $_.Trim().ToLowerInvariant() } | Where-Object { $_ } | Select-Object -Unique)
$results = @(foreach ($id in $ids) { Write-Host "[..] $id"; $x = Install-RunnerTool $id; Write-Host ("[{0}] {1}: {2} {3}" -f $(if ($x.state -in 'installed', 'already present') { 'ok' } else { '!!' }), $x.label, $x.state, $x.detail); $x })
New-Item -ItemType Directory -Path (Split-Path -Parent $ResultPath) -Force | Out-Null
[ordered]@{ finishedUtc = (Get-Date).ToUniversalTime().ToString('o'); tools = $results } | ConvertTo-Json -Depth 4 | Set-Content -LiteralPath $ResultPath -Encoding UTF8
if (@($results | Where-Object { $_.state -notin 'installed', 'already present' }).Count) { exit 1 }
exit 0
