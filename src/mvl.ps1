# mvl: the fast command line for lab machines. One line per phase, --json for agents.
# Exit codes: 0 done, 1 problem, 2 bad usage.
param([Parameter(ValueFromRemainingArguments = $true)][string[]]$Argv)
$ErrorActionPreference = 'Stop'
Import-Module (Join-Path $PSScriptRoot 'MaterialVmLabs\MaterialVmLabs.psm1') -Force -DisableNameChecking

$help = @'
mvl - throwaway Windows 11 lab machines for fresh-host build testing

  mvl hv                          show which hypervisor would be used (VMware first, VirtualBox fallback)
  mvl hv install --approve        install VirtualBox through Chocolatey (native UAC prompt is yours)
  mvl media                       fetch or re-check the official Microsoft evaluation media
  mvl server-media --iso <path>   inspect a Server 2025 ISO and list supported image indexes
  mvl dc <name> --domain corp.lab.test   Windows Server 2025 promoted to the first domain controller of a new forest
        --password-stdin (Administrator password) or --random-password; --netbios CORP --computer DC01
        --ip a.b.c.d/24 (default: picked on the host-only network)  --iso <path> --index n  --edition desktop|core
        --hv auto|vmware|virtualbox   (downloads the free Server 2025 evaluation from Microsoft when no --iso is given)
  mvl member <dc> <name> [--user alice]   Windows 11 joined to that domain controller's domain (Configuration Manager client too, when it runs a site)
  mvl client <sub-machine>        install the Configuration Manager client on a machine that joined before the site existed, and prove the site manages it
  mvl verify-domain <dc> <member> [--mailflow] [--json]   verify a running VirtualBox lab pair without changing its configuration
  mvl role <dc> exchange|configmgr|catalog [--org "Corp Lab"] [--site LAB]   one-click Exchange Server SE or Configuration Manager; catalog fills Software Center with every public Ding Ding Projects app
  mvl golden setup [--repo name]   make or refresh the public builder for encrypted golden images (GitHub CLI)
  mvl golden build [test|configmgr|exchange] [--verify-only]   build and publish ciphertext, or verify without publishing
  mvl golden follow [test|configmgr|exchange]  follow a build still running on GitHub again (after the app closed or the PC restarted)
  mvl golden open <kind> --from <folder>   decrypt an image whose parts you downloaded yourself
  mvl golden report <kind> get [--from path] | host | stop | desktop | status   decrypt the report, host it on loopback, or open the private desktop viewer
  mvl golden words [--from file | --clear]   keep validated wording locally for the private desktop viewer (JSON on standard input also works)
  mvl golden download [test|configmgr|exchange] [--skip-hashes]   download, decrypt with this PC's key, and check it
  mvl users <dc>                  list the domain's users
  mvl user-add <dc> --sam alice [--first --last --groups "Domain Admins" --must-change]   password on standard input
  mvl user-reset <dc> --sam alice [--must-change]   new password on standard input;  mvl user-disable|user-enable <dc> --sam alice
  mvl dc-resume <name> --job <id>    resume an enrolled, running golden Server job after authenticating its guest
  mvl dc-recovery-status <name> --job <id>   inspect a failed golden Server job without changing the guest
  mvl dc-plan --domain corp.lab.test [--hv]   show the names and address mvl dc would use, without creating anything
  mvl up <name> [--project p]     fastest route: reset+start a ready one, or create it first
  mvl new <name> [options]        create unattended to a clean baseline
        --project p --hv auto|vmware|virtualbox --mem 8192 --cpus 4 --disk 96 --net nat|bridged|hostonly --require-tpm
        --user mvlbuilder  --password-stdin (else the default guest password 1234)  --random-password
        --os windows|ubuntu|ubuntu-desktop|debian (Ubuntu 24.04 / Debian 13 with Docker and the Codex CLI; VMware)
        --for you|agent (default: agent with --json, else you)  --tools/--no-tools  --share/--no-share  --no-open (do not open the shared folder here)
        "you": Git, Chocolatey, GitHub CLI, Codex desktop + CLI, the Setup app with the
        official sign-ins at first logon, and a shared folder opened here. "agent": bare, for fresh-host tests.
  mvl ip <name>                   the lab machine's IP address
  mvl ssh <name> [--no-launch]    SSH into a Linux lab machine with its own key
  mvl share <name> [--no-open]    open the folder shared with the guest (kept when the machine is scrapped)
  mvl install <name> --file Setup.exe [--args "--silent"]  run an installer from the clean baseline, receipt + screenshot
  mvl passwd <name>             new guest password on standard input; retakes the clean baseline with it
  mvl rdp <name> [--no-launch]    Remote Desktop with the guest credential saved for that address
  mvl net <name> nat|bridged|hostonly   change network mode (while off); bridged falls back to NAT if no address
  mvl ls                          list every lab machine
  mvl start|stop <name>           power control (stop --hard to pull the plug)
  mvl reset <name> --yes          back to the clean baseline: discards everything done inside since
  mvl rm <name> --yes             destroy: VM files, snapshots, credential, self-hosted runner registrations
  mvl build <name> --repo owner/name [--ref sha] [--entry build,build-installer] [--evidence dir] [--no-reset]
                                  fresh clone, run entrypoints with /s inside, receipt bound to the commit
  mvl runner add <name> --repo owner/name [--labels a,b]   token on standard input; private repositories only
  mvl runner rm <name> --repo owner/name
  mvl runner convert <name> --repo owner/name [--checkout dir] [--triggers manual|keep] [--push main|branch|none] [--install-deps] [--run]
  mvl api run <collection.json> [-e env.json] [-d data.csv] [-n N] [-r cli,json,junit,html]
                                  run a Postman collection with Newman's options (see docs/api-running-machine.md)
                                  copy each workflow with Windows jobs to name.lab-runner.yml for this runner; originals unchanged
  mvl shot <name> [file.png]      screenshot of the guest screen
  mvl tui                         interactive manager
  mvl install-cli                 put a mvl shim on PATH (per-user WindowsApps; no PATH edit)

  Global: --json (machine output)  --home <dir> (state root, default %LOCALAPPDATA%\MaterialVmLabs or MVL_HOME)
