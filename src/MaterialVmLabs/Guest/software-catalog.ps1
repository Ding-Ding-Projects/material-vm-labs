# Publishes every installable public Ding Ding Projects app to Software Center on a Configuration
# Manager site. Runs on the domain controller (the site server) while it has the temporary internet
# adapter, as the domain Administrator. Safe to run again: unchanged apps are left alone and apps
# with a newer release get the new installer.
#
# What comes from where:
#   - The app list and the reviewed install rules come from the Ding Ding Projects App Store repository
#     (data/catalog.v1.json and data/install-adapters.v1.json), so there is no second copy to drift.
#   - Each installer is the latest public GitHub release asset that matches the app's reviewed pattern,
#     and its bytes must match the SHA-256 digest GitHub publishes for that asset. The apps are not
#     code-signed, so that digest is the integrity check.
#
# Exit 0 when the catalog was processed (individual apps may still be skipped, each with its reason in
# C:\MaterialVmLabs\roles\software-catalog.json), 1 when the catalog itself could not be published.
param([ValidatePattern('\A[A-Z0-9]{3}\z')][string]$SiteCode = 'LAB', [string]$LogPath = 'C:\MaterialVmLabs\roles\configmgr.log')
$ErrorActionPreference = 'Stop'
$root = 'C:\MaterialVmLabs\roles'
$store = 'C:\SoftwareCatalog'
$share = 'SoftwareCatalog$'
$summaryPath = Join-Path $root 'software-catalog.json'
$sourceRepo = 'Ding-Ding-Projects/ding-ding-app-store'
$headers = @{ 'User-Agent' = 'material-vm-labs-software-catalog'; 'Accept' = 'application/vnd.github+json' }
function Write-Log([string]$m) { Add-Content -LiteralPath $LogPath -Value ("{0:yyyy-MM-dd HH:mm:ss} [catalog] {1}" -f (Get-Date), $m); Write-Host $m }

. (Join-Path $PSScriptRoot 'network.ps1')
. (Join-Path $PSScriptRoot 'configmgr-site.ps1')

