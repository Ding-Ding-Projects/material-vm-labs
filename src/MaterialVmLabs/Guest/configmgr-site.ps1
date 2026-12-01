# Configuration Manager helpers shared by role-step.ps1 and software-catalog.ps1 (they provide Write-Log).

function Enter-CMSite([string]$SiteCode) {
    # Loads the console's PowerShell module and switches to the site drive. The module only makes that
    # drive by itself once the console has connected before, which never happened right after an unattended
    # install (seen 2026-12-01: "A drive with the name 'LAB' does not exist"). So the drive is made here,
    # giving the SMS Provider a bounded ten minutes to start answering after the install.
    $console = "${env:ProgramFiles(x86)}\Microsoft Endpoint Manager\AdminConsole\bin\ConfigurationManager.psd1"
    if (-not (Test-Path $console)) { $console = "${env:ProgramFiles(x86)}\Microsoft Configuration Manager\AdminConsole\bin\ConfigurationManager.psd1" }
    if (-not (Test-Path $console)) { throw 'Configuration Manager is not installed on this server.' }
    Import-Module $console
    $provider = "$env:COMPUTERNAME.$((Get-WmiObject Win32_ComputerSystem).Domain)"
    for ($i = 1; -not (Get-PSDrive -Name $SiteCode -PSProvider CMSite -ErrorAction SilentlyContinue); $i++) {
        try { New-PSDrive -Name $SiteCode -PSProvider CMSite -Root $provider -Scope Global -ErrorAction Stop | Out-Null }
        catch {
            if ($i -ge 40) { throw "The Configuration Manager site $SiteCode did not answer on $provider after ten minutes: $($_.Exception.Message)" }
            if ($i -eq 1) { Write-Log "waiting for the SMS Provider on $provider to answer" }
            Start-Sleep -Seconds 15
        }
    }
    Set-Location "$($SiteCode):"
}
