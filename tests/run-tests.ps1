# Offline test harness suite for the lab machine tooling. Each guard test prints PASS, FAIL or SKIP.
# Exit 0 only when nothing failed.
$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
Import-Module (Join-Path $root 'src\MaterialVmLabs\MaterialVmLabs.psm1') -Force -DisableNameChecking
$mod = Get-Module MaterialVmLabs
$script:fail = 0; $script:pass = 0; $script:skip = 0
function Check([string]$name, [scriptblock]$body) {
    try {
        $r = @(& $body)
        $last = if ($r.Count) { $r[-1] } else { $null }
        if ($last -is [string] -and $last -eq 'skip') { $script:skip++; Write-Host "SKIP $name" }
        elseif ($last -is [bool] -and $last) { $script:pass++; Write-Host "PASS $name" }
        else { $script:fail++; Write-Host "FAIL $name" }
    } catch { $script:fail++; Write-Host "FAIL $name : $($_.Exception.Message)" }
}

Check 'native build consent distinguishes refusal from launch failure and preserves the elevated exit' {
    $consent = Join-Path $root 'scripts\build-consent.ps1'
    $fixture = @{ code = 5; result = $null; entry = ''; args = @(); verb = ''; wait = $false }
    function Start-Process {
        [CmdletBinding()]
        param([string]$FilePath, [string]$WorkingDirectory, [string]$Verb, [switch]$Wait, [switch]$PassThru, [string[]]$ArgumentList)
        $fixture.entry = Split-Path -Leaf $FilePath
        $fixture.args = @($ArgumentList | Where-Object { $_ })
        $fixture.verb = $Verb
        $fixture.wait = $Wait -and $PassThru -and $WorkingDirectory -eq $root
        if ($fixture.code) { throw [InvalidOperationException]::new('synthetic elevation outcome', [ComponentModel.Win32Exception]::new($fixture.code)) }
        [pscustomobject]@{ ExitCode = $fixture.result }
    }
    & $consent -EntryPoint build-installer
    if ($LASTEXITCODE -ne 1 -or $fixture.entry -ne 'build-installer.bat') { return $false }
    $fixture.code = 1223
    & $consent -EntryPoint build -RunAfter 1
    if ($LASTEXITCODE -ne 1223 -or $fixture.entry -ne 'build.bat' -or ($fixture.args -join '|') -cne '--run') { return $false }
    $fixture.code = 0
    $fixture.result = 37
    & $consent -EntryPoint build-installer
    if ($LASTEXITCODE -ne 37 -or $fixture.args.Count -ne 0 -or $fixture.verb -ne 'RunAs' -or !$fixture.wait) { return $false }
    $fixture.result = 0
    & $consent -EntryPoint build
    return ($LASTEXITCODE -eq 0 -and $fixture.args.Count -eq 0)
}

Check 'exact root batch scripts stop on denied consent and never request consent for unattended flags' {
    $fixtureRoot = Join-Path ([IO.Path]::GetTempPath()) ('mvl-build-consent-' + [guid]::NewGuid().ToString('N'))
    $fixtureFiles = @('build.bat', 'build-installer.bat', 'download-dependencies.bat', 'scripts\build-consent.ps1',
        'scripts\build.ps1', 'scripts\run-after-build.ps1', 'scripts\build-companion.ps1', 'companion\package.json')
    $oldSilent = $env:SILENT
    $oldRun = $env:RUN_AFTER_BUILD
    try {
        New-Item -ItemType Directory -Path @((Join-Path $fixtureRoot 'scripts'), (Join-Path $fixtureRoot 'companion')) -Force | Out-Null
        foreach ($entry in 'build.bat', 'build-installer.bat') { Copy-Item -LiteralPath (Join-Path $root $entry) -Destination $fixtureRoot }
        Set-Content -LiteralPath (Join-Path $fixtureRoot 'download-dependencies.bat') -Value @('@echo off', 'echo fixture-dependency', 'exit /b 0') -Encoding ASCII
        Set-Content -LiteralPath (Join-Path $fixtureRoot 'scripts\build-consent.ps1') -Value @'
param([string]$EntryPoint, [switch]$CheckOnly, [int]$RunAfter)
Write-Output "fixture-consent-$EntryPoint-$RunAfter"
if ($CheckOnly) { exit 1 }
exit 1223
'@ -Encoding ASCII
        Set-Content -LiteralPath (Join-Path $fixtureRoot 'scripts\build.ps1') -Value @('param([switch]$SkipCompanion)', 'exit 0') -Encoding ASCII
        Set-Content -LiteralPath (Join-Path $fixtureRoot 'scripts\build-companion.ps1') -Value @('param([string]$Mode)', 'exit 37') -Encoding ASCII
        Set-Content -LiteralPath (Join-Path $fixtureRoot 'scripts\run-after-build.ps1') -Value 'exit 43' -Encoding ASCII
        Set-Content -LiteralPath (Join-Path $fixtureRoot 'companion\package.json') -Value '{}' -Encoding ASCII
        $env:SILENT = '0'; $env:RUN_AFTER_BUILD = '0'
        Push-Location -LiteralPath $fixtureRoot
        try {
            $output = (& $env:ComSpec /d /c 'call build.bat --run') -join ' '
            if ($LASTEXITCODE -ne 1223 -or $output -notmatch 'fixture-consent-build-1' -or $output -match 'fixture-dependency') { return $false }
            $output = (& $env:ComSpec /d /c 'call build-installer.bat') -join ' '
            if ($LASTEXITCODE -ne 1223 -or $output -notmatch 'fixture-consent-build-installer-0' -or $output -match 'fixture-dependency') { return $false }
            $output = (& $env:ComSpec /d /c 'call build.bat --run --silent') -join ' '
            if ($LASTEXITCODE -ne 43 -or $output -match 'fixture-consent') { return $false }
            $output = (& $env:ComSpec /d /c 'call build-installer.bat unused /s') -join ' '
            if ($LASTEXITCODE -ne 37 -or $output -match 'fixture-consent') { return $false }
            $env:SILENT = '1'
            $output = (& $env:ComSpec /d /c 'call build.bat') -join ' '
            return ($LASTEXITCODE -eq 0 -and $output -notmatch 'fixture-consent' -and $output -match 'fixture-dependency')
        } finally { Pop-Location }
    } finally {
        $env:SILENT = $oldSilent; $env:RUN_AFTER_BUILD = $oldRun
        foreach ($file in $fixtureFiles) {
            $path = Join-Path $fixtureRoot $file
            if ([IO.File]::Exists($path)) { [IO.File]::Delete($path) }
        }
        foreach ($folder in @((Join-Path $fixtureRoot 'scripts'), (Join-Path $fixtureRoot 'companion'), $fixtureRoot)) {
            if ([IO.Directory]::Exists($folder)) { [IO.Directory]::Delete($folder) }
        }
    }
}

Check 'VirtualBox setup diagnosis requires a guest stop followed by reset and boot failure' {
    & $mod {
        $stop = '00:07:52 GIMHv: BugCheck a {diagnostic parameters omitted}'
        $reset = "00:08:03 Changing the VM state from 'RUNNING' to 'RESETTING'"
        $boot = "00:08:48 VM: Raising runtime error 'VMBootFail' (fFlags=0x0)"
        (Get-MvlVboxSetupStopCode @($stop, $reset, $boot)) -ceq '0xA' -and
            -not (Get-MvlVboxSetupStopCode @($reset, $boot)) -and
            -not (Get-MvlVboxSetupStopCode @($stop, $boot)) -and
            -not (Get-MvlVboxSetupStopCode @($boot, $stop, $reset)) -and
            -not (Get-MvlVboxSetupStopCode @($stop, $reset, $reset, $boot))
    }
}

Check 'answer file fills every placeholder and parses as XML' {
    $x = New-MvlAutounattend -ComputerName 'MVL-T' -UserName 'mvlbuilder' -Password 'Dc9!sample'
    ($x -notmatch '\{\{[A-Z_]+\}\}') -and (([xml]$x).unattend.settings.Count -eq 3)
}
Check 'the read-only server seed uses the implicit setup name and protects an existing disk' {
    & $mod {
        $dir = Join-Path ([IO.Path]::GetTempPath()) ('mvl-seed-name-' + [guid]::NewGuid().ToString('N'))
        $null = [IO.Directory]::CreateDirectory($dir)
        $file = Join-Path $dir 'Autounattend.xml'
        try {
            $params = @{ ComputerName = 'MVLTEST'; ImageIndex = 2; AdministratorPassword = 'Fixture-only-83!'; StageServerScripts = $true }
            $fresh = New-MvlServerAutounattend @params
            $general = New-MvlServerAutounattend @params -Generalized
            Write-MvlServerSeedAnswer -Directory $dir -Answer $fresh
            if ([IO.File]::ReadAllText($file) -cne $fresh) { return $false }
            [IO.File]::Delete($file)
            $rejected = $false
            try { Write-MvlServerSeedAnswer -Directory $dir -Answer $fresh -Generalized } catch { $rejected = $true }
            if (!$rejected -or [IO.File]::Exists($file)) { return $false }
            Write-MvlServerSeedAnswer -Directory $dir -Answer $general -Generalized
            $entries = @(Get-ChildItem -LiteralPath $dir -File)
            return ($entries.Count -eq 1 -and $entries[0].Name -ceq 'Autounattend.xml' -and [IO.File]::ReadAllText($file) -ceq $general)
        } finally {
            [IO.File]::Delete($file)
            [IO.Directory]::Delete($dir)
        }
    }
}
Check 'the setup requirement waiver appears only when asked' {
    $with = New-MvlAutounattend -ComputerName 'MVL-T' -UserName 'mvlbuilder' -Password 'Dc9!sample' -WaiveTpmRequirement
    $without = New-MvlAutounattend -ComputerName 'MVL-T' -UserName 'mvlbuilder' -Password 'Dc9!sample'
    ($with -match 'BypassTPMCheck') -and ($without -notmatch 'LabConfig')
}
Check 'the generated password never appears in plain text in the answer file' {
    $pw = 'Dc9!UniqueMarker42'
    $x = New-MvlAutounattend -ComputerName 'MVL-T' -UserName 'mvlbuilder' -Password $pw
    $decoded = [Text.Encoding]::Unicode.GetString([Convert]::FromBase64String(([xml]$x).unattend.settings[2].component[1].UserAccounts.LocalAccounts.LocalAccount.Password.Value))
    ($x -notmatch [regex]::Escape($pw)) -and ($decoded -eq ($pw + 'Password'))
}
Check 'the tracked template carries no secrets value' {
    $t = Get-Content -LiteralPath (Join-Path $root 'src\MaterialVmLabs\Templates\autounattend.template.xml') -Raw -Encoding UTF8
    $values = [regex]::Matches($t, '<Value>([^<]*)</Value>') | ForEach-Object { $_.Groups[1].Value }
    -not ($values | Where-Object { $_ -notmatch '^\{\{[A-Z_]+\}\}$' -and $_ -notmatch '^\d+$' })
}
Check 'names are validated' {
    $ok = $true
    foreach ($bad in @('A', 'Bad Name', '../x', 'x' * 40)) { try { & $mod { param($n) Test-MvlName $n } $bad; $ok = $false } catch { } }
    & $mod { Test-MvlName 'proof-1' }
    $ok
}
Check 'generated guest passwords are long and unique' {
    $a = & $mod { New-MvlPassword }; $b = & $mod { New-MvlPassword }
    ($a.Length -ge 24) -and ($a -ne $b) -and ($a -cmatch '[A-Z]') -and ($a -cmatch '[a-z]') -and ($a -match '\d')
}

Check 'VirtualBox guest authentication puts a pipe path and no password on its command line' {
    & $mod {
        $fixture = ' sp ace " $ & \ ' + [char]0x751F + ' '
        function Unprotect-MvlSecret { param($Name) return $fixture }
        function Invoke-MvlVboxWithPasswordPipe {
            param([string[]]$Arguments, [string]$Name, [byte[]]$CredentialBytes, [switch]$AllowFailure)
            $expected = @('guestcontrol', 'mvl-test-vm', 'stat', '--username', 'Administrator',
                '--passwordfile', "\\.\pipe\$Name", '--domain', 'TEST', 'C:\path with spaces')
            return ($AllowFailure -and $Name -cmatch '\Amvl-vbox-[0-9a-f]{32}\z' -and
                (($Arguments -join '|') -ceq ($expected -join '|')) -and
                ([Text.Encoding]::UTF8.GetString($CredentialBytes) -ceq "$fixture`n"))
        }
        $state = [pscustomobject]@{ name = 'test-vm'; userName = 'Administrator'; profile = 'server-forest'; forest = $true; netbiosName = 'TEST' }
        Invoke-MvlVboxGuest $state @('stat', 'C:\path with spaces') -AllowFailure
    }
}

