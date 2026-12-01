# Network helpers shared by the guest role scripts (dot-sourced by role-step.ps1 and software-catalog.ps1,
# which provide Write-Log). The guest reaches the internet through this PC, whose Wi-Fi can drop and come
# back at any time, so nothing here gives up because the network went away: it waits, with no deadline,
# and carries on where it stopped. Only a real answer (404, refused, a hash that does not match) fails.

# curl exit codes that mean the connection dropped, stalled or never came up.
$script:CurlNetworkExitCodes = @(5, 6, 7, 16, 18, 28, 35, 52, 55, 56, 92)

function Test-Internet([string]$HostName = 'download.microsoft.com') {
    $client = New-Object Net.Sockets.TcpClient
    try { $task = $client.ConnectAsync($HostName, 443); return ($task.Wait(5000) -and $client.Connected) }
    catch { return $false }
    finally { $client.Close() }
}

function Wait-Internet([string]$HostName = 'download.microsoft.com') {
    # Returns at once when the host answers; otherwise waits for as long as it takes.
    if (Test-Internet $HostName) { return }
    Write-Log "no internet connection to $HostName; waiting for it to come back"
    for ($i = 1; -not (Test-Internet $HostName); $i++) {
        Start-Sleep -Seconds 15
        # The domain controller's own DNS server remembers failed lookups from the outage; forget them.
        if (Get-Command Clear-DnsServerCache -ErrorAction SilentlyContinue) { Clear-DnsServerCache -Force -ErrorAction SilentlyContinue }
        if ($i % 20 -eq 0) { Write-Log "still waiting for the internet connection ($([int]($i / 4)) minutes so far)" }
    }
    Write-Log 'the internet connection is back; carrying on'
}

function Save-Url([string]$Url, [string]$Path) {
    # Downloads to $Path, resuming after any drop or stall. A stall is under 1 KB/s for two minutes, never
    # a total time limit, so a slow link still finishes.
    $ErrorActionPreference = 'Continue'   # curl reports progress on stderr
    $hostName = ([Uri]$Url).Host
    for ($try = 1; ; $try++) {
        & curl.exe -fsSL --retry 3 --retry-connrefused --connect-timeout 30 --speed-limit 1024 --speed-time 120 -C - -o $Path $Url
        $code = $LASTEXITCODE
        if ($code -eq 0) { return }
        if ($code -eq 33) { Remove-Item -LiteralPath $Path -Force -ErrorAction SilentlyContinue; continue }   # server will not resume: start over
        if ($code -notin $script:CurlNetworkExitCodes) { throw "Download of $Url failed (curl exit $code)." }
        Write-Log "download from $hostName interrupted (curl exit $code, try $try); resuming"
        Wait-Internet $hostName
        Start-Sleep -Seconds 5
    }
}

function Invoke-WithInternet([scriptblock]$Action, [string]$HostName = 'download.microsoft.com') {
    # Runs $Action; when it fails while the internet is down, waits for the connection and runs it again.
    # A failure while the internet is up is a real failure and is passed on.
    while ($true) {
        try { return (& $Action) }
        catch {
            if (Test-Internet $HostName) { throw }
            Write-Log "lost the internet connection ($($_.Exception.Message))"
            Wait-Internet $HostName
        }
    }
}

function Get-Domain {
    # The role never uses the AD: drive, and creating it failed right after extadsch.exe changed the schema
    # (seen 2026-12-01: "InitializeDefaultDrives ... failed"). Skip the drive and give AD Web Services a
    # bounded few minutes to answer: just after a restart it replies
    # "Server instance not found on the given port" until the directory is up (seen 2026-12-01 in the catalog).
    $env:ADPS_LoadDefaultDrive = 0
    Import-Module ActiveDirectory
    for ($i = 1; ; $i++) {
        try { return Get-ADDomain }
        catch { if ($i -ge 36) { throw }; Start-Sleep -Seconds 5 }
    }
}