function Get-Json([string]$Uri) {
    [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
    # A dropped connection waits for the internet and asks again; a real answer such as 403 is passed on.
    try { return Invoke-WithInternet { Invoke-RestMethod -Uri $Uri -Headers $headers -UseBasicParsing -TimeoutSec 60 } ([Uri]$Uri).Host }
    catch {
        $status = try { [int]$_.Exception.Response.StatusCode } catch { 0 }
        if ($status -eq 403 -or $status -eq 429) { throw "GitHub refused $Uri with $status (the hourly limit for unsigned-in requests is 60). Run the catalog again in an hour." }
        throw "Could not read $Uri`: $($_.Exception.Message)"
    }
}

function Save-Asset([string]$Url, [string]$Target, [string]$Sha256) {
    if ((Test-Path -LiteralPath $Target) -and (Get-FileHash -LiteralPath $Target -Algorithm SHA256).Hash -eq $Sha256) { return 'cached' }
    # Resumes after any drop or stall with no time limit (network.ps1); a partial .part is kept for that.
    Save-Url $Url "$Target.part"
    $actual = (Get-FileHash -LiteralPath "$Target.part" -Algorithm SHA256).Hash
    if ($actual -ne $Sha256) { Remove-Item -LiteralPath "$Target.part" -Force; throw "SHA-256 $actual does not match the published $Sha256; the file was deleted" }
    Move-Item -LiteralPath "$Target.part" -Destination $Target -Force
    return 'downloaded'
}

function New-DetectionScript([string[]]$Names) {
    # Installed when any uninstall entry, per machine or per user, carries one of the reviewed display names.
    # JScript, because clients refuse unsigned PowerShell detection scripts (seen 2026-12-01: every app in
    # Software Center showed an error) and that setting is not the catalog's to loosen.
    $list = ($Names | ForEach-Object {
            '"' + (-join ($_.ToLowerInvariant().ToCharArray() | ForEach-Object { if ("$_" -match '[a-z0-9 ._()-]') { "$_" } else { '\u{0:x4}' -f [int]$_ } })) + '"'
        }) -join ', '
    return @"
var names = [$list];
var reg = GetObject("winmgmts:{impersonationLevel=impersonate}!\\\\.\\root\\default:StdRegProv");
function call(method, hive, key, value) {
    var p = reg.Methods_(method).InParameters.SpawnInstance_();
    p.hDefKey = hive; p.sSubKeyName = key;
    if (value) { p.sValueName = value; }
    return reg.ExecMethod_(method, p); }
var places = [[0x80000002, "SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall"], [0x80000002, "SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall"], [0x80000001, "SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall"]];
// Many installers add a version or details after the name: "Ollama version 0.9", "Thunderbird (x64 en-US)".
function named(shown, name) { return shown.indexOf(name) == 0 && /^$|^ (\(|(version )?v?\d)/.test(shown.substring(name.length)); }
var found = false;
for (var i = 0; i < places.length && !found; i++) {
    var keys = call("EnumKey", places[i][0], places[i][1]).sNames;
    if (keys == null) { continue; }
    keys = new VBArray(keys).toArray();
    for (var k = 0; k < keys.length && !found; k++) {
        var shown = call("GetStringValue", places[i][0], places[i][1] + "\\" + keys[k], "DisplayName").sValue;
        if (shown == null) { continue; }
        for (var n = 0; n < names.length; n++) { if (named(String(shown).toLowerCase(), names[n])) { found = true; } }
    } }
if (found) { WScript.Echo("Installed"); }
WScript.Quit(0);
"@
}

$results = New-Object System.Collections.Generic.List[object]
try {
    $free = (Get-PSDrive -Name C).Free
    # Running again only downloads new releases, so the installers already here do not need room twice.
    $need = if (Get-ChildItem -LiteralPath $store -Recurse -File -ErrorAction SilentlyContinue | Select-Object -First 1) { 10GB } else { 30GB }
    if ($free -lt $need) { throw "The domain controller has $([math]::Round($free / 1GB)) GB free; the catalog needs about $($need / 1GB) GB for installers and the content library." }

    Write-Log "reading the app list and install rules from $sourceRepo"
    $catalog = Get-Json "https://raw.githubusercontent.com/$sourceRepo/main/data/catalog.v1.json"
    $rules = Get-Json "https://raw.githubusercontent.com/$sourceRepo/main/data/install-adapters.v1.json"
    if ($catalog.schemaVersion -ne 1 -or $rules.schemaVersion -ne 1) { throw "Unexpected catalog schema ($($catalog.schemaVersion), $($rules.schemaVersion)); this lab understands version 1." }
    $commit = (Get-Json "https://api.github.com/repos/$sourceRepo/commits/main").sha
    $byId = @{}; foreach ($r in $rules.adapters) { $byId[$r.appId] = $r }

    New-Item -ItemType Directory -Path $store -Force | Out-Null
    if (-not (Get-SmbShare -Name $share -ErrorAction SilentlyContinue)) {
        New-SmbShare -Name $share -Path $store -ReadAccess 'Everyone' -FullAccess 'BUILTIN\Administrators' | Out-Null
        Write-Log "content share \\$env:COMPUTERNAME\$share created"
    }
    Enter-CMSite $SiteCode
    # Same as role-step.ps1: no AD: drive, which failed to load right after a schema change.
    $domain = Get-Domain
    $fqdn = "$env:COMPUTERNAME.$($domain.DNSRoot)"
    # Software Center shows user deployments to domain users, so they must be discovered into All Users.
    # The catalog is meant to be run again, so the container may already be there from last time.
    Invoke-OnceOk { Set-CMDiscoveryMethod -ActiveDirectoryUserDiscovery -SiteCode $SiteCode -Enabled $true -AddActiveDirectoryContainer "LDAP://$($domain.DistinguishedName)" | Out-Null }
    Invoke-CMUserDiscovery -SiteCode $SiteCode

    foreach ($app in @($catalog.apps)) {
        $row = [ordered]@{ appId = $app.id; name = $app.displayName; repository = $app.repository; status = ''; version = ''; detail = '' }
        try {
            $rule = $byId[$app.id]
            if ($app.availability -ne 'installable' -or -not $rule -or -not $rule.supported) {
                $row.status = 'skipped'; $row.detail = $(if ($rule -and $rule.PSObject.Properties['blocker']) { $rule.blocker } else { 'The App Store marks this app as not installable.' })
                continue
            }
            if ($rule.family -eq 'portable-zip') { $row.status = 'skipped'; $row.detail = 'Portable ZIP app with no installer, so Software Center has nothing to run.'; continue }
            $release = Get-Json "https://api.github.com/repos/Ding-Ding-Projects/$($app.repository)/releases/latest"
            $pattern = New-Object Text.RegularExpressions.Regex ($rule.assetPattern.source)
            $assets = @($release.assets | Where-Object { $pattern.IsMatch($_.name) })
            if ($assets.Count -ne 1) { $row.status = 'skipped'; $row.detail = "Release $($release.tag_name) has $($assets.Count) files matching the reviewed installer pattern, not exactly one."; continue }
            $asset = $assets[0]
            if (-not ($asset.PSObject.Properties['digest'] -and "$($asset.digest)" -match '\Asha256:([0-9a-f]{64})\z')) { $row.status = 'skipped'; $row.detail = "GitHub publishes no SHA-256 digest for $($asset.name)."; continue }
            $sha = $Matches[1].ToUpperInvariant()
            $version = ($release.tag_name -replace '[^0-9A-Za-z.+_-]', '_')
            $row.version = $release.tag_name
            $folder = Join-Path (Join-Path $store $app.id) $version
            New-Item -ItemType Directory -Path $folder -Force | Out-Null
            $fetch = Save-Asset $asset.browser_download_url (Join-Path $folder $asset.name) $sha
            $argText = ($rule.installArguments | ForEach-Object { if ($_ -match ' ') { '"' + $_ + '"' } else { $_ } }) -join ' '
            $command = if ($rule.family -eq 'msi') { "msiexec.exe /i `"$($asset.name)`" $argText" } else { "`"$($asset.name)`" $argText" }
            $perUser = $rule.family -eq 'squirrel'
            $unc = "\\$env:COMPUTERNAME\$share\$($app.id)\$version"
            $dtName = "$($app.displayName) installer"
            $existing = Get-CMApplication -Name $app.displayName -Fast
            if (-not $existing) {
                New-CMApplication -Name $app.displayName -Publisher 'Ding Ding Projects' -SoftwareVersion $release.tag_name -LocalizedName $app.displayName -LocalizedDescription "Public Ding Ding Projects app from github.com/Ding-Ding-Projects/$($app.repository). Unsigned; verified against the GitHub SHA-256 digest." -AutoInstall $true | Out-Null
                Add-CMScriptDeploymentType -ApplicationName $app.displayName -DeploymentTypeName $dtName -ContentLocation $unc -InstallCommand $command `
                    -ScriptLanguage JavaScript -ScriptText (New-DetectionScript @($rule.registryDisplayNames)) `
                    -InstallationBehaviorType $(if ($perUser) { 'InstallForUser' } else { 'InstallForSystem' }) `
                    -LogonRequirementType $(if ($perUser) { 'OnlyWhenUserLoggedOn' } else { 'WhetherOrNotUserLoggedOn' }) `
                    -UserInteractionMode Hidden -MaximumRuntimeMins 60 -EstimatedRuntimeMins 10 | Out-Null
                Start-CMContentDistribution -ApplicationName $app.displayName -DistributionPointName $fqdn | Out-Null
                $row.status = 'published'
            } elseif ($existing.SoftwareVersion -ne $release.tag_name) {
                Set-CMScriptDeploymentType -ApplicationName $app.displayName -DeploymentTypeName $dtName -ContentLocation $unc -InstallCommand $command | Out-Null
                Set-CMApplication -Name $app.displayName -SoftwareVersion $release.tag_name | Out-Null
                Update-CMDistributionPoint -ApplicationName $app.displayName -DeploymentTypeName $dtName | Out-Null
                $row.status = 'updated'; $row.detail = "was $($existing.SoftwareVersion)"
            } else {
                $row.status = 'unchanged'
            }
            if ($existing) {
                # Apps published before the detection rule changed still carry the old one.
                $dt = Get-CMDeploymentType -ApplicationName $app.displayName -DeploymentTypeName $dtName
                if ($dt.SDMPackageXML -notmatch 'function named') {
                    Set-CMScriptDeploymentType -ApplicationName $app.displayName -DeploymentTypeName $dtName -ScriptLanguage JavaScript -ScriptText (New-DetectionScript @($rule.registryDisplayNames)) | Out-Null
                    $row.status = 'updated'; $row.detail = "$($row.detail) detection rule replaced".Trim()
                }
            }
            if (-not (Get-CMApplicationDeployment -Name $app.displayName -CollectionName 'All Users' -ErrorAction SilentlyContinue)) {
                New-CMApplicationDeployment -Name $app.displayName -CollectionName 'All Users' -DeployAction Install -DeployPurpose Available -UserNotification DisplaySoftwareCenterOnly | Out-Null
            }
            if (-not $row.detail) { $row.detail = "$($asset.name) $fetch" }
        } catch {
            $row.status = 'failed'; $row.detail = $_.Exception.Message
        } finally {
            Write-Log ("{0,-10} {1} {2} {3}" -f $row.status, $row.name, $row.version, $row.detail)
            $results.Add([pscustomobject]$row)
        }
    }

    $offered = @($results | Where-Object { $_.status -in 'published', 'updated', 'unchanged' }).Count
    $summary = [ordered]@{
        generatedUtc = (Get-Date).ToUniversalTime().ToString('o'); source = $sourceRepo; sourceCommit = $commit
        offered = $offered; skipped = @($results | Where-Object status -eq 'skipped').Count; failed = @($results | Where-Object status -eq 'failed').Count
        apps = $results
    }
    Set-Location C:\
    $summary | ConvertTo-Json -Depth 4 | Set-Content -LiteralPath $summaryPath -Encoding UTF8
    Write-Log "Software Center offers $offered apps ($($summary.skipped) skipped, $($summary.failed) failed) from $sourceRepo at $($commit.Substring(0, 7))"
    if ($offered -eq 0) { throw 'No app could be published.' }
    exit 0
} catch {
    Write-Log "FAILED: $($_.Exception.Message)"
    exit 1
}
