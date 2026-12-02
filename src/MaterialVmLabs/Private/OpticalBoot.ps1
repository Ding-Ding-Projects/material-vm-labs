Set-StrictMode -Version 2.0

function Get-MvlScreenKind {
    param([Parameter(Mandatory)][string]$Path)
    Add-Type -AssemblyName System.Drawing
    $frame = [Drawing.Bitmap]::new($Path)
    try {
        $native = Get-MvlOpticalFrameKind $frame
        if ($native -in @('setup', 'expired') -or ($frame.Width -eq 1024 -and $frame.Height -eq 768)) { return $native }
        if ($frame.Width -lt 320 -or $frame.Height -lt 240) { return $native }

        # Firmware can keep the same physical font across modes, or scale the whole view.
        # Check both layouts, giving the firmware error priority over any live-looking line.
        $normalized = [Drawing.Bitmap]::new(1024, 768)
        try {
            $graphics = [Drawing.Graphics]::FromImage($normalized)
            try {
                $graphics.InterpolationMode = [Drawing.Drawing2D.InterpolationMode]::NearestNeighbor
                $graphics.PixelOffsetMode = [Drawing.Drawing2D.PixelOffsetMode]::Half
                $graphics.DrawImage($frame, 0, 0, $normalized.Width, $normalized.Height)
            } finally { $graphics.Dispose() }
            $scaled = Get-MvlOpticalFrameKind $normalized
            if ($scaled -in @('expired', 'setup', 'prompt')) { return $scaled }
            return $native
        } finally { $normalized.Dispose() }
    } finally { $frame.Dispose() }
}

function Get-MvlOpticalFrameKind {
    param([Parameter(Mandatory)][Drawing.Bitmap]$Frame)
    if ($frame.Width -lt 620 -or $frame.Height -lt 400) { return 'unknown' }

    # Microsoft EFI optical media prints this line in a 12-pixel monospace grid.
    # Test every character cell, including the empty spaces, independent of its countdown dots.
    $promptText = 'Press any key to boot from CD or DVD'
    $prompt = $true
    for ($cell = 0; $cell -lt $promptText.Length; $cell++) {
        $ink = 0
        $left = 32 + 12 * $cell
        for ($x = $left; $x -lt $left + 12; $x += 2) {
            for ($y = 18; $y -le 36; $y += 2) {
                $c = $frame.GetPixel($x, $y)
                if ($c.R -gt 190 -and $c.G -gt 190 -and $c.B -gt 190) { $ink++ }
            }
        }
        if (($promptText[$cell] -eq ' ' -and $ink -ne 0) -or ($promptText[$cell] -ne ' ' -and $ink -lt 4)) {
            $prompt = $false
            break
        }
    }

    # EFI preserves its expired white DVD prompt above the two dim BdsDxe lines.
    # The firmware lines start at the far left and must occupy two separate row bands.
    $bands = 0
    $rowsWithInk = 0
    for ($y = 86; $y -le 155; $y++) {
        $ink = 0
        for ($x = 0; $x -lt 430; $x += 4) {
            $c = $frame.GetPixel($x, $y)
            if ($c.R -gt 80 -and $c.G -gt 80 -and $c.B -gt 80 -and $c.R -eq $c.G -and $c.G -eq $c.B) { $ink++ }
        }
        if ($ink -ge 20) { $rowsWithInk++ }
        else {
            if ($rowsWithInk -ge 5) { $bands++ }
            $rowsWithInk = 0
        }
    }
    if ($rowsWithInk -ge 5) { $bands++ }

    $body = 0
    $setupBackground = 0
    for ($y = 160; $y -lt $frame.Height; $y += 12) {
        for ($x = 0; $x -lt $frame.Width; $x += 12) {
            $c = $frame.GetPixel($x, $y)
            if ($c.R -gt 75 -or $c.G -gt 75 -or $c.B -gt 75) { $body++ }
            if ($c.B -gt 70 -and $c.B -gt $c.G + 25 -and $c.B -gt $c.R + 12) { $setupBackground++ }
        }
    }
    if ($body -lt 8 -and $bands -eq 2) { return 'expired' }
    if ($setupBackground -gt $frame.Width * ($frame.Height - 160) / 360) { return 'setup' }
    if ($body -ge 8) { return 'busy' }
    if ($prompt -and $bands -eq 0) { return 'prompt' }
    return 'unknown'
}

function Start-MvlVboxOpticalSetup {
    param([Parameter(Mandatory)]$State, [Parameter(Mandatory)][string]$Dir, [int]$WatchSeconds = 180)
    $shot = Join-Path $Dir 'boot-watch.png'
    $watchState = @{ kind = 'unknown'; pressed = $false; limit = $WatchSeconds }
    $clock = [Diagnostics.Stopwatch]::StartNew()
    $probe = {
        try {
            if ($clock.Elapsed.TotalSeconds -ge $watchState.limit) { return 'gone' }
            if ($watchState.kind -in @('setup', 'expired')) { return 'alive' }
            $captureStarted = $clock.Elapsed.TotalMilliseconds
            if (!(Invoke-MvlBackend $State Screenshot @{ Path = $shot; TimeoutSeconds = 2 })) { return 'alive' }
            $watchState.kind = Get-MvlScreenKind $shot
            if ($watchState.kind -eq 'busy') {
                # A firmware splash may be visible before the DVD prompt. A new busy frame is
                # evidence of boot progress only after this invocation touched the DVD prompt.
                $watchState.kind = if ($watchState.pressed) { 'setup' } else { 'unknown' }
            }
            if ($watchState.kind -eq 'prompt' -and !$watchState.pressed -and
                    $clock.Elapsed.TotalMilliseconds - $captureStarted -lt 1500) {
                # One press, including an uncertain send. Retrying might activate Setup's Cancel button.
                $watchState.pressed = $true
                Invoke-MvlBackend $State BootKey | Out-Null
            }
        } catch { $watchState.detail = $_.Exception.Message }
        return 'alive'
    }

    # The native command invokes this same probe while startvm is still running.
    Invoke-MvlBackend $State Start @{ BootWatch = $probe }
    while ($watchState.kind -notin @('setup', 'expired') -and $clock.Elapsed.TotalSeconds -lt $WatchSeconds) {
        & $probe | Out-Null
        if ($watchState.kind -notin @('setup', 'expired')) { Start-Sleep -Milliseconds 200 }
    }
    if ($watchState.kind -eq 'expired') {
        throw "The Windows installation DVD prompt expired for '$($State.name)' and EFI found no bootable device. Check the attached Microsoft installation DVD and retry provisioning with a fresh lab machine name. The failed guest is retained for inspection. Last frame: $shot"
    }
    if ($watchState.kind -ne 'setup') {
        $detail = if ($watchState.ContainsKey('detail')) { " Last observation: $($watchState.detail)" } else { '' }
        throw "Could not confirm Windows Setup startup for '$($State.name)' within $WatchSeconds seconds. Check the attached Windows installation DVD and the guest console.$detail Last available frame: $shot"
    }
    Remove-Item -LiteralPath $shot -Force -ErrorAction SilentlyContinue
}