Check 'VirtualBox refuses an unrepresentable password before starting VBoxManage' {
    & $mod {
        $state = [pscustomobject]@{ name = 'test-vm'; userName = 'Administrator' }
        function Unprotect-MvlSecret { param($Name) return $fixture }
        function Invoke-MvlVboxWithPasswordPipe { throw 'VBoxManage must not run for an unsupported password' }
        foreach ($fixture in @("a`nb", "a`0b", ('x' * 511))) {
            try { Invoke-MvlVboxGuest $state @('stat', 'C:\') | Out-Null; return $false }
            catch {
                if ($_.Exception.Message -notlike 'VirtualBox guest authentication requires a password *') { throw }
            }
        }
        return $true
    }
}

Check 'VirtualBox credential pipe is byte-exact in both Windows PowerShell console encodings' {
    # Change encoding only in an isolated launcher with no interactive console.
    $launcher = {
        $ProgressPreference = 'SilentlyContinue'
        $ErrorActionPreference = 'Stop'
        $module = Import-Module './src/MaterialVmLabs/MaterialVmLabs.psm1' -Force -PassThru -DisableNameChecking
        & $module {
            function Invoke-MvlVbox {
                param([string[]]$Arguments, [switch]$AllowFailure, [scriptblock]$OnStarted, [int]$TimeoutSeconds)
                $encoded = [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($Arguments[0]))
                $ps = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
                Invoke-MvlNative -FilePath $ps -ArgumentList @('-NoProfile', '-NonInteractive', '-EncodedCommand', $encoded) `
                    -OnStarted $OnStarted -TimeoutSeconds $TimeoutSeconds -AllowFailure:$AllowFailure
            }
            foreach ($bom in @($true, $false)) {
                [Console]::InputEncoding = [Text.UTF8Encoding]::new($bom)
                $name = 'mvl-test-' + [guid]::NewGuid().ToString('N')
                $child = '$ProgressPreference = "SilentlyContinue"; $p = [IO.Pipes.NamedPipeClientStream]::new(".", "' + $name + '", "In"); $p.Connect(3000); $data = [IO.MemoryStream]::new(); $p.CopyTo($data); $p.Dispose(); if ([BitConverter]::ToString($data.ToArray()) -cne "E6-AD-A3-0A") { exit 17 }'
                $result = Invoke-MvlVboxWithPasswordPipe @($child) $name ([byte[]]@(0xE6, 0xAD, 0xA3, 0x0A)) -TimeoutSeconds 10 -AllowFailure
                if ($result.ExitCode -ne 0) { exit $result.ExitCode }
                if ($result.StdOut -or $result.StdErr -or ([Console]::InputEncoding.GetPreamble().Length -gt 0) -ne $bom) { exit 18 }
            }
            $name = 'mvl-test-' + [guid]::NewGuid().ToString('N')
            $result = Invoke-MvlVboxWithPasswordPipe @('exit 23') $name ([byte[]]@(0x41)) -TimeoutSeconds 10 -AllowFailure
            if ($result.ExitCode -ne 23 -or $result.StdOut -or $result.StdErr) { exit 19 }
            $name = 'mvl-test-' + [guid]::NewGuid().ToString('N')
            try {
                Invoke-MvlVboxWithPasswordPipe @('Start-Sleep -Seconds 30') $name ([byte[]]@(0x41)) -TimeoutSeconds 1 -AllowFailure
                exit 20
            } catch { if ($_.Exception.Message -ne 'VBoxManage did not open its credential pipe within the connection deadline.') { throw } }
        }
    }
    $config = [Diagnostics.ProcessStartInfo]::new()
    $config.FileName = Join-Path $env:SystemRoot 'System32\WindowsPowerShell\v1.0\powershell.exe'
    $config.Arguments = '-NoProfile -NonInteractive -EncodedCommand ' +
        [Convert]::ToBase64String([Text.Encoding]::Unicode.GetBytes($launcher.ToString()))
    $config.WorkingDirectory = $root
    $config.UseShellExecute = $false
    $config.CreateNoWindow = $true
    $before = [Console]::InputEncoding.CodePage
    $process = [Diagnostics.Process]::Start($config)
    try {
        if (!$process.WaitForExit(30000)) { $process.Kill(); throw 'The isolated credential pipe test timed out.' }
        if ($process.ExitCode -ne 0) { throw "The isolated credential pipe test exited with $($process.ExitCode)." }
        return ([Console]::InputEncoding.CodePage -eq $before)
    } finally { $process.Dispose() }
}

Check 'VirtualBox screen recognition separates the live DVD prompt from expired EFI and Setup' {
    Add-Type -AssemblyName System.Drawing
    $path = Join-Path ([IO.Path]::GetTempPath()) ('mvl-optical-' + [guid]::NewGuid().ToString('N') + '.png')
    $bitmap = [Drawing.Bitmap]::new(1024, 768)
    $graphics = [Drawing.Graphics]::FromImage($bitmap)
    try {
        $graphics.Clear([Drawing.Color]::Black)
        $bitmap.Save($path)
        if ((& $mod { Get-MvlScreenKind $args[0] } $path) -ne 'unknown') { return $false }
        $phrase = 'Press any key to boot from CD or DVD'
        for ($cell = 0; $cell -lt $phrase.Length; $cell++) {
            if ($phrase[$cell] -ne ' ') { $graphics.FillRectangle([Drawing.Brushes]::White, (34 + 12 * $cell), 20, 7, 12) }
        }
        $bitmap.Save($path)
        if ((& $mod { Get-MvlScreenKind $args[0] } $path) -ne 'prompt') { return $false }
        $scaled = [Drawing.Bitmap]::new(800, 600)
        $scaleGraphics = [Drawing.Graphics]::FromImage($scaled)
        try {
            $scaleGraphics.InterpolationMode = [Drawing.Drawing2D.InterpolationMode]::NearestNeighbor
            $scaleGraphics.PixelOffsetMode = [Drawing.Drawing2D.PixelOffsetMode]::Half
            $scaleGraphics.DrawImage($bitmap, 0, 0, 800, 600)
            $scaled.Save($path)
            if ((& $mod { Get-MvlScreenKind $args[0] } $path) -ne 'prompt') { return $false }
            $scaleGraphics.DrawImageUnscaled($bitmap, 0, 0)
            $scaled.Save($path)
            if ((& $mod { Get-MvlScreenKind $args[0] } $path) -ne 'prompt') { return $false }
        } finally { $scaleGraphics.Dispose(); $scaled.Dispose() }
        $graphics.FillRectangle([Drawing.Brushes]::Gray, 0, 102, 370, 12)
        $graphics.FillRectangle([Drawing.Brushes]::Gray, 0, 121, 420, 14)
        $bitmap.Save($path)
        if ((& $mod { Get-MvlScreenKind $args[0] } $path) -ne 'expired') { return $false }
        $scaled = [Drawing.Bitmap]::new(1280, 960)
        $scaleGraphics = [Drawing.Graphics]::FromImage($scaled)
        try {
            $scaleGraphics.InterpolationMode = [Drawing.Drawing2D.InterpolationMode]::NearestNeighbor
            $scaleGraphics.PixelOffsetMode = [Drawing.Drawing2D.PixelOffsetMode]::Half
            $scaleGraphics.DrawImage($bitmap, 0, 0, 1280, 960)
            $scaled.Save($path)
            if ((& $mod { Get-MvlScreenKind $args[0] } $path) -ne 'expired') { return $false }
        } finally { $scaleGraphics.Dispose(); $scaled.Dispose() }
        $graphics.Clear([Drawing.Color]::DarkBlue)
        $bitmap.Save($path)
        return ((& $mod { Get-MvlScreenKind $args[0] } $path) -eq 'setup')
    } finally {
        $graphics.Dispose()
        $bitmap.Dispose()
        Remove-Item -LiteralPath $path -Force -ErrorAction SilentlyContinue
    }
}

Check 'VirtualBox watcher polls during startup, sends at most one key and exits immediately on expired EFI' {
    & $mod {
        $fixture = [pscustomobject]@{ name = 'test-vm' }
        $trace = @{ frames = @('busy', 'prompt', 'prompt', 'busy'); index = 0; keys = 0; watchedDuringStart = $false }
        function Invoke-MvlBackend {
            param($State, $Verb, $Params)
            switch ($Verb) {
                'Start' {
                    $WatchSeconds = 1 # Native subprocess cadence must not shadow the overall boot deadline.
                    & $Params.BootWatch | Out-Null
                    & $Params.BootWatch | Out-Null
                    $trace.watchedDuringStart = $true
                }
                'Screenshot' { return $true }
                'BootKey' { $trace.keys++ }
                default { throw 'Unexpected test backend call.' }
            }
        }
        function Get-MvlScreenKind { param($Path) return $trace.frames[$trace.index++] }
        $dir = Join-Path ([IO.Path]::GetTempPath()) ('mvl-optical-' + [guid]::NewGuid().ToString('N'))
        Start-MvlVboxOpticalSetup $fixture $dir -WatchSeconds 3
        if ($trace.keys -ne 1 -or !$trace.watchedDuringStart -or $trace.index -ne 4) { return $false }
        $trace.frames = @('expired', 'prompt'); $trace.index = 0; $trace.keys = 0
        try { Start-MvlVboxOpticalSetup $fixture $dir -WatchSeconds 3; return $false }
        catch { return ($_.Exception.Message -like '*DVD prompt expired*' -and $trace.keys -eq 0 -and $trace.index -eq 1) }
    }
}
Check 'argument quoting survives spaces and quotes' {
    $q = & $mod { ConvertTo-MvlArgument 'C:\Program Files\a "b"' }
    $q -eq '"C:\Program Files\a \"b\""'
}
Check 'seed image builds and carries its files' {
    if (-not (Get-Command Mount-DiskImage -ErrorAction SilentlyContinue)) { return 'skip' }
    $t = Join-Path ([IO.Path]::GetTempPath()) ("mvl-test-" + [guid]::NewGuid().ToString('N'))
    New-Item -ItemType Directory -Path (Join-Path $t 'src\mvl') -Force | Out-Null
    'probe' | Set-Content -LiteralPath (Join-Path $t 'src\mvl\probe.txt')
    $iso = New-MvlSeedIso -SourceDir (Join-Path $t 'src') -IsoPath (Join-Path $t 'seed.iso')
    try {
        Mount-DiskImage -ImagePath $iso.FullName | Out-Null
        Start-Sleep -Seconds 1
        $letter = (Get-DiskImage -ImagePath $iso.FullName | Get-Volume).DriveLetter
        Test-Path -LiteralPath "${letter}:\mvl\probe.txt"
    } finally { Dismount-DiskImage -ImagePath $iso.FullName | Out-Null; Remove-Item -LiteralPath $t -Recurse -Force }
}
Check 'a self-hosted runner for a public repository is refused' {
    if (-not (Get-Command gh.exe -ErrorAction SilentlyContinue)) { return 'skip' }
    try { & $mod { Assert-MvlPrivateRepo 'actions/runner' }; $false } catch { $_.Exception.Message -match 'Refused' }
}
Check 'the CLI answers bad usage with exit 2' {
    & (Join-Path $PSHOME 'powershell.exe') -NoProfile -ExecutionPolicy Bypass -File (Join-Path $root 'src\mvl.ps1') nonsense-command | Out-Null
    $LASTEXITCODE -eq 2
}
Check 'Microsoft-host check accepts only HTTPS microsoft.com hosts' {
    (& $mod { Test-MvlMicrosoftHost 'https://software-static.download.prss.microsoft.com/x.iso' }) -and
    -not (& $mod { Test-MvlMicrosoftHost 'https://evilmicrosoft.com/x.iso' }) -and
    -not (& $mod { Test-MvlMicrosoftHost 'http://www.microsoft.com/x.iso' })
}
Check 'a lab machine set up for Claude stays bare unless asked' {
    $a = & $mod { Resolve-MvlOwnerOptions -For agent }
    $y = & $mod { Resolve-MvlOwnerOptions -For you }
    $yn = & $mod { Resolve-MvlOwnerOptions -For you -NoShare -NoTools }
    $at = & $mod { Resolve-MvlOwnerOptions -For agent -Tools }
    (-not $a.tools) -and (-not $a.share) -and (-not $a.setup) -and $y.tools -and $y.share -and $y.setup -and
        (-not $yn.tools) -and (-not $yn.share) -and $yn.setup -and $at.tools -and (-not $at.share) -and (-not $at.setup)
}
Check 'the shared folder lives under the state root and matches each hypervisor' {
    $old = $env:MVL_HOME
    $env:MVL_HOME = Join-Path ([IO.Path]::GetTempPath()) ("mvl-share-" + [guid]::NewGuid().ToString('N'))
    try {
        $v = & $mod { New-MvlSharedFolder -State ([pscustomobject]@{ name = 'probe-1'; hypervisor = 'vmware' }) }
        $b = & $mod { New-MvlSharedFolder -State ([pscustomobject]@{ name = 'probe-2'; hypervisor = 'virtualbox' }) }
        ($v.guestPath -eq '\\vmware-host\Shared Folders\probe-1') -and ($b.guestPath -eq '\\VBOXSVR\probe-2') -and
            (Test-Path -LiteralPath $v.hostPath) -and $v.hostPath.StartsWith($env:MVL_HOME)
    } finally { Remove-Item -LiteralPath $env:MVL_HOME -Recurse -Force -ErrorAction SilentlyContinue; $env:MVL_HOME = $old }
}
Check 'a Windows-only command refuses a Linux lab machine' {
    $lin = [pscustomobject]@{ name = 'u1'; os = 'ubuntu'; osLabel = 'Ubuntu 24.04 LTS' }
    $win = [pscustomobject]@{ name = 'w1'; os = 'windows' }
    $old = [pscustomobject]@{ name = 'w0' }
    $refused = try { Assert-MvlWindowsGuest -State $lin -What 'mvl build'; $false } catch { $_.Exception.Message -match 'mvl ssh' }
    Assert-MvlWindowsGuest -State $win; Assert-MvlWindowsGuest -State $old
    $refused
}
Check 'the guest scripts never read or write sign-in credentials' {
    $g = Get-Content -Raw -LiteralPath (Join-Path $root 'src\MaterialVmLabs\Guest\guest-tools.ps1')
    -not ($g -match 'auth\.json|hosts\.yml|GH_TOKEN|OPENAI_API_KEY|--with-token|--with-api-key|password')
}

Check 'the guest tools keep the real reason: meaningful output lines, redaction, backoff and blockers' {
    . (Join-Path $root 'src\MaterialVmLabs\Guest\guest-tools.ps1') -DefineOnly
    $lines = Get-MvlMeaningfulLines @('', '  - ', '\', '[=====>    ] 45%', 'choco: Installing git...', 'choco: Installing git...',
        'GET https://example.test/f.exe?sig=abc123 failed', 'token=ghp_abcdefghijklmnopqrstuvwx', ('x' * 400)) 12 300
    $redacted = ($lines -join "`n") -notmatch 'abc123|ghp_abcdefghijklmnopqrstuvwx'
    $items = @{ node = @{ status = 'failed' }; cli = @{ status = 'pending' } }
    $blocked = (Get-MvlBlocker 'cli' $items) -eq 'node'
    $items.node.status = 'done'
    $free = $null -eq (Get-MvlBlocker 'cli' $items) -and $null -eq (Get-MvlBlocker 'git' $items)
    $reason = Format-MvlReason @('Chocolatey: not available, skipped', 'winget: not available in this guest.')
    ($lines.Count -eq 4) -and ($lines[0] -eq 'choco: Installing git...') -and ($lines[-1].Length -eq 300) -and $redacted -and
        ((Get-MvlNetworkBackoff 1) -eq 5) -and ((Get-MvlNetworkBackoff 9) -eq 60) -and $blocked -and $free -and
        ($reason -eq 'Chocolatey: not available, skipped. winget: not available in this guest.') -and
        ((Get-MvlKnownToolPaths 'gh') -match 'GitHub CLI\\gh\.exe$')
}
Check 'personal wording for a guest keeps phrases that differ only in case and refuses what the apps refuse' {
    $ok = & $mod { ConvertTo-MvlGuestWording -Json '{"schemaVersion":1,"entries":{"Refused":"Declined","REFUSED":"DECLINED"}}' }
    $refused = 0
    foreach ($bad in @('[]', '{"schemaVersion":2,"entries":{"a":"b"}}', '{"schemaVersion":1,"entries":{}}', '{"schemaVersion":1,"entries":{"a":1}}', '{"schemaVersion":1,"entries":{" ":"b"}}')) {
        try { & $mod { param($j) ConvertTo-MvlGuestWording -Json $j } $bad | Out-Null } catch { $refused++ }
    }
    ($ok -match '"Refused":"Declined"') -and ($ok -match '"REFUSED":"DECLINED"') -and ($refused -eq 5)
}

Check 'every guest script that calls VBoxControl also looks in System32, where Guest Additions 7.x install it' {
    # Seen 2026-11-24 with Guest Additions 7.2.22: only the System32 copy exists, so a Program Files-only
    # path never signalled readiness and VirtualBox machine creation waited for its full timeout.
    $bad = Get-ChildItem -LiteralPath (Join-Path $root 'src\MaterialVmLabs\Guest') -Filter '*.ps1' | Where-Object {
        $t = Get-Content -Raw -LiteralPath $_.FullName
        $t -match 'VBoxControl\.exe' -and $t -notmatch "System32\\VBoxControl\.exe"
    }
    if ($bad) { Write-Host ('  Program Files only: ' + (($bad | ForEach-Object Name) -join ', ')) }
    -not $bad
}

Check 'the Server answer file sets the Administrator password encoded, skips every Setup screen and stages the scripts' {
    $pw = 'Dc9!ServerMarker77'
    $x = & $mod { param($p) New-MvlServerAutounattend -ComputerName 'DC01' -ImageIndex 2 -AdministratorPassword $p -StageServerScripts } $pw
    $doc = [xml]$x
    $ns = [Xml.XmlNamespaceManager]::new($doc.NameTable); $ns.AddNamespace('u', 'urn:schemas-microsoft-com:unattend')
    $admin = $doc.SelectSingleNode('//u:UserAccounts/u:AdministratorPassword/u:Value', $ns).InnerText
    $decoded = [Text.Encoding]::Unicode.GetString([Convert]::FromBase64String($admin))
    ($x -notmatch [regex]::Escape($pw)) -and ($decoded -eq ($pw + 'AdministratorPassword')) -and
        ($doc.SelectSingleNode('//u:OOBE/u:HideEULAPage', $ns)) -and -not ($doc.SelectSingleNode('//u:AutoLogon', $ns)) -and
        -not ($doc.SelectSingleNode('//u:LocalAccounts', $ns)) -and ($x -match 'ServerStage\.ps1') -and ($x -notmatch '\{\{[A-Z_]+\}\}')
}
Check 'a weak Administrator password is refused before an hour-long install' {
    $refused = 0
    foreach ($bad in @('short1!', 'alllowercaseletters', 'NoDigitsOrSymbols')) {
        try { & $mod { param($p) New-MvlServerAutounattend -ComputerName 'DC01' -ImageIndex 2 -AdministratorPassword $p } $bad | Out-Null }
        catch { if ($_.Exception.Message -match 'Administrator password needs') { $refused++ } }
    }
    $good = & $mod { New-MvlServerAutounattend -ComputerName 'DC01' -ImageIndex 2 -AdministratorPassword 'Lab-Pass-2026' }
    ($refused -eq 3) -and ([bool]$good)
}
Check 'the short domain name is derived from the DNS name and never equals the computer name' {
    $a = & $mod { Get-MvlNetbiosSuggestion -DomainName 'corp.lab.test' -ComputerName 'DC01' }
    $b = & $mod { Get-MvlNetbiosSuggestion -DomainName 'dc01.lab.test' -ComputerName 'DC01' }
    $c = & $mod { Get-MvlNetbiosSuggestion -DomainName 'averyveryverylongname.test' -ComputerName 'DC01' }
    ($a -eq 'CORP') -and ($b -eq 'LAB') -and ($c.Length -le 15)
}
Check 'the guest address is picked inside the host-only subnet and never collides with the host' {
    $a = & $mod { Get-MvlHostOnlySuggestion -HostAddress '198.51.100.1' -PrefixLength 24 }
    $b = & $mod { Get-MvlHostOnlySuggestion -HostAddress '198.51.100.10' -PrefixLength 24 }
    $c = & $mod { Get-MvlHostOnlySuggestion -HostAddress '198.18.5.1' -PrefixLength 16 }
    # A second domain controller must never be offered the first one's address.
    $d = & $mod { Get-MvlHostOnlySuggestion -HostAddress '198.51.100.1' -PrefixLength 24 -Taken @('198.51.100.10', '198.51.100.11') }
    $full = $false
    try { $null = & $mod { Get-MvlHostOnlySuggestion -HostAddress '198.51.100.1' -PrefixLength 28 -Taken @(10..14 | ForEach-Object { "198.51.100.$_" }) } } catch { $full = $_.Exception.Message -match 'Every address' }
    ($d.suggested -eq '198.51.100.12') -and $full -and ($a.suggested -eq '198.51.100.10') -and ($b.suggested -eq '198.51.100.11') -and ($c.suggested -eq '198.18.0.10')
}
Check 'forest names refuse a single label, a numeric top label and a too-long short name' {
    . (Join-Path $root 'src\MaterialVmLabs\Guest\ServerForest.ps1')
    $refused = 0
    foreach ($case in @(@('DC01', 'lab', 'LAB'), @('DC01', 'lab.123', 'LAB'), @('DC01', 'lab.test', 'ABCDEFGHIJKLMNOP'), @('DC01', 'lab.test', 'DC01'))) {
        try { Assert-MvlServerForestNames -ComputerName $case[0] -DomainName $case[1] -NetbiosName $case[2]; } catch { if ($_.Exception.Message -match 'forest DNS name|NetBIOS|must differ') { $refused++ } }
    }
    Assert-MvlServerForestNames -ComputerName 'DC01' -DomainName 'corp.lab.test' -NetbiosName 'CORP'
    $refused -eq 4
}
Check 'Server editions are read from the image metadata without elevation' {
    $t = Join-Path ([IO.Path]::GetTempPath()) ("mvl-wim-" + [guid]::NewGuid().ToString('N') + '.wim')
    $xml = '<WIM><IMAGE INDEX="1"><NAME>Windows Server 2025 Standard Evaluation</NAME><WINDOWS><ARCH>9</ARCH><EDITIONID>ServerStandardEval</EDITIONID><INSTALLATIONTYPE>Server Core</INSTALLATIONTYPE><VERSION><MAJOR>10</MAJOR><MINOR>0</MINOR><BUILD>26100</BUILD><SPBUILD>1742</SPBUILD></VERSION></WINDOWS></IMAGE>' +
        '<IMAGE INDEX="2"><NAME>Windows Server 2025 Standard Evaluation (Desktop Experience)</NAME><WINDOWS><ARCH>9</ARCH><EDITIONID>ServerStandardEval</EDITIONID><INSTALLATIONTYPE>Server</INSTALLATIONTYPE><VERSION><MAJOR>10</MAJOR><MINOR>0</MINOR><BUILD>26100</BUILD><SPBUILD>1742</SPBUILD></VERSION></WINDOWS></IMAGE></WIM>'
    $body = [byte[]](0xFF, 0xFE) + [Text.Encoding]::Unicode.GetBytes($xml)
    $header = [byte[]]::new(208)
    [Text.Encoding]::ASCII.GetBytes("MSWIM`0`0`0").CopyTo($header, 0)
    [BitConverter]::GetBytes([uint64]$body.Length).CopyTo($header, 72)
    [BitConverter]::GetBytes([int64]208).CopyTo($header, 80)
    [IO.File]::WriteAllBytes($t, $header + $body)
    try {
        $images = @(& $mod { param($p) Read-MvlWimImageInfo -ImagePath $p } $t)
        $editions = @(foreach ($i in $images) { & $mod { param($x) ConvertTo-MvlServerMediaEdition $x } $i })
        ($editions.Count -eq 2) -and ($editions[1].installation -eq 'Desktop Experience') -and ($editions[0].installation -eq 'Server Core') -and ($editions[1].index -eq 2)
    } finally { Remove-Item -LiteralPath $t -Force -ErrorAction SilentlyContinue }
}
Check 'the Server evaluation download points at a Microsoft fwlink and is verified like the Windows 11 media' {
    $url = & $mod { $script:MvlServerMediaCatalog['en-us'] }
    $media = Get-Content -Raw -LiteralPath (Join-Path $root 'src\MaterialVmLabs\Private\Media.ps1')
    (& $mod { param($u) Test-MvlMicrosoftHost $u } $url) -and ($media -match 'Test-MvlMediaContents \$isoPath -Server:\$Server')
}
Check 'the host sends the recovery password only sealed to the guest key and clears it afterwards' {
    $sm = Get-Content -Raw -LiteralPath (Join-Path $root 'src\MaterialVmLabs\Private\ServerMachine.ps1')
    ($sm -match 'Protect-MvlServerCredential') -and ($sm -match "WriteVar @\{ Var = \`$credentialVar; Value = '' \}") -and
        ($sm -match 'parts\[0\] -ne \[string\]\$state\.jobId') -and ($sm -notmatch 'ConvertTo-SecureString[^\n]*RecoveryPassword')
}

Check 'domain passwords are sealed to the authenticated guest key and transient host files are removed' {
    & $mod {
        . (Join-Path $script:MvlModuleRoot 'Guest\ServerCredential.ps1')
        $key = [Security.Cryptography.RSACng]::new(3072)
        $fixture = 'Az1! With spaces " & ' + [char]0x751F + ('z' * 104) + ' '
        $observed = @{ paths = @(); opened = $false; nonmatchingJobRejected = $false }
        function Invoke-MvlBackend {
            param($State, $Verb, $Params)
            switch ($Verb) {
                'Run' {
                    if ($Params.ProgramArgs -ccontains $fixture -or $Params.ProgramArgs[4] -cne 'C:\MaterialVmLabs\join-domain.ps1') { throw 'Unexpected guest script arguments.' }
                    $observed.job = [guid]$Params.ProgramArgs[-1]
                    if ((& $Params.CredentialWatch) -ne 'alive') { throw 'Domain exchange callback failed.' }
                    return [pscustomobject]@{ ExitCode = 0; StdOut = ''; StdErr = '' }
                }
                'GuestFile' { return $true }
                'FromGuest' {
                    $observed.paths += $Params.HostPath
                    [IO.File]::WriteAllText($Params.HostPath, (Export-MvlServerCredentialKey $key -DomainOperation))
                }
                'ToGuest' {
                    if ($Params.GuestPath -notlike '*.packet') { return }
                    $observed.paths += $Params.HostPath
                    $packet = [IO.File]::ReadAllText($Params.HostPath)
                    if ($packet.Contains($fixture)) { throw 'The transfer contains the password in plaintext.' }
                    try { Unprotect-MvlServerCredential ([guid]::NewGuid()) $key $packet -DomainOperation | Out-Null }
                    catch { $observed.nonmatchingJobRejected = $_.Exception.Message -like '*another provisioning job*' }
                    $value = Unprotect-MvlServerCredential $observed.job $key $packet -DomainOperation
                    try { $observed.opened = [pscredential]::new('test', $value).GetNetworkCredential().Password -ceq $fixture }
                    finally { $value.Dispose() }
                }
                default { throw 'Unexpected backend operation.' }
            }
        }
        try {
            $result = Invoke-MvlGuestWithSecret ([pscustomobject]@{ name = 'test-vm' }) -Secret $fixture -Script 'join-domain.ps1'
            return ($result.ExitCode -eq 0 -and $observed.opened -and $observed.nonmatchingJobRejected -and
                $observed.paths.Count -eq 2 -and !($observed.paths | Where-Object { Test-Path -LiteralPath $_ }))
        } finally { $key.Dispose() }
    }
}
Check 'a guest program exit code is read from vmrun text as well as from VBoxManage' {
    $a = & $mod { Get-MvlGuestExitCode ([pscustomobject]@{ StdOut = ''; StdErr = 'Error: Guest program exited with non-zero exit code: 2'; ExitCode = 255 }) }
    $b = & $mod { Get-MvlGuestExitCode ([pscustomobject]@{ StdOut = ''; StdErr = ''; ExitCode = 0 }) }
    ($a -eq 2) -and ($b -eq 0)
}
Check 'a member machine refuses a parent that is not a ready domain controller' {
    $t = Join-Path ([IO.Path]::GetTempPath()) ('mvl-home-' + [guid]::NewGuid().ToString('N'))
    $old = $env:MVL_HOME; $env:MVL_HOME = $t
    try {
        New-Item -ItemType Directory -Path (Join-Path $t 'vms\plain') -Force | Out-Null
        @{ name = 'plain'; status = 'ready'; hypervisor = 'vmware' } | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $t 'vms\plain\vm.json')
        $msg = try { & $mod { New-MvlDomainMember -Parent 'plain' -Name 'ws-01' }; '' } catch { $_.Exception.Message }
        $msg -match 'not a domain controller'
    } finally { $env:MVL_HOME = $old; Remove-Item -LiteralPath $t -Recurse -Force -ErrorAction SilentlyContinue }
}

Check 'domain acceptance binds peer checks to one pair and keeps failures distinct from missing evidence' {
    & $mod {
        $dcFixture = [pscustomobject]@{ name = 'lab-dc'; computerName = 'DC01'; address = '192.168.56.10'; domainName = 'corp.lab.test';
            status = 'ready'; hypervisor = 'virtualbox'; network = 'hostonly'; configMgr = [pscustomobject]@{ siteCode = 'LAB' } }
        $memberFixture = [pscustomobject]@{ name = 'lab-client'; computerName = 'CLIENT01'; domainName = 'corp.lab.test'; parent = 'lab-dc';
            joined = $true; status = 'ready'; hypervisor = 'virtualbox'; network = 'hostonly' }
        $trace = @{ guest = @(); powerReads = 0 }
        function Get-MvlDomainController { return $dcFixture }
        function Get-MvlState { return $memberFixture }
        function Invoke-MvlBackend {
            param($State, $Verb)
            if ($Verb -ne 'Power') { throw 'Unexpected lab mutation.' }
            $trace.powerReads++
            return 'running'
        }
        function Invoke-MvlDomainCheckGuest {
            param($State, $Arguments)
            if ($Arguments -notcontains 'DC01.corp.lab.test' -or $Arguments -notcontains '192.168.56.10') { throw 'Unbound endpoint.' }
            $trace.guest += "$($State.name):$($Arguments -contains '-Mailflow')"
            if ($State.name -eq 'lab-dc') { return [pscustomobject]@{ identity = 'passed'; directory = 'passed'; exchangeMailflow = 'passed' } }
            return [pscustomobject]@{ identity = 'passed'; dns = 'failed'; secureChannel = 'unexpected'; extra = 'fixture must not appear in output' }
        }
        $result = Test-MvlDomainLab 'lab-dc' 'lab-client'
        if ($result.ok -or ($trace.guest -join ',') -ne 'lab-dc:False,lab-client:False' -or
            ($result.checks | Where-Object check -eq 'dns').state -ne 'failed' -or
            ($result.checks | Where-Object check -eq 'secureChannel').state -ne 'unavailable' -or
            ($result | ConvertTo-Json -Depth 8) -match 'unexpected|fixture must not|exchangeMailflow') { return $false }
        $trace.guest = @()
        $null = Test-MvlDomainLab 'lab-dc' 'lab-client' -Mailflow
        if (($trace.guest -join ',') -ne 'lab-dc:True,lab-client:False') { return $false }
        $trace.guest = @(); $trace.powerReads = 0
        $dcFixture.hypervisor = 'vmware'; $memberFixture.hypervisor = 'vmware'
        $result = Test-MvlDomainLab 'lab-dc' 'lab-client'
        if ($trace.powerReads -or $trace.guest.Count -or @($result.checks | Where-Object state -ne 'unavailable').Count) { return $false }
        $memberFixture.name = 'renamed-client'
        try { Test-MvlDomainLab 'lab-dc' 'lab-client'; return $false }
        catch { if ($_.Exception.Message -notlike 'verify-domain needs a recorded ready*' -or $trace.powerReads) { throw } }
        $memberFixture.name = 'lab-client'
        $memberFixture.parent = 'other-dc'
        try { Test-MvlDomainLab 'lab-dc' 'lab-client'; return $false }
        catch { return ($_.Exception.Message -like 'verify-domain needs a recorded ready*' -and !$trace.powerReads) }
    }
}

Check 'the Server tools step accepts VMware Tools signed by Broadcom or VMware, and nothing else' {
    # Seen 2026-11-30: Workstation 26 tools are signed O=Broadcom Inc, a VMware-only rule rejected them and
    # promotion waited out its full 150 minutes.
    $t = Get-Content -Raw -LiteralPath (Join-Path $root 'src\MaterialVmLabs\Guest\ServerTools.ps1')
    if ($t -notmatch "Publisher = '([^']+)'") { return $false }
    $pub = $Matches[1]
    $rule = { param($subject) $subject -match "O=[^,]*$pub" }
    (& $rule 'CN=Broadcom Inc, O=Broadcom Inc, L=San Jose, S=California, C=US') -and (& $rule 'CN=VMware, Inc., O=VMware, Inc., L=Palo Alto') -and
        -not (& $rule 'CN=Someone, O=Someone Else, C=US')
}

Check 'the Server channel survives an empty value under ErrorActionPreference Stop' {
    # Seen 2026-11-30: rpctool printed "No value found" on stderr for the first poll, and under Stop that
    # killed the credential exchange one second after it posted its key.
    $dir = Join-Path ([IO.Path]::GetTempPath()) ('mvl-chan-' + [guid]::NewGuid().ToString('N'))
    New-Item -ItemType Directory -Path $dir | Out-Null
    $tool = Join-Path $dir 'fake-rpctool.cmd'
    Set-Content -LiteralPath $tool -Value "@echo No value found 1>&2`r`n@exit /b 1" -Encoding ASCII
    $ok = Join-Path $dir 'ok-rpctool.cmd'
    Set-Content -LiteralPath $ok -Value "@echo QUJD`r`n@exit /b 0" -Encoding ASCII
    try {
        . (Join-Path $root 'src\MaterialVmLabs\Guest\ServerChannel.ps1')
        $ErrorActionPreference = 'Stop'
        $empty = Invoke-MvlServerChannel -Hypervisor vmware -Operation get -Field Credential -ToolPath $tool
        $value = Invoke-MvlServerChannel -Hypervisor vmware -Operation get -Field Credential -ToolPath $ok
        ($null -eq $empty) -and ($value -ceq 'QUJD')
    } finally { $ErrorActionPreference = 'Stop'; Remove-Item -LiteralPath $dir -Recurse -Force -ErrorAction SilentlyContinue }
}
Check 'guest scripts never run curl or other chatty native tools under Stop without guarding stderr' {
    $t = Get-Content -Raw -LiteralPath (Join-Path $root 'src\MaterialVmLabs\Guest\role-step.ps1')
    ($t -match "function Get-Download\(\[string\]\`$Name\) \{\s+#[^\n]*\n\s+\`$ErrorActionPreference = 'Continue'")
}

Check 'the role installer log never leaks into a function return value' {
    # Seen 2026-11-30: Write-Log used Write-Output, so Get-Download returned the log line and the path.
    $t = Get-Content -Raw -LiteralPath (Join-Path $root 'src\MaterialVmLabs\Guest\role-step.ps1')
    if ($t -notmatch '(?m)^function Write-Log\(.*$') { return $false }
    $line = $Matches[0]
    $body = $line + "`n"
    $sb = [scriptblock]::Create(('$log = Join-Path ([IO.Path]::GetTempPath()) ("mvl-log-" + [guid]::NewGuid().ToString("N") + ".txt"); $Step = "t"' + "`n" + $body +
        'function Get-Thing { Write-Log "downloading"; return "C:\path.exe" }' + "`n" + '$r = @(Get-Thing 6>$null); Remove-Item $log -ErrorAction SilentlyContinue; $r'))
    $result = @(& $sb)
    ($result.Count -eq 1) -and ($result[0] -eq 'C:\path.exe')
}

Check 'the role installer runner reports a real exit code and accepts the allowed ones' {
    # Seen 2026-11-30: a deadline added with WaitForExit lost every exit code in Windows PowerShell 5.1.
    $t = Get-Content -Raw -LiteralPath (Join-Path $root 'src\MaterialVmLabs\Guest\role-step.ps1')
    if ($t -notmatch '(?ms)^function Invoke-Checked\(.*?^\}') { return $false }
    $fn = $Matches[0]
    $sb = [scriptblock]::Create("function Write-Log([string]`$m) { }`n$fn`n" + @'
$ok = Invoke-Checked "$env:SystemRoot\System32\cmd.exe" @('/c', 'exit 3') @(0, 3) 1
# Seen 2026-12-01: a tool with no arguments (extadsch.exe) failed before it started.
$none = Invoke-Checked "$env:SystemRoot\System32\hostname.exe" @() @(0) 1
if ($none -ne 0) { return $false }
$refused = try { Invoke-Checked "$env:SystemRoot\System32\cmd.exe" @('/c', 'exit 5') @(0) 1; $false } catch { $_.Exception.Message -match 'exited with 5' }
($ok -eq 3) -and $refused
'@)
    & $sb
}

Check 'a step that hits a still-unloading sign-in profile is retried, not failed' {
    # Seen 2026-12-01: the first step after a restart failed with "marked for deletion" from every CIM call.
    $guest = Get-Content -Raw -LiteralPath (Join-Path $root 'src\MaterialVmLabs\Guest\role-step.ps1')
    $hostSide = Get-Content -Raw -LiteralPath (Join-Path $root 'src\MaterialVmLabs\Private\Roles.ps1')
    ($guest -match "(?s)marked for deletion'\)\s*\{.*?exit 75") -and ($hostSide -match '\$code -eq 75 -and \$transient -lt 3')
}

Check 'roles give the sign-in account a real profile before the first step' {
    # Seen 2026-12-01: every guest sign-in on the domain controller got a temporary profile and SQL Server setup failed inside it.
    $hostSide = Get-Content -Raw -LiteralPath (Join-Path $root 'src\MaterialVmLabs\Private\Roles.ps1')
    $order = ($hostSide.IndexOf('ensure-profile.ps1') -gt 0) -and ($hostSide.IndexOf('ensure-profile.ps1') -lt $hostSide.IndexOf('$steps = $script:MvlRoleSteps'))
    $out = & "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -File (Join-Path $root 'src\MaterialVmLabs\Guest\ensure-profile.ps1')
    $order -and ($LASTEXITCODE -eq 0) -and ("$out" -match 'profile already registered')
}

Check 'the Software Center detection rule finds an app only by its reviewed display name' {
    $t = Get-Content -Raw -LiteralPath (Join-Path $root 'src\MaterialVmLabs\Guest\software-catalog.ps1')
    if ($t -notmatch '(?ms)^function New-DetectionScript\(.*?^\}') { return $false }
    . ([scriptblock]::Create($Matches[0]))
    $name = "Mvl Detection Probe $([guid]::NewGuid().ToString('N'))"
    $key = "SOFTWARE\Microsoft\Windows\CurrentVersion\Uninstall\MvlProbe-$([guid]::NewGuid().ToString('N'))"
    # Written through the provider the rule reads: a packaged terminal has its own private view of HKCU.
    $reg = @{ Namespace = 'root/default'; ClassName = 'StdRegProv' }
    $hkcu = [uint32]2147483649
    # The real script runs under the real script host, as the Configuration Manager client runs it.
    $js = Join-Path ([IO.Path]::GetTempPath()) ('mvl-detect-' + [guid]::NewGuid().ToString('N') + '.js')
    [IO.File]::WriteAllText($js, (New-DetectionScript @($name, "O'Brien's App", 'Café "x"')), [Text.Encoding]::ASCII)
    $rule = { & "$env:SystemRoot\System32\cscript.exe" //nologo //E:JScript $js }
    $before = @(& $rule)
    try {
        $null = Invoke-CimMethod @reg -MethodName CreateKey -Arguments @{ hDefKey = $hkcu; sSubKeyName = $key }
        $null = Invoke-CimMethod @reg -MethodName SetStringValue -Arguments @{ hDefKey = $hkcu; sSubKeyName = $key; sValueName = 'DisplayName'; sValue = $name }
        $after = @(& $rule)
        # Seen 2026-12-01: Sandboxie-Plus registers itself as "Sandboxie-Plus v1.18.2".
        $suffixed = foreach ($x in ' v1.18.2', ' 0.104.1', ' version 0.9', ' (x64 en-US)', ' Valley', 's', ' v', ' Version') {
            $null = Invoke-CimMethod @reg -MethodName SetStringValue -Arguments @{ hDefKey = $hkcu; sSubKeyName = $key; sValueName = 'DisplayName'; sValue = "$name$x" }
            [int][bool]@(& $rule).Count
        }
    } finally { $null = Invoke-CimMethod @reg -MethodName DeleteKey -Arguments @{ hDefKey = $hkcu; sSubKeyName = $key }; Remove-Item -LiteralPath $js -ErrorAction SilentlyContinue }
    if ($t -match 'ScriptLanguage PowerShell') { return $false }
    ($before.Count -eq 0) -and ($after.Count -eq 1) -and ($after[0] -eq 'Installed') -and (($suffixed -join '') -eq '11110000')
}

Check 'the role reads the domain without the AD drive and waits for AD Web Services' {
    # Seen 2026-12-01: loading the ActiveDirectory module failed creating its AD: drive right after the schema changed.
    $t = Get-Content -Raw -LiteralPath (Join-Path $root 'src\MaterialVmLabs\Guest\network.ps1')
    if ($t -notmatch '(?ms)^function Get-Domain \{.*?^\}') { return $false }
    $fn = $Matches[0]
    ($fn.IndexOf('$env:ADPS_LoadDefaultDrive = 0') -ge 0) -and ($fn.IndexOf('$env:ADPS_LoadDefaultDrive') -lt $fn.IndexOf('Import-Module ActiveDirectory')) -and ($fn -match 'Get-ADDomain') -and ($fn -match '-ge 36') -and ((Get-Content -Raw -LiteralPath (Join-Path $root 'src\MaterialVmLabs\Guest\software-catalog.ps1')) -notmatch 'Get-ADDomain')
}

Check 'Configuration Manager prerequisite files are verified as a set and a stalled download is retried' {
    # Seen 2026-12-01: setupdl timed out on one file; the old check only asked whether the folder was empty.
    $t = Get-Content -Raw -LiteralPath (Join-Path $root 'src\MaterialVmLabs\Guest\role-step.ps1')
    # Seen 2026-12-01 too: setupdl /VERIFY opened a dialog and waited 24 minutes, so it must never be used.
    ($t -notmatch "'/VERIFY'") -and ($t -match "@\('/NOUI', \`$pre\)") -and ($t -match '\$stuck -ge 3') -and ($t -match 'Wait-Internet') -and ($t -notmatch "-not \(Get-ChildItem \`$pre")
}

Check 'only the prerequisite files setupdl reports as not valid are removed' {
    $t = Get-Content -Raw -LiteralPath (Join-Path $root 'src\MaterialVmLabs\Guest\role-step.ps1')
    if ($t -notmatch '(?ms)^function Get-InvalidPrerequisiteFiles\(.*?^\}') { return $false }
    . ([scriptblock]::Create($Matches[0]))
    $log = Join-Path ([IO.Path]::GetTempPath()) ('mvl-setupdl-' + [guid]::NewGuid().ToString('N') + '.log')
    try {
        $old = "INFO: Downloaded file 'C:\MaterialVmLabs\roles\configmgr\prereqs\old.exe' is not valid  `$`$<Configuration Manager Setup><12-01-2026>`r`n"
        Set-Content -LiteralPath $log -Value $old -NoNewline
        $start = (Get-Item $log).Length
        Add-Content -LiteralPath $log -Value @(
            "INFO: Verifying hash for file 'C:\MaterialVmLabs\roles\configmgr\prereqs\NDP462-KB3151800-x86-x64-AllOS-ENU.exe'  `$`$<Configuration Manager Setup>",
            "INFO: Downloaded file 'C:\MaterialVmLabs\roles\configmgr\prereqs\NDP462-KB3151800-x86-x64-AllOS-ENU.exe' is not valid  `$`$<Configuration Manager Setup>",
            "INFO: Downloaded file 'C:\Windows\System32\kernel32.dll' is not valid  `$`$<x>",
            "INFO: Downloaded file 'C:\MaterialVmLabs\roles\configmgr\prereqs\..\..\x.exe' is not valid  `$`$<x>")
        $r = @(Get-InvalidPrerequisiteFiles $log $start)
        ($r.Count -eq 1) -and ($r[0] -eq 'C:\MaterialVmLabs\roles\configmgr\prereqs\NDP462-KB3151800-x86-x64-AllOS-ENU.exe')
    } finally { Remove-Item -LiteralPath $log -ErrorAction SilentlyContinue }
}

Check 'a guest download waits out a dropped connection and finishes, but a 404 fails at once' {
    # The user can turn Wi-Fi off and on during a multi-gigabyte install (2026-12-01): the download must wait, not fail.
    $dir = Join-Path ([IO.Path]::GetTempPath()) ('mvl-net-' + [guid]::NewGuid().ToString('N'))
    $null = New-Item -ItemType Directory -Path $dir
    $l = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback, 0); $l.Start(); $port = $l.LocalEndpoint.Port; $l.Stop()
    $serve = {
        param($port, $status)
        $srv = [Net.Sockets.TcpListener]::new([Net.IPAddress]::Loopback, $port); $srv.Start()
        try {
            $c = $srv.AcceptTcpClient(); $s = $c.GetStream(); $buf = New-Object byte[] 4096; [void]$s.Read($buf, 0, 4096)
            $body = if ($status -eq 200) { 'hello' } else { 'gone' }
            $msg = [Text.Encoding]::ASCII.GetBytes("HTTP/1.1 $status X`r`nContent-Length: $($body.Length)`r`nConnection: close`r`n`r`n$body")
            $s.Write($msg, 0, $msg.Length); $s.Flush(); $c.Close()
        } finally { $srv.Stop() }
    }
    $script:waits = 0
    $jobs = @()
    try {
        . (Join-Path $root 'src\MaterialVmLabs\Guest\network.ps1')
        function Write-Log([string]$m) { }
        function Start-Sleep { }   # keep the check fast; the real waits are not what is being tested
        # Nothing is listening yet, so curl fails with a connection error. "The internet comes back" by starting the server.
        function Wait-Internet([string]$HostName) { $script:waits++; $script:job = Start-Job -ScriptBlock $serve -ArgumentList $port, 200; Microsoft.PowerShell.Utility\Start-Sleep -Milliseconds 1500 }
        $ok = Join-Path $dir 'ok.bin'
        Save-Url "http://127.0.0.1:$port/f" $ok
        $jobs += $script:job
        $finished = ((Get-Content -LiteralPath $ok -Raw) -eq 'hello') -and ($script:waits -ge 1)
        # A real answer is not a network problem: a 404 must not wait.
        $script:waits = 0
        $jobs += Start-Job -ScriptBlock $serve -ArgumentList $port, 404
        Microsoft.PowerShell.Utility\Start-Sleep -Milliseconds 1500
        $refused = try { Save-Url "http://127.0.0.1:$port/g" (Join-Path $dir 'g.bin'); $false } catch { $_.Exception.Message -match 'curl exit 22' }
        $finished -and $refused -and ($script:waits -eq 0)
    } finally {
        $jobs | Where-Object { $_ } | Remove-Job -Force -ErrorAction SilentlyContinue
        Remove-Item -LiteralPath $dir -Recurse -Force -ErrorAction SilentlyContinue
    }
}

Check 'host media and Linux image downloads go through the network-tolerant downloader' {
    $media = Get-Content -Raw -LiteralPath (Join-Path $root 'src\MaterialVmLabs\Private\Media.ps1')
    $linux = Get-Content -Raw -LiteralPath (Join-Path $root 'src\MaterialVmLabs\Private\Linux.ps1')
    $common = Get-Content -Raw -LiteralPath (Join-Path $root 'src\MaterialVmLabs\Private\Common.ps1')
    ($media -match 'Save-MvlDownload') -and ($linux -match 'Save-MvlDownload') -and ($media -notmatch "'--retry', '5'") -and ($linux -notmatch "'--retry', '5'") -and ($common -match '--speed-time') -and ($common -notmatch '--max-time')
}

Check 'the Configuration Manager download is extracted with the 7-Zip silent switches' {
    # Seen 2026-12-01: '-s -d' opened the 7-Zip folder dialog in session 0 and the install waited 49 minutes.
    $t = Get-Content -Raw -LiteralPath (Join-Path $root 'src\MaterialVmLabs\Guest\role-step.ps1')
    ($t -match "Get-Download 'ConfigMgr\.exe'\) @\('-y', `"-o\`$cm`"\)") -and ($t -notmatch "Get-Download 'ConfigMgr\.exe'\) @\('-s'")
}

Check 'the Software Center catalog is a re-runnable step after Configuration Manager' {
    $roles = Get-Content -Raw -LiteralPath (Join-Path $root 'src\MaterialVmLabs\Private\Roles.ps1')
    $step = Get-Content -Raw -LiteralPath (Join-Path $root 'src\MaterialVmLabs\Guest\role-step.ps1')
    ($roles -match "catalog\s+= @\('network', 'catalog', 'cleanup'\)") -and ($roles -match "notcontains 'configmgr'") -and ($step -match "'catalog' \{") -and ($step -match "ValidateSet\('exchange', 'configmgr', 'catalog'\)")
}

Check 'a golden image encrypted to this PC''s public key opens only through its sealed private key' {
    if (-not (Get-Command node.exe -ErrorAction SilentlyContinue)) { return 'skip' }   # needs Node.js on PATH
    $home0 = $env:MVL_HOME
    $dir = Join-Path ([IO.Path]::GetTempPath()) ('mvl-goldkey-' + [guid]::NewGuid().ToString('N'))
    try {
        $env:MVL_HOME = $dir
        $key = & $mod { Get-MvlGoldenKey }
        $again = & $mod { Get-MvlGoldenKey }
        $image = Join-Path $dir 'image.bin'; $enc = Join-Path $dir 'enc'; $out = Join-Path $dir 'restored.bin'
        $bytes = New-Object byte[] 70000; (New-Object Random 7).NextBytes($bytes); [IO.File]::WriteAllBytes($image, $bytes)
        # The runner side: only the public half is available to it.
        & node.exe (Join-Path $root 'src\MaterialVmLabs\Golden\golden-crypto.mjs') encrypt $image $enc $key.publicKeyPath 20000 | Out-Null
        if ($LASTEXITCODE -ne 0) { return $false }
        & $mod { param($m, $o) Unprotect-MvlGoldenImage -Manifest $m -Output $o } (Join-Path $enc 'golden.manifest.json') $out 6>$null
        $same = [Linq.Enumerable]::SequenceEqual([byte[]][IO.File]::ReadAllBytes($out), [byte[]]$bytes)
        # Nothing under the key folder may hold the private key in readable form.
        $leak = Get-ChildItem -LiteralPath (Join-Path $dir 'golden-key') -File | Where-Object { [Text.Encoding]::ASCII.GetString([IO.File]::ReadAllBytes($_.FullName)) -match 'PRIVATE KEY' }
        $same -and ($key.keyId -eq $again.keyId) -and ($key.keyId -match '\A[0-9a-f]{16}\z') -and -not $leak
    } finally {
        $env:MVL_HOME = $home0
        Remove-Item -LiteralPath $dir -Recurse -Force -ErrorAction SilentlyContinue
    }
}

Check 'Configuration Manager steps make the site drive themselves instead of assuming it exists' {
    # Seen 2026-12-01: right after an unattended install, "A drive with the name 'LAB' does not exist".
    $site = Get-Content -Raw -LiteralPath (Join-Path $root 'src\MaterialVmLabs\Guest\configmgr-site.ps1')
    $step = Get-Content -Raw -LiteralPath (Join-Path $root 'src\MaterialVmLabs\Guest\role-step.ps1')
    $cat = Get-Content -Raw -LiteralPath (Join-Path $root 'src\MaterialVmLabs\Guest\software-catalog.ps1')
    $roles = Get-Content -Raw -LiteralPath (Join-Path $root 'src\MaterialVmLabs\Private\Roles.ps1')
    ($site -match 'New-PSDrive -Name \$SiteCode -PSProvider CMSite') -and
    ($step -match 'Enter-CMSite \$SiteCode') -and ($cat -match 'Enter-CMSite \$SiteCode') -and
    ($step -notmatch 'Set-Location "\$\(\$SiteCode\):"') -and ($cat -notmatch 'Set-Location "\$\(\$SiteCode\):"') -and
    ($roles -match "Guest\\configmgr-site\.ps1")
}

Check 'retrying a role that already ran does not need room for the whole install again' {
    # Seen 2026-12-01: a retry of the last step was refused for 51 GB free against 60 GB.
    $t = Get-Content -Raw -LiteralPath (Join-Path $root 'src\MaterialVmLabs\Private\Roles.ps1')
    ($t -match '\$resuming = .*roleInstall\.role -eq \$Role') -and ($t -match '\$again = \$Role -eq ''catalog'' .*softwareCatalog') -and ($t -match 'if \(\$resuming -or \$again\) \{ 15GB \}') -and ((Get-Content -Raw -LiteralPath (Join-Path $root 'src\MaterialVmLabs\Guest\software-catalog.ps1')) -match '\{ 10GB \} else \{ 30GB \}')
}

Check 'a suspended machine is recognised, and a role never changes its settings while it is suspended' {
    # Seen 2026-12-01: Windows restarted this PC and VMware suspended the machine in the middle of a role.
    $mod = Get-Module MaterialVmLabs
    $d = Join-Path ([IO.Path]::GetTempPath()) ('mvl-susp-' + [guid]::NewGuid().ToString('N'))
    New-Item -ItemType Directory -Path $d | Out-Null
    try {
        $vmx = Join-Path $d 'a.vmx'
        Set-Content -LiteralPath $vmx -Value 'memsize = "4096"', 'checkpoint.vmState = "a-1.vmss"'
        $gone = & $mod { param($p) Test-MvlVmwareSuspended $p } $vmx
        Set-Content -LiteralPath (Join-Path $d 'a-1.vmss') -Value 'x'
        $yes = & $mod { param($p) Test-MvlVmwareSuspended $p } $vmx
        Set-Content -LiteralPath $vmx -Value 'checkpoint.vmState = ""'
        $empty = & $mod { param($p) Test-MvlVmwareSuspended $p } $vmx
        # The real stop: a suspended machine is started first, then asked to shut down.
        $order = & $mod {
            $script:calls = @(); $script:pw = 'suspended'
            function Get-MvlState { [pscustomobject]@{ name = 'x'; hypervisor = 'vmware' } }
            function Invoke-MvlBackend { param($s, $op, $p) switch ($op) { 'Power' { $script:pw } 'Start' { $script:calls += 'Start'; $script:pw = 'running' } 'ToolsReady' { $true } 'Stop' { $script:calls += 'Stop'; $script:pw = 'off' } } }
            function Wait-MvlCondition { }; function Write-MvlPhase { }
            Stop-MvlMachine x
            $script:calls -join ','
        }
        $roles = Get-Content -Raw -LiteralPath (Join-Path $root 'src\MaterialVmLabs\Private\Roles.ps1')
        (-not $gone) -and $yes -and (-not $empty) -and ($order -eq 'Start,Stop') -and ($roles -match 'Power\) -ne ''off''\) \{ Stop-MvlMachine \$Name -ShutdownMinutes 60')
    } finally { Remove-Item -LiteralPath $d -Recurse -Force }
}

Check 'a guest program that vanished is noticed instead of waited for forever' {
    # Seen 2026-12-01: an update's second restart left vmrun waiting 87 minutes for a program that was gone.
    $mod = Get-Module MaterialVmLabs
    & $mod {
        $cmd = "$env:SystemRoot\System32\ping.exe"
        $sw = [Diagnostics.Stopwatch]::StartNew()
        $gone = Invoke-MvlNative -FilePath $cmd -ArgumentList '-n', '40', '127.0.0.1' -AllowFailure -WatchSeconds 1 -Watch { 'gone' }
        $fast = $sw.Elapsed.TotalSeconds -lt 15
        $script:turn = 0
        $alive = Invoke-MvlNative -FilePath $cmd -ArgumentList '-n', '5', '127.0.0.1' -AllowFailure -WatchSeconds 1 -Watch { $script:turn++; if ($script:turn % 2) { 'gone' } else { 'unknown' } }
        $late = Invoke-MvlNative -FilePath $cmd -ArgumentList '-n', '40', '127.0.0.1' -AllowFailure -TimeoutSeconds 1
        function Get-MvlGuestSignIn { [pscustomobject]@{ qualified = 'MAIL\Administrator' } }
        function Invoke-MvlVmrunGuest { [pscustomobject]@{ ExitCode = $script:lpCode; StdOut = $script:lpOut; StdErr = '' } }
        $st = [pscustomobject]@{ vmPath = 'x' }; $prog = 'C:\Windows\System32\WindowsPowerShell\v1.0\powershell.exe'
        $script:lpCode = 0; $script:lpOut = "Process list: 2`r`npid=4, owner=NT AUTHORITY\SYSTEM, cmd=powershell.exe`r`npid=9, owner=MAIL\Administrator, cmd=powershell.exe`r`n"
        $a = Get-MvlVmwareGuestProgramState -State $st -Program $prog
        $script:lpOut = "Process list: 1`r`npid=4, owner=NT AUTHORITY\SYSTEM, cmd=powershell.exe`r`n"
        $b = Get-MvlVmwareGuestProgramState -State $st -Program $prog
        $script:lpCode = 1; $script:lpOut = 'Error: The VMware Tools are not running'
        $c = Get-MvlVmwareGuestProgramState -State $st -Program $prog
        ($gone.ExitCode -eq 74) -and $fast -and ($alive.ExitCode -eq 0) -and ($late.ExitCode -eq 124) -and ((Get-MvlGuestExitCode $gone) -eq 74) -and ("$a $b $c" -eq 'alive gone unknown')
    }
}

Check 'a half-finished Exchange install is never taken for a finished one, and Setup is continued while it gets further' {
    # Seen 2026-12-01: a failed install left MSExchangeServiceHost running, which the next try took as proof.
    $t = Get-Content -Raw -LiteralPath (Join-Path $root 'src\MaterialVmLabs\Guest\role-step.ps1')
    foreach ($fn in 'Get-ExchangeSetupState', 'Clear-ExchangeSetupMark', 'Invoke-ExchangeSetup') {
        if ($t -notmatch "(?ms)^function $fn\(.*?^\}") { return $false }
        . ([scriptblock]::Create($Matches[0]))
    }
    if ($t -match 'if \(Get-Service MSExchangeServiceHost -ErrorAction SilentlyContinue\) \{ Write-Log ''Exchange already') { return $false }
    $k = 'HKCU:\Software\mvl-test-' + [guid]::NewGuid().ToString('N')
    try {
        $none = (Get-ExchangeSetupState $k).State
        foreach ($r in 'AdminTools', 'HubTransportRole', 'ClientAccessRole', 'MailboxRole', 'CafeRole', 'FrontendTransportRole') {
            New-Item -Path (Join-Path $k $r) -Force | Out-Null
            New-ItemProperty -Path (Join-Path $k $r) -Name UnpackedVersion -Value '15.2' | Out-Null
        }
        New-ItemProperty -Path (Join-Path $k 'ClientAccessRole') -Name Watermark -Value 'ClientAccessComponent___UnlockModulesInAppHost' | Out-Null
        $half = Get-ExchangeSetupState $k
        foreach ($r in 'AdminTools', 'HubTransportRole', 'ClientAccessRole', 'MailboxRole', 'CafeRole', 'FrontendTransportRole') { New-ItemProperty -Path (Join-Path $k $r) -Name ConfiguredVersion -Value '15.2' | Out-Null }
        $marked = (Get-ExchangeSetupState $k).State
        # Seen 2026-12-01: Setup refused three times in a row because the mark was still there.
        function Write-Log([string]$m) { }
        New-ItemProperty -Path (Join-Path $k 'ClientAccessRole') -Name Action -Value Install | Out-Null
        Clear-ExchangeSetupMark $k
        $left = @((Get-ItemProperty -Path (Join-Path $k 'ClientAccessRole')).PSObject.Properties.Name | Where-Object { $_ -in 'Watermark', 'Action' }).Count
        $full = (Get-ExchangeSetupState $k).State
    } finally { Remove-Item -Path $k -Recurse -Force -ErrorAction SilentlyContinue }
    function Write-Log([string]$m) { }
    function Start-Sleep { }
    $script:runs = 0; $script:cleared = 0
    function Clear-ExchangeSetupMark { $script:cleared++ }
    function Get-ExchangeSetupState { if ($script:runs -ge 3) { [pscustomobject]@{ State = 'installed'; Watermark = '' } } else { [pscustomobject]@{ State = 'partial'; Watermark = "task$($script:runs)" } } }
    Invoke-ExchangeSetup { $script:runs++; if ($script:runs -lt 3) { throw 'Setup.exe exited with 1.' } }
    $further = $script:runs -eq 3 -and $script:cleared -eq 3 -and $left -eq 0
    $script:runs = 0
    function Get-ExchangeSetupState { [pscustomobject]@{ State = 'partial'; Watermark = 'same' } }
    $stopped = try { Invoke-ExchangeSetup { $script:runs++; throw 'Setup.exe exited with 1.' }; $false } catch { $_.Exception.Message -match 'three times at ''same''' }
    ($none -eq 'none') -and ($half.State -eq 'partial') -and ($half.Watermark -like '*UnlockModules*') -and ($marked -eq 'partial') -and ($full -eq 'installed') -and $further -and $stopped -and ($script:runs -eq 3)
}

Check 'making mailboxes waits for the directory service first' {
    # Seen 2026-12-01: Exchange was installed and the next step failed 90 seconds after the restart.
    $t = Get-Content -Raw -LiteralPath (Join-Path $root 'src\MaterialVmLabs\Guest\role-step.ps1')
    $wait = $t.IndexOf('$forest = (Get-Domain).DNSRoot'); $use = $t.IndexOf('foreach ($u in Get-ADUser')
    ($wait -gt 0) -and ($use -gt $wait)
}

Check 'a role counts as installed only after its baseline is saved, and nobody else starts the machine before that' {
    # Seen 2026-12-01: the record said installed while the old baseline was still being merged.
    $t = Get-Content -Raw -LiteralPath (Join-Path $root 'src\MaterialVmLabs\Private\Roles.ps1')
    $base = $t.IndexOf('Update-MvlBaseline $Name'); $gone = $t.IndexOf("Properties.Remove('roleInstall')")
    $mod = Get-Module MaterialVmLabs
    $refused = & $mod {
        function Get-MvlState { [pscustomobject]@{ name = 'x'; status = 'ready'; hypervisor = 'vmware' } }
        function Get-MvlRoleInstallState { [pscustomobject]@{ Running = $true; OwnerId = $PID + 1; Role = 'exchange'; Step = 'baseline' } }
        function Invoke-MvlBackend { throw 'touched the machine' }
        try { Start-MvlMachine x; $false } catch { $_.Exception.Message -match 'is being given a role \(exchange, step baseline\)' }
    }
    ($base -gt 0) -and ($gone -gt $base) -and $refused
}

Check 'Exchange mail uses a domain it accepts, and is ready only when a real message arrives' {
    # Seen 2026-12-01: every lab domain ends in .test, and Exchange refused all mail to it.
    $t = Get-Content -Raw -LiteralPath (Join-Path $root 'src\MaterialVmLabs\Guest\role-step.ps1')
    foreach ($fn in 'Get-MailDomain', 'Send-ProofMail') {
        if ($t -notmatch "(?ms)^function $fn\(.*?^\}") { return $false }
        . ([scriptblock]::Create($Matches[0]))
    }
    $names = ((Get-MailDomain 'mail.lab.test'), (Get-MailDomain 'a.example'), (Get-MailDomain 'corp.contoso.com'), (Get-MailDomain 'test.lab.local')) -join ' '
    function Write-Log([string]$m) { }; function Start-Sleep { }; function Send-MailMessage { }
    function Get-MessageTrackingLog { [pscustomobject]@{ EventId = 'RECEIVE'; RecipientStatus = '' }; [pscustomobject]@{ EventId = $script:ev; RecipientStatus = '501 5.1.4 reserved' } }
    $script:ev = 'DELIVER'; $ok = try { Send-ProofMail 'a@b.internal'; $true } catch { $false }
    $script:ev = 'FAIL'; $no = try { Send-ProofMail 'a@b.internal'; $false } catch { $_.Exception.Message -match 'refused: 501' }
    $script:ev = 'SEND'; $never = try { Send-ProofMail 'a@b.internal'; $false } catch { $_.Exception.Message -match 'not delivered within' }
    ($names -eq 'mail.lab.internal a.internal corp.contoso.com test.lab.local') -and $ok -and $no -and $never -and ($t.IndexOf('Send-ProofMail "$(') -gt $t.IndexOf('Update-EmailAddressPolicy'))
}

Check 'a domain controller that is still starting is asked again instead of failing on its own password' {
    # Seen 2026-12-01: "Invalid user name or password for the guest OS" seconds after the start.
    $mod = Get-Module MaterialVmLabs
    & $mod {
        function Get-MvlHypervisorForState { [pscustomobject]@{ Vmrun = 'x' } }; function Unprotect-MvlSecret { 'p' }
        function Get-MvlGuestSignIn { [pscustomobject]@{ qualified = 'A\Administrator' } }; function Start-Sleep { }
        $script:n = 0; $script:until = 3
        function Invoke-MvlNative { $script:n++; if ($script:n -lt $script:until) { [pscustomobject]@{ ExitCode = -1; StdOut = 'Error: Invalid user name or password for the guest OS'; StdErr = '' } } else { [pscustomobject]@{ ExitCode = 0; StdOut = 'ok'; StdErr = '' } } }
        $dc = [pscustomobject]@{ name = 'x'; profile = 'server-forest' }; $pc = [pscustomobject]@{ name = 'y' }
        $ok = (Invoke-MvlVmrunGuest $dc @('a')).StdOut -eq 'ok' -and $script:n -eq 3
        $script:n = 0; $plain = try { Invoke-MvlVmrunGuest $pc @('a') | Out-Null; $false } catch { $script:n -eq 1 -and $_.Exception.Message -match 'Invalid user name' }
        $script:n = 0; $script:until = 999; $wrong = try { Invoke-MvlVmrunGuest $dc @('a') | Out-Null; $false } catch { $script:n -eq 20 }
        $script:n = 0; $quiet = (Invoke-MvlVmrunGuest $pc @('a') -AllowFailure).ExitCode -eq -1
        $ok -and $plain -and $wrong -and $quiet
    }
}

Check 'Configuration Manager is ready only when its management point answers' {
    # Seen 2026-12-01: the role ended while the site was still installing it.
    $t = Get-Content -Raw -LiteralPath (Join-Path $root 'src\MaterialVmLabs\Guest\role-step.ps1')
    if ($t -notmatch '(?ms)^function Wait-ManagementPoint\(.*?^\}') { return $false }
    . ([scriptblock]::Create($Matches[0]))
    function Write-Log([string]$m) { }; function Start-Sleep { }
    $script:n = 0
    function Invoke-WebRequest { $script:n++; if ($script:n -lt 4) { throw '404 - Not Found' }; [pscustomobject]@{ StatusCode = 200 } }
    $ok = try { Wait-ManagementPoint; $script:n -eq 4 } catch { $false }
    function Invoke-WebRequest { throw '404 - Not Found' }
    $never = try { Wait-ManagementPoint -Minutes 0; $false } catch { $_.Exception.Message -match 'did not answer within 0 minutes \(404' }
    $ok -and $never -and ($t -match "(?m)^\s+Wait-ManagementPoint\s*$")
}

Check 'only an interrupted role install counts as interrupted: not a running, failed or cancelled one' {
    $mod = Get-Module MaterialVmLabs
    $d = Join-Path ([IO.Path]::GetTempPath()) ('mvl-ri-' + [guid]::NewGuid().ToString('N'))
    New-Item -ItemType Directory -Path $d | Out-Null
    try {
        $mine = (Get-Process -Id $PID).StartTime.ToUniversalTime().ToString('o')
        $ask = { param($ri, $dir) & $mod { param($ri, $dir) function Get-MvlVmDir { $dir }; Get-MvlRoleInstallState ([pscustomobject]@{ name = 'x'; roleInstall = $ri }) } $ri $dir }
        $running = & $ask ([pscustomobject]@{ role = 'exchange'; pid = $PID; pidStartedUtc = $mine }) $d
        $reused = & $ask ([pscustomobject]@{ role = 'exchange'; pid = $PID; pidStartedUtc = '2020-01-01T00:00:00Z' }) $d
        $failed = & $ask ([pscustomobject]@{ role = 'exchange'; pid = 999999; pidStartedUtc = $mine; error = 'boom' }) $d
        $gone = & $ask ([pscustomobject]@{ role = 'exchange'; pid = 999999; pidStartedUtc = $mine; organization = 'Corp Lab' }) $d
        $old = & $ask ([pscustomobject]@{ role = 'exchange'; step = 'update' }) $d
        Set-Content -LiteralPath (Join-Path $d 'role-cancelled') -Value 'x'
        $cancelled = & $ask ([pscustomobject]@{ role = 'exchange'; pid = 999999; pidStartedUtc = $mine }) $d
        $running.Running -and (-not $running.Interrupted) -and $reused.Interrupted -and (-not $failed.Interrupted) -and $gone.Interrupted -and ($gone.Organization -eq 'Corp Lab') -and (-not $old.Interrupted) -and (-not $cancelled.Interrupted)
    } finally { Remove-Item -LiteralPath $d -Recurse -Force }
}

Check 'the failure screen never shows the CLI''s raw JSON result line' {
    # Seen 2026-12-01: the stop screen showed {"error":...,"ok":false} instead of the message.
    $t = Get-Content -Raw -LiteralPath (Join-Path $root 'companion\src\shared\mvl-cli.js')
    ($t -match 'filter\(\(l\) => l && !/\^\\s\*\\\{\.\*"ok"') -and ($t -match 'tail\.push\(error\)')
}

Check 'a Configuration Manager change that was already made is accepted, any other error is passed on' {
    $t = Get-Content -Raw -LiteralPath (Join-Path $root 'src\MaterialVmLabs\Guest\configmgr-site.ps1')
    if ($t -notmatch '(?ms)^function Invoke-OnceOk\(.*?^\}') { return $false }
    . ([scriptblock]::Create($Matches[0]))
    function Write-Log([string]$m) { }
    $accepted = try { Invoke-OnceOk { throw 'The boundary is already a member of the group.' }; $true } catch { $false }
    $passed = try { Invoke-OnceOk { throw 'Access is denied.' }; $false } catch { $_.Exception.Message -eq 'Access is denied.' }
    $step = Get-Content -Raw -LiteralPath (Join-Path $root 'src\MaterialVmLabs\Guest\role-step.ps1')
    $accepted -and $passed -and ($step -match 'Invoke-OnceOk \{ Add-CMBoundaryToGroup')
}

Check 'Exchange waits for its services and database, and small installers have short deadlines' {
    $t = Get-Content -Raw -LiteralPath (Join-Path $root 'src\MaterialVmLabs\Guest\role-step.ps1')
    ($t -match "'MSExchangeADTopology', 'MSExchangeIS'") -and ($t -match 'Get-MailboxDatabase -Identity DB01 -Status') -and
    ($t.IndexOf('MSExchangeADTopology') -lt $t.IndexOf('Add-PSSnapin Microsoft.Exchange')) -and
    ($t -notmatch '@\(0, 1638, 3010\) \| Out-Null') -and ($t -match '(?m)^\$env:ADPS_LoadDefaultDrive = 0')
}

Check 'the golden producer has only a public key and generates a fresh credential for both modes' {
    $b = Get-Content -Raw -LiteralPath (Join-Path $root 'src/MaterialVmLabs/Private/GoldenBuild.ps1')
    $w = Get-Content -Raw -LiteralPath (Join-Path $root 'src/MaterialVmLabs/Golden/template/golden-image.yml')
    $d = Get-Content -Raw -LiteralPath (Join-Path $root 'src/MaterialVmLabs/Golden/template/golden-dispatch.yml')
    (($b + $w + $d) -notmatch 'MVL_GOLDEN_ADMIN_PASSWORD|GOLDEN_VOCABULARY') -and
    ($b -match "'secret', 'set', 'MVL_GOLDEN_PUBLIC_KEY'") -and ($b -notmatch "local-report|golden-local-words") -and
    ($w -match "(?s)Generate a temporary guest setup credential\s+if: inputs\.kind != 'test'\s+run:.*?openssl rand -hex 24") -and
    ($w -match '--redact report-redact') -and ($w -match '"reportPrivacy":"neutral-v1"')
}

Check 'a legacy golden builder must be refreshed before any publication dispatch' {
    & $mod {
        function Get-MvlGoldenState { [pscustomobject]@{ repo = 'fixture/builder'; adminPassword = $true } }
        function Invoke-MvlGh { throw 'A legacy builder must not be dispatched.' }
        foreach ($kind in 'test', 'configmgr', 'exchange') {
            $blocked = try { Start-MvlGoldenBuild -Kind $kind | Out-Null; $false }
            catch { $_.Exception.Message -match 'Refresh the golden builder' }
            if (-not $blocked) { return $false }
        }
        $true
    }
}

Check 'a running golden image build is remembered across app restarts and forgotten with its result when it ends' {
    $home0 = $env:MVL_HOME
    $dir = Join-Path ([IO.Path]::GetTempPath()) ('mvl-goldrun-' + [guid]::NewGuid().ToString('N'))
    try {
        $env:MVL_HOME = $dir
        $null = New-Item -ItemType Directory -Path $dir
        & $mod { Save-MvlGoldenState ([pscustomobject]@{ repo = 'someone/images'; keyId = 'k' }) }
        & $mod { Set-MvlGoldenRunRecord -Kind configmgr -Run ([pscustomobject]@{ databaseId = 123; url = 'https://example.invalid/runs/123' }) }
        $mid = & $mod { Get-MvlGoldenState }
        & $mod { Set-MvlGoldenRunRecord -Kind configmgr -Clear -Conclusion failure }
        $end = & $mod { Get-MvlGoldenState }
        $app = Get-Content -Raw -LiteralPath (Join-Path $root 'companion\renderer\manager\app.js')
        ($mid.builds.configmgr.runId -eq 123) -and ($mid.repo -eq 'someone/images') -and
        (-not $end.builds.PSObject.Properties['configmgr']) -and ($end.lastBuilds.configmgr.conclusion -eq 'failure') -and ($end.lastBuilds.configmgr.runId -eq 123) -and
        ($app -match 'startJob\(`Follow \$\{label\} golden image build') -and ($app -match 'goldenFollowing\.has\(kind\)')
    } finally {
        $env:MVL_HOME = $home0
        Remove-Item -LiteralPath $dir -Recurse -Force -ErrorAction SilentlyContinue
    }
}

Check 'golden image parts stay under the smallest GitHub size limit' {
    $w = Get-Content -Raw -LiteralPath (Join-Path $root 'src\MaterialVmLabs\Golden\template\golden-image.yml')
    ($w -match 'find "\$WORK/out" -type f -size \+2097151k') -and ($w -match '1073741824')
}

Check 'the role installer runner keeps a spaced value as one argument' {
    # Seen 2026-12-01: /SQLSVCACCOUNT=NT AUTHORITY\SYSTEM reached SQL Server setup as two arguments.
    $t = Get-Content -Raw -LiteralPath (Join-Path $root 'src\MaterialVmLabs\Guest\role-step.ps1')
    if ($t -notmatch '(?ms)^function Invoke-Checked\(.*?^\}') { return $false }
    $fn = $Matches[0]
    $dir = Join-Path ([IO.Path]::GetTempPath()) ('mvl-args-' + [guid]::NewGuid().ToString('N'))
    $null = New-Item -ItemType Directory -Path $dir
    $probe = Join-Path $dir 'count.ps1'; $out = Join-Path $dir 'count.txt'
    Set-Content -LiteralPath $probe -Value ('$args.Count | Set-Content -LiteralPath ''' + $out + '''')
    $sb = [scriptblock]::Create("function Write-Log([string]`$m) { }`n$fn`n" + '$null = Invoke-Checked "$env:SystemRoot\System32\WindowsPowerShell\v1.0\powershell.exe" @(''-NoProfile'', ''-ExecutionPolicy'', ''Bypass'', ''-File'', $args[0], ''/A=NT AUTHORITY\SYSTEM'', ''/B=plain'') @(0) 2')
    try { & $sb $probe; ((Get-Content -LiteralPath $out -Raw).Trim() -eq '2') } finally { Remove-Item -LiteralPath $dir -Recurse -Force -ErrorAction SilentlyContinue }
}

Check 'the Configuration Manager client only counts as installed when the site manages it' {
    # A running service alone used to pass; every one of these parts has to be true.
    $t = Get-Content -Raw -LiteralPath (Join-Path $root 'src/MaterialVmLabs/Guest/configmgr-client.ps1')
    if ($t -notmatch '(?m)^function Test-Managed\(.*$') { return $false }
    $fn = $Matches[0]
    $SiteCode = 'LAB'
    $SiteServer = 'dc01.corp.lab.test'
    . ([scriptblock]::Create($fn))
    $good = @{ service = $true; site = 'LAB'; managementPoint = 'dc01'; registered = $true; policy = $true; softwareCenter = $true }
    if (-not (Test-Managed ([pscustomobject]$good))) { return $false }
    foreach ($k in @($good.Keys)) {
        $bad = $good.Clone(); $bad[$k] = if ($good[$k] -is [bool]) { $false } else { '' }
        if (Test-Managed ([pscustomobject]$bad)) { return $false }
    }
    $bad = $good.Clone(); $bad.site = 'XYZ'
    if (Test-Managed ([pscustomobject]$bad)) { return $false }
    $bad = $good.Clone(); $bad.managementPoint = 'unrelated.corp.lab.test'
    return -not (Test-Managed ([pscustomobject]$bad))
}

Check 'a VirtualBox client must belong to the recorded site and never receives the domain password for provisioning' {
    & $mod {
        $dcState = [pscustomobject]@{ name = 'lab-dc'; computerName = 'dc01'; domainName = 'corp.lab.test'; address = '198.51.100.10';
            hypervisor = 'virtualbox'; roles = @('configmgr'); configMgr = [pscustomobject]@{ siteCode = 'LAB' } }
        $memberState = [pscustomobject]@{ name = 'lab-client'; hypervisor = 'virtualbox'; parent = 'different-dc'; domainName = $dcState.domainName; joined = $true }
        $trace = @{ called = 0; saved = $false }
        function Get-MvlDomainController { return $dcState }
        function Get-MvlState { return $memberState }
        function Unprotect-MvlSecret { throw 'Domain credential must not be passed to the member.' }
        function Invoke-MvlVboxConfigMgrClient {
            param($Member, $Controller, $SiteArgs)
            $trace.called++
            if ($Member.name -ne 'lab-client' -or $Controller.name -ne 'lab-dc' -or $SiteArgs -notcontains 'dc01.corp.lab.test') { throw 'Wrong site context.' }
            [pscustomobject]@{ ExitCode = 0; StdOut = ''; StdErr = '' }
        }
        function Save-MvlState { param($State) $trace.saved = $State.configMgrClient }
        function Write-MvlPhase { }
        try { Install-MvlConfigMgrClient -Member 'lab-client' -Parent 'lab-dc'; return $false }
        catch { if ($_.Exception.Message -notlike '*not a joined member*' -or $trace.called) { throw } }
        $memberState.parent = 'lab-dc'
        Install-MvlConfigMgrClient -Member 'lab-client' -Parent 'lab-dc'
        return ($trace.called -eq 1 -and $trace.saved)
    }
}

Check 'VirtualBox client staging is removed when an authenticated copy fails' {
    & $mod {
        $trace = @{ steps = @(); hostStage = ''; guestStage = '' }
        function Invoke-MvlBackend {
            param($State, $Verb, $Params)
            if ($Verb -eq 'FromGuest' -and $State.name -eq 'lab-dc' -and $Params.GuestPath -like '*\Client\ccmsetup.exe') {
                $trace.hostStage = Split-Path $Params.HostPath
                [IO.File]::WriteAllText($Params.HostPath, 'test installer fixture')
                return
            }
            throw 'Simulated copy failure'
        }
        function Invoke-MvlVboxGuest {
            param($State, [string[]]$Arguments, [int]$TimeoutSeconds, [switch]$AllowFailure)
            if ($State.name -ne 'lab-client' -or $Arguments -contains '--recursive') { throw 'Wrong guest cleanup scope.' }
            $trace.steps += $Arguments[0]
            if ($Arguments[0] -eq 'mkdir') { $trace.guestStage = $Arguments[1] }
            if ($Arguments[0] -eq 'rm' -and (($Arguments[2] -ne "$($trace.guestStage)\ccmsetup.exe") -or
                    ($Arguments[3] -ne "$($trace.guestStage)\configmgr-client.ps1"))) { throw 'Wrong staging paths.' }
            if ($Arguments[0] -eq 'rmdir' -and $Arguments[1] -ne $trace.guestStage) { throw 'Wrong staging folder.' }
            [pscustomobject]@{ ExitCode = 0 }
        }
        $member = [pscustomobject]@{ name = 'lab-client' }
        $controller = [pscustomobject]@{ name = 'lab-dc' }
        try { Invoke-MvlVboxConfigMgrClient -Member $member -Controller $controller -SiteArgs @('-SiteCode', 'LAB'); return $false }
        catch { if ($_.Exception.Message -ne 'Simulated copy failure') { throw } }
        return (($trace.steps -join ',') -eq 'mkdir,rm,rmdir' -and !(Test-Path -LiteralPath $trace.hostStage))
    }
}

Check 'Configuration Manager bootstrap requires a valid Microsoft installer signature' {
    $text = Get-Content -Raw -LiteralPath (Join-Path $root 'src/MaterialVmLabs/Guest/configmgr-client.ps1')
    if ($text -notmatch '(?ms)^function Test-ClientInstaller.*?^\}') { return $false }
    . ([scriptblock]::Create($Matches[0]))
    $fixture = @{ status = 'Valid'; subject = 'CN=Microsoft Corporation, O=Microsoft Corporation, C=US' }
    function Test-Path { return $true }
    function Get-AuthenticodeSignature { [pscustomobject]@{ Status = $fixture.status; SignerCertificate = [pscustomobject]@{ Subject = $fixture.subject } } }
    if (-not (Test-ClientInstaller 'ccmsetup.exe')) { return $false }
    $fixture.status = 'HashMismatch'
    if (Test-ClientInstaller 'ccmsetup.exe') { return $false }
    $fixture.status = 'Valid'; $fixture.subject = 'CN=Example Organization, O=Example Organization'
    return -not (Test-ClientInstaller 'ccmsetup.exe')
}

Check 'a joined machine gets a gateway of last resort so BITS works, and never loses a real one' {
    foreach ($f in 'join-domain.ps1', 'configmgr-client.ps1') {
        $t = Get-Content -Raw -LiteralPath (Join-Path $root "src\MaterialVmLabs\Guest\$f")
        if ($t -notmatch '(?ms)^function Set-LabGateway.*?^\}') { return $false }
        $fn = $Matches[0]
        $sb = [scriptblock]::Create('param($has) $script:added = 0; function Get-NetRoute { if ($has) { 1 } }; function Get-NetAdapter { [pscustomobject]@{ Status = "Up"; ifIndex = 7 } }; function New-NetRoute { $script:added++ }' + [Environment]::NewLine + $fn + [Environment]::NewLine + '$null = Set-LabGateway "198.51.100.10"; $script:added')
        if ((& $sb $false) -ne 1 -or (& $sb $true) -ne 0) { return $false }
        if ([regex]::Matches($t, 'Set-LabGateway').Count -lt 2) { return $false }
    }
    $true
}

Check 'following a golden build rides out server errors and stops only for a real answer' {
    $mod = Get-Module MaterialVmLabs
    $yes = 'HTTP 502: Bad Gateway', 'HTTP 503', 'HTTP 429: too many requests', 'error connecting to api.github.com', 'net/http: TLS handshake timeout', 'unexpected EOF'
    $no = 'HTTP 404: Not Found (https://api.github.com/repos/x/y/actions/runs/1)', 'HTTP 401: Bad credentials', 'To get started with GitHub CLI, please run: gh auth login', ''
    foreach ($e in $yes) { if (-not (& $mod { param($x) Test-MvlGhTransient $x } $e)) { return $false } }
    foreach ($e in $no) { if (& $mod { param($x) Test-MvlGhTransient $x } $e) { return $false } }
    # The real loop: two bad answers, then a finished run.
    $r = & $mod {
        $script:n = 0
        function Invoke-MvlGh { $script:n++; if ($script:n -lt 3) { [pscustomobject]@{ ExitCode = 1; StdOut = ''; StdErr = 'HTTP 502: Bad Gateway' } } else { [pscustomobject]@{ ExitCode = 0; StdErr = ''; StdOut = '{"status":"completed","conclusion":"success","jobs":[]}' } } }
        function Start-Sleep { }; function Set-MvlGoldenRunRecord { }; function Write-MvlPhase { }
        Watch-MvlGoldenRun -State ([pscustomobject]@{ repo = 'o/r' }) -Kind test -Run ([pscustomobject]@{ databaseId = 1; url = 'u' })
    }
    $r.runId -eq 1
}

Check 'golden dispatch follows only the exact kind, mode and request it started' {
    $mod = Get-Module MaterialVmLabs
    & $mod {
        $script:recorded = 0
        function Get-MvlGoldenState { [pscustomobject]@{ repo = 'owner/builder'; builderProtocol = 2 } }
        function Get-MvlGoldenActiveRun { }
        function Set-MvlGoldenRunRecord { $script:recorded++ }
        function Start-Sleep { }
        function Write-MvlPhase { }
        function Invoke-MvlGh {
            param([string[]]$Arguments)
            if ($Arguments[0] -eq 'workflow') {
                $script:verify = $Arguments -contains 'verify_only=true'
                $script:nonce = ($Arguments -clike 'request_id=*').Substring('request_id='.Length)
                $script:kind = ($Arguments -clike 'kind=*').Substring('kind='.Length)
                return
            }
            if ($Arguments[1] -eq 'list') {
                $prefix = "Golden image $script:kind" + $(if ($script:verify) { ' verify' })
                $otherMode = if ($script:verify) { "Golden image $script:kind" } else { "Golden image $script:kind verify" }
                return [pscustomobject]@{ StdOut = @(
                    @{ databaseId = 10; displayTitle = "$prefix [$('f' * 32)]"; url = 'other-request' },
                    @{ databaseId = 11; displayTitle = "$otherMode [$script:nonce]"; url = 'other-mode' },
                    @{ databaseId = 12; displayTitle = "Golden image exchange [$script:nonce]"; url = 'other-kind' },
                    @{ databaseId = 13; displayTitle = "$prefix [$script:nonce]"; url = 'requested' }
                ) | ConvertTo-Json -Compress }
            }
            if ($Arguments[2] -ne '13') { throw 'Followed a different request.' }
            $step = if ($script:hideProof) { 'skipped' } else { 'success' }
            [pscustomobject]@{ ExitCode = 0; StdOut = "{`"status`":`"completed`",`"conclusion`":`"success`",`"jobs`":[{`"steps`":[{`"name`":`"Verify the generated disk`",`"number`":1,`"status`":`"completed`",`"conclusion`":`"$step`"}]}]}" }
        }
        $script:hideProof = $false
        $verify = Start-MvlGoldenBuild -Kind configmgr -VerifyOnly
        if (-not ($verify.verified -and $verify.runId -eq 13 -and $verify.kind -eq 'configmgr' -and $script:recorded -eq 0)) { return $false }
        $publish = Start-MvlGoldenBuild -Kind configmgr
        if (-not ($publish.runId -eq 13 -and $script:recorded -eq 2)) { return $false }
        $script:hideProof = $true
        try { $null = Start-MvlGoldenBuild -Kind configmgr -VerifyOnly; return $false }
        catch { return $_.Exception.Message -match 'without a successful disk-check step' }
    }
}

Check 'a machine from a golden image gets answers without a disk wipe and no installation disc' {
    $mod = Get-Module MaterialVmLabs
    $pw = & $mod { New-MvlPassword }
    [xml]$plain = & $mod { param($p) New-MvlServerAutounattend -ComputerName DC01 -ImageIndex 2 -AdministratorPassword $p -StageServerScripts } $pw
    [xml]$gen = & $mod { param($p) New-MvlServerAutounattend -ComputerName DC01 -ImageIndex 1 -AdministratorPassword $p -StageServerScripts -Generalized } $pw
    $passes = { param($x) (@($x.unattend.settings | ForEach-Object { $_.pass }) | Sort-Object) -join ',' }
    if ((& $passes $plain) -ne 'oobeSystem,specialize,windowsPE' -or (& $passes $gen) -ne 'oobeSystem,specialize') { return $false }
    if ($gen.OuterXml -match 'WillWipeDisk|DiskConfiguration' -or $gen.OuterXml -notmatch 'ServerStage' -or $gen.OuterXml -notmatch 'AdministratorPassword') { return $false }
    # The real VM writer, with the disk tool replaced: the image is converted and no disc can boot Windows Setup.
    $dir = Join-Path ([IO.Path]::GetTempPath()) ('mvl-golden-' + [guid]::NewGuid().ToString('N'))
    $null = New-Item -ItemType Directory -Path $dir
    try {
        $r = & $mod { param($dir)
            $script:calls = @()
            function Find-MvlVmware { [pscustomobject]@{ DiskManager = 'dm'; ToolsIso = 'tools.iso' } }
            function Get-MvlVmDir { $dir }
            function Invoke-MvlNative { param($FilePath, $ArgumentList, $Display) $script:calls += , ($ArgumentList -join ' ') }
            $s = [pscustomobject]@{ name = 'g'; diskGB = 96; memoryMB = 8192; cpus = 4; network = 'hostonly' }
            $vmx = New-MvlVmwareVm -State $s -GoldenDisk 'C:\golden.vmdk' -SeedIso 'seed.iso'
            [pscustomobject]@{ call = $script:calls[0]; vmx = [IO.File]::ReadAllText($vmx) }
        } $dir
        ($r.call -like '-r C:\golden.vmdk -t 0 *') -and ($r.vmx -match 'sata0:0\.present = "FALSE"') -and ($r.vmx -notmatch 'sata0:0\.fileName') -and ($r.vmx -match 'sata0:1\.fileName = "seed.iso"')
    } finally { Remove-Item -LiteralPath $dir -Recurse -Force -ErrorAction SilentlyContinue }
}

Check 'VirtualBox converts a golden disk before creating a disk-first VM and preserves optical installs' {
    $dir = Join-Path ([IO.Path]::GetTempPath()) ('mvl-vbox-plan-' + [guid]::NewGuid().ToString('N'))
    $null = New-Item -ItemType Directory -Path $dir
    try {
        $mod = Get-Module MaterialVmLabs
        & $mod { param($dir)
            $script:calls = @()
            $script:staged = ''
            $script:wrongCapacity = $false
            $disk = Join-Path $dir 'disk.vdi'
            $state = [pscustomobject]@{ name = 'lab'; jobId = 'owned'; status = 'creating'; memoryMB = 8192; cpus = 4; diskGB = 96; network = 'nat' }
            function Get-MvlVmDir { $dir }
            function Get-MvlState { $state }
            function Find-MvlVirtualBox { [pscustomobject]@{ VBoxManage = 'VBoxManage.exe'; ToolsIso = 'tools.iso' } }
            function Get-AuthenticodeSignature { [pscustomobject]@{ Status = 'Valid'; SignerCertificate = [pscustomobject]@{ Subject = 'CN="Oracle America, Inc.", O="Oracle America, Inc.", C=US' } } }
            function Invoke-MvlVbox { param([string[]]$Arguments)
                $script:calls += , $Arguments
                switch ($Arguments[0]) {
                    'clonemedium' {
                        $script:staged = $Arguments[1]
                        if (-not ([IO.File]::ReadAllBytes($script:staged) -join ',' -ceq '1,2,3')) { throw 'Missing staged bytes.' }
                        [IO.File]::WriteAllBytes($Arguments[2], [byte[]]@(4,5,6))
                    }
                    'showmediuminfo' {
                        $capacity = if ($script:wrongCapacity) { 1 } else { 98304 }
                        [pscustomobject]@{ StdOut = "State: created`nStorage format: VDI`nParent UUID: base`nCapacity: $capacity MBytes" }
                    }
                    'list' { [pscustomobject]@{ StdOut = "Location: $script:staged`nLocation: $disk" } }
                    'createvm' { [IO.File]::WriteAllText((Join-Path $dir 'mvl-lab.vbox'), '<test/>') }
                }
            }
            $source = [IO.MemoryStream]::new([byte[]]@(1,2,3), $false)
            try {
                $script:wrongCapacity = $true
                try {
                    New-MvlVboxVm -State $state -GoldenSource $source -GoldenFileName golden-configmgr.vmdk -SeedIso seed.iso
                    return $false
                } catch { if ($_.Exception.Message -notmatch 'expected capacity') { throw } }
                if ((Test-Path -LiteralPath $disk) -or 'createvm' -in $script:calls.ForEach({ $_[0] }) -or
                    (Test-Path -LiteralPath (Split-Path -Parent $script:staged))) { return $false }

                [IO.File]::WriteAllText($disk, 'keep')
                $script:calls = @()
                try {
                    New-MvlVboxVm -State $state -GoldenSource $source -GoldenFileName golden-configmgr.vmdk -SeedIso seed.iso
                    return $false
                } catch { if ($_.Exception.Message -notmatch 'fresh, owned machine folder') { throw } }
                if ($script:calls.Count -or [IO.File]::ReadAllText($disk) -cne 'keep') { return $false }
                [IO.File]::Delete($disk)

                $script:wrongCapacity = $false
                $state | Add-Member -NotePropertyName profile -NotePropertyValue 'server-forest'
                $null = New-MvlVboxVm -State $state -GoldenSource $source -GoldenFileName golden-configmgr.vmdk -SeedIso seed.iso
                $attach = @($script:calls | Where-Object { $_[0] -eq 'storageattach' })
                $flat = @($script:calls | ForEach-Object { $_ -join ' ' })
                if ($script:calls[0][0] -ne 'clonemedium' -or
                    ($flat -notcontains "createvm --name mvl-lab --ostype Windows2025_64 --basefolder $dir --register") -or
                    ($attach.ForEach({ $_[-1] }) -join '|') -cne "$disk|seed.iso|tools.iso" -or
                    ($flat -notcontains 'modifyvm mvl-lab --boot1 disk --boot2 none --boot3 none --boot4 none') -or
                    ($flat -notcontains 'modifynvram mvl-lab secureboot --enable') -or
                    (-not ($flat -match ' --tpm-type 2\.0 ')) -or
                    (Test-Path -LiteralPath (Split-Path -Parent $script:staged)) -or
                    ($source.ToArray() -join ',') -cne '1,2,3') { return $false }

                $script:calls = @()
                $state.PSObject.Properties.Remove('profile')
                $null = New-MvlVboxVm -State $state -InstallIso install.iso -SeedIso seed.iso
                $attach = @($script:calls | Where-Object { $_[0] -eq 'storageattach' })
                $flat = @($script:calls | ForEach-Object { $_ -join ' ' })
                (($attach.ForEach({ $_[-1] }) -join '|') -ceq "$disk|install.iso|seed.iso|tools.iso") -and
                    ($flat -contains "createvm --name mvl-lab --ostype Windows11_64 --basefolder $dir --register") -and
                    ($flat -contains 'modifyvm mvl-lab --boot1 dvd --boot2 disk --boot3 none --boot4 none')
            } finally { $source.Dispose() }
        } $dir
    } finally {
        foreach ($name in 'disk.vdi', 'mvl-lab.vbox') { [IO.File]::Delete((Join-Path $dir $name)) }
        [IO.Directory]::Delete($dir)
    }
}

Check 'a restart in the middle of a job never cuts the power while Windows finishes updates' {
    $mod = Get-Module MaterialVmLabs
    $r = & $mod {
        $script:waits = @()
        function Get-MvlState { [pscustomobject]@{ name = 'x'; hypervisor = 'vmware' } }
        function Invoke-MvlBackend { }
        function Sync-MvlNetworkBeforeStart { }
        function Write-MvlPhase { }
        function Wait-MvlCondition { param($Condition, $TimeoutMinutes, $IntervalSeconds, $Waiting, $OnTick) $script:waits += $TimeoutMinutes; $true }
        Restart-MvlGuest 'x'
        $script:waits -join ','
    }
    $r -eq '60,60'
}

Check 'a golden image only shortens the role it was built for, and both images are built the same way' {
    $t = Get-Content -Raw -LiteralPath (Join-Path $root 'src\MaterialVmLabs\Guest\role-step.ps1')
    if ($t -notmatch '(?ms)^\$goldenKind = ''''.*?^\$golden = \$goldenKind -eq \$Role') { return $false }
    $code = $Matches[0]
    $f = Join-Path ([IO.Path]::GetTempPath()) ('mvl-kind-' + [guid]::NewGuid().ToString('N') + '.json')
    $sb = [scriptblock]::Create("param(`$Role)`n" + $code.Replace('C:\MaterialVmLabs\golden.json', $f) + "`n`$golden")
    try {
        $none = & $sb exchange
        Set-Content -LiteralPath $f -Value '{"version":1}'; $old = (& $sb configmgr), (& $sb exchange)
        Set-Content -LiteralPath $f -Value '{"version":1,"kind":"exchange"}'; $ex = (& $sb exchange), (& $sb configmgr)
    } finally { Remove-Item -LiteralPath $f -ErrorAction SilentlyContinue }
    $w = Get-Content -Raw -LiteralPath (Join-Path $root 'src\MaterialVmLabs\Golden\template\golden-image.yml')
    $d = Get-Content -Raw -LiteralPath (Join-Path $root 'src\MaterialVmLabs\Golden\template\golden-dispatch.yml')
    $p = Get-Content -Raw -LiteralPath (Join-Path $root 'src\MaterialVmLabs\Golden\template\golden-prep.ps1')
    (-not $none) -and ("$old" -eq 'True False') -and ("$ex" -eq 'True False') -and ($d -match 'options: \[test, configmgr, exchange\]') -and ($w -notmatch "kind == 'configmgr'") -and
    ($w -match 'kind\.txt') -and ($w -match 'golden-%s\.vmdk') -and ($p -match 'Install-Updates\) -gt 0') -and ($p -match 'StartComponentCleanup') -and ($p -match 'kind = \$kind')
}

Check 'full report hosting uses a local patched engine and the exact loopback port' {
    $mod = Get-Module MaterialVmLabs
    & $mod {
        $script:neutral = $false
        $script:engine = [version]'28.3.2'
        $script:calls = @()
        function Get-MvlGoldenReport { [pscustomobject]@{ image = 'golden-report-test:run-1'; folder = 'unused'; runId = 1; neutral = $script:neutral } }
        function Get-MvlDocker { [pscustomobject]@{ path = 'docker.exe'; args = @('--host', 'npipe:////./pipe/dockerDesktopLinuxEngine'); version = $script:engine } }
        function Stop-MvlGoldenReportHost { }
        function Write-MvlPhase { }
        function Wait-MvlCondition { }
        function Invoke-MvlNative { param($FilePath, $ArgumentList) $script:calls += , $ArgumentList }
        $historical = try { Start-MvlGoldenReportHost -Kind test | Out-Null; $false } catch { $_.Exception.Message -match 'historical report' }
        $script:neutral = $true
        $old = try { Start-MvlGoldenReportHost -Kind test | Out-Null; $false } catch { $_.Exception.Message -match '28.3.3' }
        if (-not ($historical -and $old) -or $script:calls.Count) { return $false }
        $script:engine = [version]'28.3.3'
        $started = Start-MvlGoldenReportHost -Kind test
        $run = $script:calls[1]
        ($started.url -match '^http://127\.0\.0\.1:\d+/$') -and
        ($run[0] -eq '--host' -and $run[1] -like 'npipe:////./pipe/*') -and
        ($run[$run.IndexOf('-p') + 1] -match '^127\.0\.0\.1:\d+:8080$')
    }
}

Check 'local report wording uses current-user protection and validates before replacing a saved file' {
    $folder = Join-Path ([IO.Path]::GetTempPath()) ('mvl-report-wording-' + [guid]::NewGuid().ToString('N'))
    [IO.Directory]::CreateDirectory($folder) | Out-Null
    try {
        $mod = Get-Module MaterialVmLabs
        & $mod { param($folder)
            function Get-MvlPrivateReportRoot { $folder }
            function Invoke-MvlGh { throw 'No GitHub access in the local wording path.' }
            function Write-MvlPhase { }
            $first = '{"schemaVersion":1,"entries":{"build report":"parcel story"}}'
            $second = '{"schemaVersion":1,"entries":{"build report":"paper report"}}'
            $source = Join-Path $folder 'fixture.json'
            $file = Join-Path $folder 'wording.dpapi'
            [IO.File]::WriteAllText($source, $first, [Text.UTF8Encoding]::new($false))
            if ((Set-MvlGoldenWords -From $source).words -ne 1 -or (Get-MvlGoldenLocalWords) -cne $first -or
                [Text.Encoding]::UTF8.GetString([IO.File]::ReadAllBytes($file)).Contains('parcel story')) { return $false }
            $bad = try { Set-MvlGoldenWords -Json '{"entries":{"x":false}}' | Out-Null; $false } catch { $true }
            if (-not $bad -or (Get-MvlGoldenLocalWords) -cne $first) { return $false }
            if ((Set-MvlGoldenWords -Json $second).words -ne 1 -or (Get-MvlGoldenLocalWords) -cne $second) { return $false }
            ((Set-MvlGoldenWords -Clear).words -eq 0) -and -not (Test-Path -LiteralPath $file) -and
                ([IO.File]::ReadAllText($source) -ceq $first)
        } $folder
    } finally {
        foreach ($name in 'fixture.json', 'wording.dpapi') { [IO.File]::Delete((Join-Path $folder $name)) }
        [IO.Directory]::Delete($folder)
    }
}

Check 'golden image preparation runs once at a time and a restart in progress is not a failure' {
    $t = Get-Content -Raw -LiteralPath (Join-Path $root 'src\MaterialVmLabs\Golden\template\golden-prep.ps1')
    $lock = $t.IndexOf("if (-not $" + 'mine) { exit 0 }'); $run = $t.IndexOf('MvlGoldenPrep'' -Value')
    if ($lock -lt 0 -or $run -lt $lock) { return $false }
    if ($t -notmatch '(?ms)^function Restart-ForNextStage.*?^\}') { return $false }
    $fn = $Matches[0] -replace 'Start-Sleep -Seconds 600', '' -replace 'exit 0', ''
    $sb = [scriptblock]::Create("function Write-Log([string]`$m) { }; function Set-Stage([int]`$n) { }; function Restart-Computer { throw 'A system shutdown is in progress.' }`n$fn`nRestart-ForNextStage 1; 'ok'")
    if ((& $sb) -ne 'ok') { return $false }
    # Two copies of the lock at once: the second must step aside.
    $name = 'Local\MvlGoldenTest' + [guid]::NewGuid().ToString('N')
    $a = New-Object System.Threading.Mutex($false, $name)
    $null = $a.WaitOne(0)
    try { $other = Start-Job -ArgumentList $name { param($n) (New-Object System.Threading.Mutex($false, $n)).WaitOne(0) }; -not (Receive-Job -Job $other -Wait -AutoRemoveJob) } finally { $a.ReleaseMutex() }
}

Check 'the golden image runner stops on a failure or a stall instead of waiting out the limit' {
    $t = Get-Content -Raw -LiteralPath (Get-ChildItem (Join-Path $root 'src\MaterialVmLabs\Golden\template') -Recurse -Filter 'golden-image.yml').FullName
    $t -match "(?s)grep -q 'GOLDEN-FAILED' serial\.log; then why='failed'.*?stalled.*?kill ..qpid.*?break"
}

Check 'every PowerShell script carries a UTF-8 BOM so Windows PowerShell 5.1 reads it correctly' {
    # Vendored third-party copies stay byte-exact to their pin (pack.ps1 is ASCII-only, so 5.1 reads it fine).
    $missing = Get-ChildItem -LiteralPath $root -Recurse -Filter '*.ps1' | Where-Object { $_.FullName -notmatch '\\(node_modules|dist|out|vendor)\\' } | Where-Object {
        $b = [IO.File]::ReadAllBytes($_.FullName)
        -not ($b.Length -ge 3 -and $b[0] -eq 0xEF -and $b[1] -eq 0xBB -and $b[2] -eq 0xBF)
    }
    if ($missing) { Write-Host ('  missing BOM: ' + (($missing | ForEach-Object Name) -join ', ')) }
    -not $missing
}

Write-Host ("{0} passed, {1} failed, {2} skipped" -f $script:pass, $script:fail, $script:skip)
if ($script:fail) { exit 1 }
exit 0
