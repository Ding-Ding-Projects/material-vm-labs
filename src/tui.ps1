# Lab machine TUI: a dense keyboard manager over the same module the CLI uses.
# Arrow keys pick a lab machine; letters run actions; every action shows its real result.
$ErrorActionPreference = 'Stop'
Import-Module (Join-Path $PSScriptRoot 'MaterialVmLabs\MaterialVmLabs.psm1') -Force -DisableNameChecking
$sel = 0
$msg = 'Ready. Press ? for keys.'

function Draw($rows) {
    Clear-Host
    Write-Host ' lab machine manager' -ForegroundColor Cyan -NoNewline
    Write-Host ("   state root: {0}" -f (Get-MvlHome)) -ForegroundColor DarkGray
    Write-Host (' {0,-3}{1,-18}{2,-16}{3,-11}{4,-9}{5,-9}{6,-14}' -f '', 'Name', 'Project', 'Hypervisor', 'Status', 'Power', 'self-hosted runners') -ForegroundColor DarkCyan
    if (-not $rows.Count) { Write-Host '   (no lab machines yet; press n to create one)' -ForegroundColor DarkGray }
    for ($i = 0; $i -lt $rows.Count; $i++) {
        $r = $rows[$i]
        $mark = if ($i -eq $script:sel) { '>' } else { ' ' }
        $color = switch ($r.Status) { 'ready' { 'Green' } 'failed' { 'Red' } default { 'Yellow' } }
        Write-Host (' {0,-3}{1,-18}{2,-16}{3,-11}{4,-9}{5,-9}{6,-14}' -f $mark, $r.Name, $r.Project, $r.Hypervisor, $r.Status, $r.Power, $r.Runners) -ForegroundColor $color
    }
    Write-Host ''
    Write-Host ' n new  u up  s start  t stop  r reset  b fresh build  d remote desktop  i ip  w network' -ForegroundColor DarkGray
    Write-Host ' g self-hosted runner  h screenshot  x scrap  l refresh  ? keys  q quit' -ForegroundColor DarkGray
    Write-Host " $script:msg"
}

# Two keys before anything is lost, with nothing to type: press 1 to turn key 1, press 2 to turn
# key 2, then Enter to confirm. Any other key at any point cancels and nothing is touched.
function Confirm-Destructive([string]$name, [string]$word, [string]$what) {
    Write-Host " $what" -ForegroundColor Yellow
    Write-Host " Two keys: press 1, then 2, then Enter. Any other key cancels." -ForegroundColor Yellow
    $steps = @(@{ want = @('D1', 'NumPad1'); said = ' Key 1 turned.' }, @{ want = @('D2', 'NumPad2'); said = ' Key 2 turned. Press Enter to confirm.' }, @{ want = @('Enter'); said = " Confirmed: $word '$name'." })
    foreach ($s in $steps) {
        $k = [Console]::ReadKey($true)
        if ($s.want -notcontains [string]$k.Key) { return $false }
        Write-Host $s.said -ForegroundColor Yellow
    }
    return $true
}

function Ask([string]$prompt, [string]$default = '') {
    $v = Read-Host " $prompt$(if ($default) { " [$default]" })"
    if (-not $v) { return $default } else { return $v }
}

