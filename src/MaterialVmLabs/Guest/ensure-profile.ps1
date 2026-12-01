# Makes sure the account the host signs in with has a real Windows profile.
#
# After promotion to a domain controller, Windows had no profile entry for the domain
# Administrator, so every guest sign-in got a new temporary profile (event 1511). Installers then
# failed inside it: SQL Server setup stopped with 0x8000FFFF while .NET checked the file's security
# zone, and CIM calls failed with "marked for deletion" (seen 2026-12-01). CreateProfile writes the
# missing entry; the next sign-in then loads C:\Users\<name>.
#
# Exit 0 when the profile already existed or was created, 1 on failure. Safe to run any number of times.
$ErrorActionPreference = 'Stop'
try {
    $identity = [Security.Principal.WindowsIdentity]::GetCurrent()
    $sid = $identity.User.Value
    $key = "HKLM:\SOFTWARE\Microsoft\Windows NT\CurrentVersion\ProfileList\$sid"
    if (Test-Path -LiteralPath $key) {
        Write-Host "profile already registered at $((Get-ItemProperty -LiteralPath $key).ProfileImagePath)"
        exit 0
    }
    Add-Type -Namespace MaterialVmLabs -Name UserProfile -MemberDefinition @'
[DllImport("userenv.dll", CharSet = CharSet.Unicode, SetLastError = true)]
public static extern int CreateProfile(string pszUserSid, string pszUserName, System.Text.StringBuilder pszProfilePath, uint cchProfilePath);
'@
    $name = ($identity.Name -split '\\')[-1]
    $path = New-Object System.Text.StringBuilder 260
    $hr = [MaterialVmLabs.UserProfile]::CreateProfile($sid, $name, $path, 260)
    if ($hr -ne 0) { throw ('CreateProfile returned 0x{0:X8}' -f $hr) }
    Write-Host "profile created at $($path.ToString()); the next sign-in uses it"
    exit 0
} catch {
    Write-Host "could not create the profile: $($_.Exception.Message)"
    exit 1
}
