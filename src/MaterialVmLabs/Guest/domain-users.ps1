# Runs on the domain controller as the domain Administrator. Lists, adds, resets, disables and enables
# domain users. A new or reset password arrives only through the hypervisor's in-memory guest
# variable. Results go to C:\ProgramData\MaterialVmLabs\users-result.json for the host to read.
param(
    [Parameter(Mandatory)][ValidateSet('list', 'add', 'reset', 'disable', 'enable')][string]$Action,
    [Parameter(Mandatory)][ValidateSet('vmware', 'virtualbox')][string]$Hypervisor,
    [ValidatePattern('\A[A-Za-z0-9][A-Za-z0-9._-]{0,19}\z')][string]$Sam = '',
    [string]$First = '',
    [string]$Last = '',
    [string]$Groups = '',
    [switch]$MustChange
)
$ErrorActionPreference = 'Stop'
$out = 'C:\ProgramData\MaterialVmLabs\users-result.json'
New-Item -ItemType Directory -Path (Split-Path $out) -Force | Out-Null
if (Test-Path -LiteralPath $out) { Remove-Item -LiteralPath $out -Force }
function Save-Result($obj) { $obj | ConvertTo-Json -Depth 5 -Compress | Set-Content -LiteralPath $out -Encoding UTF8 }

function Read-ChannelPassword {
    if ($Hypervisor -eq 'vmware') {
        $pw = "$(& 'C:\Program Files\VMware\VMware Tools\rpctool.exe' 'info-get guestinfo.mvl.userpassword')".Trim()
    } else {
        $vbc = @((Join-Path $env:SystemRoot 'System32\VBoxControl.exe'), (Join-Path $env:ProgramFiles 'Oracle\VirtualBox Guest Additions\VBoxControl.exe')) |
            Where-Object { Test-Path -LiteralPath $_ } | Select-Object -First 1
        $o = if ($vbc) { & $vbc --nologo guestproperty get /MVL/UserPassword } else { '' }
        $pw = if ("$o" -match 'Value:\s*(\S+)') { $Matches[1] } else { '' }
    }
    if (-not $pw) { throw 'No password arrived through the guest channel.' }
    return (ConvertTo-SecureString -String $pw -AsPlainText -Force)
}

try {
    Import-Module ActiveDirectory
    # Right after start-up, Active Directory Web Services may not answer yet (seen 2026-11-30).
    $domain = $null
    for ($i = 0; $i -lt 36 -and -not $domain; $i++) {
        try { $domain = Get-ADDomain } catch { if ($i -eq 35) { throw }; Start-Sleep -Seconds 5 }
    }
    switch ($Action) {
        'list' {
            $users = @(Get-ADUser -Filter * -Properties MemberOf, PasswordLastSet, Enabled, GivenName, Surname, DisplayName |
                Where-Object { $_.SamAccountName -notin @('krbtgt') } | ForEach-Object {
                    [pscustomobject]@{
                        sam = $_.SamAccountName; name = $(if ($_.DisplayName) { $_.DisplayName } else { $_.Name })
                        signIn = "$($domain.NetBIOSName)\$($_.SamAccountName)"; enabled = [bool]$_.Enabled
                        passwordLastSet = $(if ($_.PasswordLastSet) { $_.PasswordLastSet.ToUniversalTime().ToString('o') } else { '' })
                        groups = @($_.MemberOf | ForEach-Object { ($_ -split ',')[0] -replace '^CN=', '' })
                    }
                })
            Save-Result @{ ok = $true; domain = $domain.DNSRoot; netbios = $domain.NetBIOSName; users = $users }
        }
        'add' {
            if (-not $Sam) { throw 'A sign-in name is required.' }
            $display = ("$First $Last").Trim(); if (-not $display) { $display = $Sam }
            New-ADUser -Name $display -SamAccountName $Sam -UserPrincipalName "$Sam@$($domain.DNSRoot)" -GivenName $First -Surname $Last `
                -DisplayName $display -AccountPassword (Read-ChannelPassword) -Enabled $true -ChangePasswordAtLogon ([bool]$MustChange)
            foreach ($g in @($Groups -split ',' | Where-Object { $_ })) { Add-ADGroupMember -Identity $g -Members $Sam }
            Save-Result @{ ok = $true; sam = $Sam; signIn = "$($domain.NetBIOSName)\$Sam" }
        }
        'reset' {
            Set-ADAccountPassword -Identity $Sam -Reset -NewPassword (Read-ChannelPassword)
            if ($MustChange) { Set-ADUser -Identity $Sam -ChangePasswordAtLogon $true }
            Unlock-ADAccount -Identity $Sam
            Save-Result @{ ok = $true; sam = $Sam }
        }
        'disable' { Disable-ADAccount -Identity $Sam; Save-Result @{ ok = $true; sam = $Sam; enabled = $false } }
        'enable' { Enable-ADAccount -Identity $Sam; Save-Result @{ ok = $true; sam = $Sam; enabled = $true } }
    }
    exit 0
} catch {
    Save-Result @{ ok = $false; error = $_.Exception.Message }
    exit 1
}