'@

function Get-Opt([string]$name, $default = $null) {
    $i = [Array]::IndexOf($script:rest, "--$name")
    if ($i -ge 0 -and $i + 1 -lt $script:rest.Count) { return $script:rest[$i + 1] }
    return $default
}
function Has-Flag([string]$name) { return ($script:rest -contains "--$name") }
function Out-Result($obj) {
    if ($script:json) { $obj | ConvertTo-Json -Depth 8 -Compress | Write-Output }
    elseif ($null -ne $obj) { $obj | Format-Table -AutoSize | Out-String -Width 200 | Write-Output }
}

$Argv = @($Argv | Where-Object { $_ -ne $null })
if ($Argv.Count -eq 0 -or $Argv[0] -in @('-h', '--help', 'help')) { Write-Output $help; exit 0 }
$script:json = $Argv -contains '--json'
$script:rest = @($Argv)
$homeOpt = Get-Opt 'home'
if ($homeOpt) { $env:MVL_HOME = $homeOpt }
$cmd = $Argv[0]
$name = if ($Argv.Count -gt 1 -and -not $Argv[1].StartsWith('--')) { $Argv[1] } else { $null }

try {
    # Windows-only commands refuse a Linux lab machine with a clear message.
    $winOnly = @{ install = $name; passwd = $name; rdp = $name; build = $name; runner = $(if ($Argv.Count -gt 2) { $Argv[2] } else { $null }) }
    if ($winOnly.ContainsKey($cmd) -and $winOnly[$cmd] -and (Test-Path -LiteralPath (Join-Path (Join-Path (Join-Path (Get-MvlHome) 'vms') $winOnly[$cmd]) 'vm.json'))) {
        Assert-MvlWindowsGuest -State (Get-MvlState $winOnly[$cmd]) -What "mvl $cmd"
    }
    switch ($cmd) {
        'hv' {
            if ($name -eq 'install') { $h = Install-MvlHypervisor -Approve:(Has-Flag 'approve') }
            else { $h = Get-MvlHypervisor -Prefer (Get-Opt 'hv' 'auto') }
            Out-Result ([pscustomobject]@{ kind = $h.Kind; version = $h.Version; reason = $h.Reason })
        }
        'media' { $m = Get-MvlMedia -Force:(Has-Flag 'force'); Out-Result ([pscustomobject]@{ file = (Split-Path $m.path -Leaf); sha256 = $m.sha256; host = $m.host }) }
        'server-media' {
            $iso = Get-Opt 'iso'
            if (-not $iso -or $iso.StartsWith('--')) { throw 'usage: mvl server-media --iso <path>' }
            Out-Result (Get-MvlServerMedia -IsoPath $iso)
        }
        'dc-resume' {
            $job = Get-Opt 'job'
            if (-not $name -or -not $job) { throw 'usage: mvl dc-resume <name> --job <job-id>' }
            $s = Resume-MvlServerForest -Name $name -JobId $job
            Out-Result ([pscustomobject]@{ name=$s.name; jobId=$s.jobId; status=$s.status })
        }
        'dc-recovery-status' {
            $job = Get-Opt 'job'
            if (-not $name -or -not $job) { throw 'usage: mvl dc-recovery-status <name> --job <job-id>' }
            Out-Result (Get-MvlServerRecoveryStatus -Name $name -JobId $job)
        }
        'dc' {
            $domain = Get-Opt 'domain'
            if (-not $name -or -not $domain -or $domain.StartsWith('--')) { throw 'usage: mvl dc <name> --domain corp.lab.test (--password-stdin | --random-password)' }
            $pw = $null
            if (Has-Flag 'password-stdin') { $pw = [Console]::In.ReadLine(); if (-not $pw) { throw 'No password on standard input.' } }
            elseif (-not (Has-Flag 'random-password')) { throw 'Give the Administrator password with --password-stdin, or use --random-password.' }
            $ipOpt = Get-Opt 'ip'
            $addr = $null; $prefix = 24
            if ($ipOpt) {
                if ($ipOpt -notmatch '\A(\d{1,3}(?:\.\d{1,3}){3})(?:/(\d{1,2}))?\z') { throw 'usage: --ip a.b.c.d/prefix' }
                $addr = $Matches[1]; if ($Matches[2]) { $prefix = [int]$Matches[2] }
            }
            $dcArgs = @{ Name = $name; DomainName = $domain; Hypervisor = (Get-Opt 'hv' 'auto'); Edition = (Get-Opt 'edition' 'desktop')
                AdministratorPassword = $pw; RandomPassword = (Has-Flag 'random-password'); ComputerName = (Get-Opt 'computer' 'DC01') }
            if (Get-Opt 'netbios') { $dcArgs.NetbiosName = Get-Opt 'netbios' }
            if ($addr) { $dcArgs.Address = $addr; $dcArgs.PrefixLength = $prefix }
            if (Get-Opt 'iso') { $dcArgs.IsoPath = Get-Opt 'iso' }
            if (Has-Flag 'golden') { $dcArgs.Golden = $true; $gk = Get-Opt 'golden' ''; if ($gk -in 'configmgr', 'exchange') { $dcArgs.GoldenKind = $gk } }
            if (Get-Opt 'index') { $dcArgs.ImageIndex = [int](Get-Opt 'index') }
            $s = New-MvlDomainController @dcArgs
            $pw = $null
            Out-Result ([pscustomobject]@{ name = $s.name; domain = $s.domainName; netbios = $s.netbiosName; signIn = "$($s.netbiosName)\Administrator"
                address = $s.address; hypervisor = $s.hypervisor; status = $s.status; minutes = $s.provisioning.minutes })
        }
        'member' {
            # mvl member <dc> <name> [--user alice]
            $member = if ($Argv.Count -gt 2 -and -not $Argv[2].StartsWith('--')) { $Argv[2] } else { $null }
            if (-not $name -or -not $member) { throw 'usage: mvl member <domain-controller> <name> [--user alice]' }
            $s = New-MvlDomainMember -Parent $name -Name $member -SignInUser (Get-Opt 'user' '')
            Out-Result ([pscustomobject]@{ name = $s.name; parent = $s.parent; domain = $s.domainName; joined = $s.joined; configMgrClient = $s.configMgrClient; minutes = $s.provisioning.minutes })
        }
        'client' {
            # mvl client <sub-machine>
            if (-not $name) { throw 'usage: mvl client <sub-machine>' }
            $s = Add-MvlConfigMgrClient -Name $name
            Out-Result ([pscustomobject]@{ name = $s.name; parent = $s.parent; configMgrClient = $s.configMgrClient })
        }
        'verify-domain' {
            $usage = 'usage: mvl verify-domain <dc> <member> [--mailflow] [--json] [--home <dir>]'
            if (!$name -or $Argv.Count -lt 3 -or $Argv[2].StartsWith('--')) { throw $usage }
            for ($i = 3; $i -lt $Argv.Count; $i++) {
                if ($Argv[$i] -in '--json', '--mailflow') { continue }
                if ($Argv[$i] -eq '--home' -and $i + 1 -lt $Argv.Count -and !$Argv[$i + 1].StartsWith('--')) { $i++; continue }
                throw $usage
            }
            $report = Test-MvlDomainLab -Controller $name -Member $Argv[2] -Mailflow:(Has-Flag 'mailflow')
            if ($script:json) { Out-Result $report } else { Out-Result $report.checks }
            if (!$report.ok) { exit 1 }
        }
        'role' {
            $role = if ($Argv.Count -gt 2 -and -not $Argv[2].StartsWith('--')) { $Argv[2] } else { $null }
            if (-not $name -or $role -notin @('exchange', 'configmgr', 'catalog')) { throw 'usage: mvl role <domain-controller> exchange|configmgr|catalog [--org "Corp Lab"] [--site LAB]' }
            $s = Install-MvlServerRole -Name $name -Role $role -OrganizationName (Get-Opt 'org' 'Lab') -SiteCode (Get-Opt 'site' 'LAB')
            Out-Result ([pscustomobject]@{ name = $s.name; roles = @($s.roles); memoryMB = $s.memoryMB; softwareCatalog = $(if ($s.PSObject.Properties['softwareCatalog']) { $s.softwareCatalog } else { $null }) })
        }
        'golden' {
            # $name holds the subcommand here: setup, build, download or status.
            $kind = if ($Argv.Count -gt 2 -and -not $Argv[2].StartsWith('--')) { $Argv[2] } else { 'test' }
            switch ($name) {
                'setup' {
                    # Drain the obsolete option for older callers without retaining its value.
                    if (Has-Flag 'password-stdin') { $null = [Console]::In.ReadLine() }
                    Out-Result (Initialize-MvlGoldenRepo -Name (Get-Opt 'repo' 'material-vm-labs-golden'))
                }
                'build' { Out-Result (Start-MvlGoldenBuild -Kind $kind -VerifyOnly:(Has-Flag 'verify-only')) }
                'follow' { Out-Result (Resume-MvlGoldenBuild -Kind $kind) }
                'download' { Out-Result (Save-MvlGoldenImage -Kind $kind -SkipHashes:($Argv -contains '--skip-hashes')) }
                'open' { $from = Get-Opt 'from' ''; if (-not $from) { throw 'usage: mvl golden open <kind> --from <folder>' }; Out-Result (Open-MvlGoldenFiles -Kind $kind -From $from) }
                'report' {
                    $what = if ($Argv.Count -gt 3 -and -not $Argv[3].StartsWith('--')) { $Argv[3] } else { 'status' }
                    switch ($what) {
                        'get' { $from = Get-Opt 'from' ''; Out-Result $(if ($from) { Save-MvlGoldenReport -Kind $kind -From $from } else { Save-MvlGoldenReport -Kind $kind }) }
                        'host' { Out-Result (Start-MvlGoldenReportHost -Kind $kind) }
                        'stop' { Out-Result (Stop-MvlGoldenReportHost -Kind $kind) }
                        'desktop' { Out-Result (Open-MvlGoldenReportDesktop -Kind $kind -NoLaunch:(Has-Flag 'no-launch')) }
                        'status' { Out-Result (Get-MvlGoldenReportStatus -Kind $kind) }
                        default { throw 'usage: mvl golden report <kind> get [--from path] | host | stop | desktop | status' }
                    }
                }
                'words' {
                    $from = Get-Opt 'from' ''
                    if (Has-Flag 'clear') { Out-Result (Set-MvlGoldenWords -Clear) }
                    elseif ($from) { Out-Result (Set-MvlGoldenWords -From $from) }
                    else {
                        $inputText = [Text.StringBuilder]::new()
                        $buffer = New-Object char[] 8192
                        while (($read = [Console]::In.Read($buffer, 0, $buffer.Length)) -gt 0) {
                            if ($inputText.Length + $read -gt 2MB) { throw 'The wording file is larger than 2 MB.' }
                            $null = $inputText.Append($buffer, 0, $read)
                        }
                        Out-Result (Set-MvlGoldenWords -Json $inputText.ToString())
                    }
                }
                'status' { $k = Get-MvlGoldenKey; Out-Result ([pscustomobject]@{ keyId = $k.keyId; setup = (Get-MvlGoldenState) }) }
                'record' {
                    # Remembers a run that was started elsewhere (for example before this version), so it can be followed.
                    $id = Get-Opt 'run' ''
                    if ($id -notmatch '\A\d{1,20}\z') { throw 'usage: mvl golden record [kind] --run <run id>' }
                    $st = Get-MvlGoldenState
                    & (Get-Module MaterialVmLabs) { param($k, $r) Set-MvlGoldenRunRecord -Kind $k -Run $r } $kind ([pscustomobject]@{ databaseId = [long]$id; url = "https://github.com/$($st.repo)/actions/runs/$id" })
                    Out-Result (Get-MvlGoldenState)
                }
                default { throw 'usage: mvl golden setup [--repo name] | build [test|configmgr|exchange] [--verify-only] | follow [test|configmgr|exchange] | download [test|configmgr|exchange] [--skip-hashes] | status' }
            }
        }
        'users' {
            if (-not $name) { throw 'usage: mvl users <domain-controller>' }
            $r = Invoke-MvlDomainUsers -Name $name -Action list
            if ($script:json) { Out-Result $r } else { Out-Result @($r.users | Select-Object signIn, name, enabled, passwordLastSet, @{ n = 'groups'; e = { $_.groups -join ', ' } }) }
        }
        { $_ -in @('user-add', 'user-reset', 'user-disable', 'user-enable') } {
            $sam = Get-Opt 'sam'
            if (-not $name -or -not $sam) { throw "usage: mvl $cmd <domain-controller> --sam alice [--first A --last B --groups g1,g2 --must-change] (password on standard input for add and reset)" }
            $pw = $null
            if ($cmd -in @('user-add', 'user-reset')) { $pw = [Console]::In.ReadLine(); if (-not $pw) { throw 'Pipe the password on standard input.' } }
            $groups = @((Get-Opt 'groups' '') -split ',' | Where-Object { $_ })
            $r = Invoke-MvlDomainUsers -Name $name -Action ($cmd -replace '^user-', '') -Sam $sam -First (Get-Opt 'first' '') -Last (Get-Opt 'last' '') `
                -Groups $groups -MustChange:(Has-Flag 'must-change') -Password $pw
            $pw = $null
            Out-Result $r
        }
        'dc-plan' {
            $domain = Get-Opt 'domain'
            if (-not $domain -or $domain.StartsWith('--')) { throw 'usage: mvl dc-plan --domain corp.lab.test' }
            Out-Result (Get-MvlDomainControllerPlan -DomainName $domain -ComputerName (Get-Opt 'computer' 'DC01') -Hypervisor (Get-Opt 'hv' 'auto'))
        }
        'new' {
            if (-not $name) { throw 'usage: mvl new <name>' }
            $pw = $null
            if (Has-Flag 'password-stdin') { $pw = [Console]::In.ReadLine(); if (-not $pw) { throw 'No password on standard input.' } }
            # The owner's applied personal wording (one line of JSON after the password, if any) goes into the seed only.
            $wording = $null
            if (Has-Flag 'wording-stdin') { $wording = [Console]::In.ReadLine(); if (-not $wording) { throw 'No wording on standard input.' } }
            $s = New-MvlMachine -Name $name -Project (Get-Opt 'project' 'general') -Hypervisor (Get-Opt 'hv' 'auto') -MemoryMB ([int](Get-Opt 'mem' 8192)) `
                -Cpus ([int](Get-Opt 'cpus' 4)) -DiskGB ([int](Get-Opt 'disk' 96)) -Network (Get-Opt 'net' 'nat') -RequireTpm:(Has-Flag 'require-tpm') `
                -UserName (Get-Opt 'user' 'mvlbuilder') -Password $pw -RandomPassword:(Has-Flag 'random-password') `
                -For $(if (Get-Opt 'for') { Get-Opt 'for' } elseif ($script:json) { 'agent' } else { 'you' }) `
                -Tools:(Has-Flag 'tools') -NoTools:(Has-Flag 'no-tools') -Share:(Has-Flag 'share') -NoShare:(Has-Flag 'no-share') -NoOpenShare:(Has-Flag 'no-open') -Os (Get-Opt 'os' 'windows') -WordingJson $wording
            $pw = $null; $wording = $null
            Out-Result ([pscustomobject]@{ name = $s.name; hypervisor = $s.hypervisor; status = $s.status; minutes = $s.provisioning.minutes; owner = $s.owner; tools = $s.tools; sharedFolder = $s.sharedFolder })
        }
        'up' {
            if (-not $name) { throw 'usage: mvl up <name>' }
            $exists = Test-Path -LiteralPath (Join-Path (Join-Path (Join-Path (Get-MvlHome) 'vms') $name) 'vm.json')
            if (-not $exists) { New-MvlMachine -Name $name -Project (Get-Opt 'project' 'general') -Hypervisor (Get-Opt 'hv' 'auto') | Out-Null }
            elseif (-not (Has-Flag 'no-reset') -and @((Get-MvlState $name).runners).Count -eq 0) { Reset-MvlMachine $name }
            Start-MvlMachine $name
            Out-Result (Get-MvlMachine -Name $name)
        }
        'ls' { Out-Result @(Get-MvlMachine) }
        'ip' {
            if (-not $name) { throw 'usage: mvl ip <name>' }
            $ip = Get-MvlIp -Name $name -WaitSeconds ([int](Get-Opt 'wait' 0))
            if (-not $ip) { throw "'$name' has no IP address (is it running?)." }
            if ($script:json) { Out-Result ([pscustomobject]@{ name = $name; ip = $ip }) } else { Write-Output $ip }
        }
        'install' {
            $file = Get-Opt 'file'
            if (-not $name -or -not $file) { throw 'usage: mvl install <name> --file <Setup.exe|.msi> [--args "..."] [--wait 60] [--evidence dir]' }
            $r = Invoke-MvlInstallerTest -Name $name -File $file -Arguments (Get-Opt 'args' '') -WaitSeconds ([int](Get-Opt 'wait' 60)) -EvidenceDir (Get-Opt 'evidence')
            Out-Result ([pscustomobject]@{ verdict = $r.verdict; newFolders = @($r.newFolders).Count; runId = $r.runId })
            if ($r.exitCode -ne 0) { exit 1 }
        }
        'passwd' {
            if (-not $name) { throw 'usage: mvl passwd <name> --password-stdin' }
            $pw = [Console]::In.ReadLine()
            if (-not $pw) { throw 'Pipe the new guest password on standard input.' }
            Set-MvlGuestPassword -Name $name -Password $pw
            $pw = $null
            Out-Result (Get-MvlMachine -Name $name)
        }
        'ssh' { if (-not $name) { throw 'usage: mvl ssh <name> [--no-launch]' }; Out-Result (Open-MvlSsh -Name $name -NoLaunch:(Has-Flag 'no-launch')) }
        'share' { if (-not $name) { throw 'usage: mvl share <name> [--no-open]' }; Out-Result (Open-MvlShare -Name $name -NoOpen:(Has-Flag 'no-open')) }
        'rdp' { if (-not $name) { throw 'usage: mvl rdp <name>' }; Out-Result (Open-MvlRdp -Name $name -NoLaunch:(Has-Flag 'no-launch')) }
        'net' {
            $mode = if ($Argv.Count -gt 2) { $Argv[2] } else { $null }
            if (-not $name -or -not $mode) { throw 'usage: mvl net <name> nat|bridged|hostonly' }
            Set-MvlNetwork -Name $name -Mode $mode
            Out-Result (Get-MvlMachine -Name $name)
        }
        'start' { Start-MvlMachine $name; Out-Result (Get-MvlMachine -Name $name) }
        'stop' { Stop-MvlMachine $name -Hard:(Has-Flag 'hard'); Out-Result (Get-MvlMachine -Name $name) }
        'reset' {
            if (-not (Has-Flag 'yes')) { throw "Resetting '$name' discards everything done inside it since the clean baseline and needs --yes." }
            Reset-MvlMachine $name; Out-Result (Get-MvlMachine -Name $name)
        }
        'rm' {
            if (-not (Has-Flag 'yes')) { throw "Destroying '$name' needs --yes." }
            Remove-MvlMachine $name
            Out-Result ([pscustomobject]@{ name = $name; destroyed = $true })
        }
        'build' {
            $repo = Get-Opt 'repo'
            if (-not $name -or -not $repo) { throw 'usage: mvl build <name> --repo owner/name' }
            $r = Invoke-MvlBuild -Name $name -Repo $repo -Ref (Get-Opt 'ref') -Entrypoints (Get-Opt 'entry' 'build') -EvidenceDir (Get-Opt 'evidence') -NoReset:(Has-Flag 'no-reset')
            Out-Result ([pscustomobject]@{ verdict = $r.verdict; commit = $r.commit; runId = $r.runId; minutes = $r.hostMinutes })
            if ($r.verdict -ne 'passed') { exit 1 }
        }
        'api' {
            if ($name -ne 'run') { throw 'usage: mvl api run <collection.json> [-e env.json] [-d data.csv] [-n N] [-r cli,json,junit,html]' }
            $node = & (Get-Module MaterialVmLabs) { Get-MvlNodeExe }
            $cli = Join-Path $PSScriptRoot 'api-cli\run.mjs'
            $apiArgs = @($Argv | Select-Object -Skip 1 | Where-Object { $_ -ne '--json' })
            & $node $cli @apiArgs
            exit $LASTEXITCODE
        }
        'runner' {
            $sub = $name
            $vm = if ($Argv.Count -gt 2) { $Argv[2] } else { $null }
            $repo = Get-Opt 'repo'
            if (-not $vm -or -not $repo) { throw 'usage: mvl runner add|rm|convert <name> --repo owner/name' }
            if ($sub -eq 'add') {
                $token = [Console]::In.ReadLine()
                if (-not $token) { throw 'Pipe the registration token on standard input.' }
                $labels = @((Get-Opt 'labels' '') -split ',' | Where-Object { $_ })
                Register-MvlRunner -Name $vm -Repo $repo -Labels $labels -Token $token.Trim()
                $token = $null
                Out-Result (Get-MvlMachine -Name $vm)
            } elseif ($sub -eq 'rm') { Unregister-MvlRunner -Name $vm -Repo $repo; Out-Result (Get-MvlMachine -Name $vm) }
            elseif ($sub -eq 'convert') {
                Out-Result (Convert-MvlRunnerWorkflows -Name $vm -Repo $repo -Checkout (Get-Opt 'checkout') -Triggers (Get-Opt 'triggers' 'manual') -Push (Get-Opt 'push' 'main') -Run:(Has-Flag 'run') -InstallDeps:(Has-Flag 'install-deps'))
            }
            else { throw 'usage: mvl runner add|rm|convert <name> --repo owner/name' }
        }
        'shot' {
            $s = Get-MvlState $name
            $p = if ($Argv.Count -gt 2 -and -not $Argv[2].StartsWith('--')) { $Argv[2] } else { Join-Path (Get-Location) "$name.png" }
            if (-not (Invoke-MvlBackend $s Screenshot @{ Path = $p })) { throw 'screenshot capture did not produce a file.' }
            Out-Result ([pscustomobject]@{ screenshot = (Resolve-Path $p).Path })
        }
        'tui' { & (Join-Path $PSScriptRoot 'tui.ps1') }
        'install-cli' {
            # Per-user shim in WindowsApps, which Windows already keeps on PATH; no PATH entry changes.
            $dir = Join-Path $env:LOCALAPPDATA 'Microsoft\WindowsApps'
            $bat = Join-Path (Split-Path -Parent $PSScriptRoot) 'mvl.bat'
            $shim = Join-Path $dir 'mvl.cmd'
            [IO.File]::WriteAllText($shim, "@echo off`r`ncall `"$bat`" %*`r`nexit /b %ERRORLEVEL%`r`n")
            Out-Result ([pscustomobject]@{ shim = $shim; target = $bat })
        }
        default { Write-Output $help; exit 2 }
    }
    exit 0
} catch {
    $msg = $_.Exception.Message
    if ($script:json) { [Console]::Out.WriteLine((@{ ok = $false; error = $msg } | ConvertTo-Json -Compress)) }
    else { [Console]::Error.WriteLine("problem: $msg") }
    if ($msg -like 'usage:*') { exit 2 }
    exit 1
}