while ($true) {
    $rows = @(Get-MvlMachine)
    if ($sel -ge $rows.Count) { $sel = [Math]::Max(0, $rows.Count - 1) }
    Draw $rows
    $k = [Console]::ReadKey($true)
    $cur = if ($rows.Count) { $rows[$sel].Name } else { $null }
    try {
        switch ($k.Key) {
            'UpArrow' { if ($sel -gt 0) { $sel-- } }
            'DownArrow' { if ($sel -lt $rows.Count - 1) { $sel++ } }
            'Q' { return }
            'L' { $msg = 'Refreshed.' }
            'Oem2' { $msg = 'Up/Down pick; n new, u up, s/t start/stop, r reset, b fresh build, d Remote Desktop, i IP, w network, g self-hosted runner, h screenshot, x scrap.' }
            'N' {
                $n = Ask 'Name (lowercase, digits, hyphens)'
                $p = Ask 'Project' 'general'
                $h = Ask 'Hypervisor auto|vmware|virtualbox' 'auto'
                Write-Host ' Creating; Windows installs unattended (about 30 to 60 minutes).'
                New-MvlMachine -Name $n -Project $p -Hypervisor $h -For you | Out-Null
                $msg = "Created '$n'."
            }
            'U' {
                if ($cur) {
                    if (Confirm-Destructive $cur 'reset' "Reset '$cur' to its clean baseline and start it: everything done inside it since then is discarded.") { Reset-MvlMachine $cur; Start-MvlMachine $cur; $msg = "'$cur' reset and running." }
                    else { $msg = 'Reset cancelled; nothing was changed.' }
                }
            }
            'S' { if ($cur) { Start-MvlMachine $cur; $msg = "'$cur' running." } }
            'T' {
                if ($cur) {
                    if (Confirm-Destructive $cur 'stop' "Stop '$cur': the guest is asked to shut down and anything not saved inside it is lost.") { Stop-MvlMachine $cur; $msg = "'$cur' stopped." }
                    else { $msg = 'Stop cancelled; nothing was changed.' }
                }
            }
            'R' {
                if ($cur) {
                    if (Confirm-Destructive $cur 'reset' "Reset '$cur' to its clean baseline: everything done inside it since then is discarded.") { Reset-MvlMachine $cur; $msg = "'$cur' back at its clean baseline." }
                    else { $msg = 'Reset cancelled; nothing was changed.' }
                }
            }
            'B' {
                if ($cur) {
                    $repo = Ask 'repository (owner/name)'
                    $entry = Ask 'Entrypoints' 'build'
                    if (-not (Confirm-Destructive $cur 'build' "A fresh build first resets '$cur' to its clean baseline: everything done inside it since then is discarded.")) { $msg = 'Fresh build cancelled; nothing was changed.' }
                    else {
                        $r = Invoke-MvlBuild -Name $cur -Repo $repo -Entrypoints $entry
                        $msg = "Build $($r.verdict) for $repo@$($r.commit.Substring(0,8)) in $($r.hostMinutes) min; receipt in runs\$($r.runId)."
                    }
                }
            }
            'G' {
                if ($cur) {
                    $repo = Ask 'Private repository (owner/name)'
                    $tok = Read-Host ' Registration token (hidden)' -AsSecureString
                    $b = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($tok)
                    try { Register-MvlRunner -Name $cur -Repo $repo -Token ([Runtime.InteropServices.Marshal]::PtrToStringBSTR($b)) }
                    finally { [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($b) }
                    $msg = "self-hosted runner registered for $repo."
                }
            }
            'H' {
                if ($cur) {
                    $p = Join-Path ([Environment]::GetFolderPath('MyPictures')) "$cur-$(Get-Date -Format yyyyMMdd-HHmmss).png"
                    if (Invoke-MvlBackend (Get-MvlState $cur) Screenshot @{ Path = $p }) { $msg = "screenshot saved: $p" } else { $msg = 'screenshot failed (is it running?).' }
                }
            }
            'D' { if ($cur) { $r = Open-MvlRdp -Name $cur; $msg = "Remote Desktop opened for '$cur' at $($r.ip) as $($r.user)." } }
            'I' { if ($cur) { $ip = Get-MvlIp -Name $cur; $msg = $(if ($ip) { "'$cur' is at $ip" } else { "'$cur' has no IP (is it running?)" }) } }
            'W' {
                if ($cur) {
                    $m = Ask 'Network nat|bridged|hostonly' 'nat'
                    Set-MvlNetwork -Name $cur -Mode $m
                    $msg = "'$cur' network is $m (bridged falls back to NAT if it gets no address)."
                }
            }
            'X' {
                if ($cur) {
                    if (Confirm-Destructive $cur 'destroy' "Destroy '$cur' for good: its virtual machine, disk, snapshots, saved guest credential and self-hosted runner registrations.") { Remove-MvlMachine $cur; $msg = "'$cur' destroyed." }
                    else { $msg = 'Destroy cancelled; nothing was changed.' }
                }
            }
        }
    } catch { $msg = "problem: $($_.Exception.Message)" }
}
