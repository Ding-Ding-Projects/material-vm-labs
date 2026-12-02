# Host-side defaults for newly created lab machines. Existing machine records are untouched.
function Get-MvlSetupPath {
    $root = if ($env:MVL_HOME) { $env:MVL_HOME } else { Join-Path $env:LOCALAPPDATA 'MaterialVmLabs' }
    return $ExecutionContext.SessionState.Path.GetUnresolvedProviderPathFromPSPath((Join-Path $root 'machine-defaults.json'))
}

function Get-MvlSetupFields {
    return @(
        @{ key = 'hv'; en = 'Hypervisor'; yue = '虛擬機平台'; default = 'auto'; choices = @('auto', 'vmware', 'virtualbox') }
        @{ key = 'mem'; en = 'Memory in MB'; yue = '記憶體（MB）'; default = 8192; min = 2048; max = 65536 }
        @{ key = 'cpus'; en = 'Virtual CPUs'; yue = '虛擬處理器'; default = 4; min = 1; max = 32 }
        @{ key = 'disk'; en = 'Disk size in GB'; yue = '磁碟大小（GB）'; default = 96; min = 40; max = 1024 }
        @{ key = 'net'; en = 'Network'; yue = '網絡'; default = 'nat'; choices = @('nat', 'bridged', 'hostonly') }
    )
}

function ConvertTo-MvlSetupValue($field, $value) {
    if ($field.ContainsKey('choices')) {
        if ([string]$value -notin $field.choices) { throw "usage: --$($field.key) must be one of $($field.choices -join ', ')." }
        return ([string]$value).ToLowerInvariant()
    }
    $number = 0
    if (-not [int]::TryParse([string]$value, [ref]$number) -or $number -lt $field.min -or $number -gt $field.max) {
        throw "usage: --$($field.key) must be an integer from $($field.min) to $($field.max)."
    }
    return $number
}

function Get-MvlSetupDefaults {
    $path = Get-MvlSetupPath
    $raw = if ([IO.File]::Exists($path)) { [IO.File]::ReadAllText($path) } else { $null }
    $stored = if ($null -ne $raw) {
        try { $raw | ConvertFrom-Json -ErrorAction Stop } catch { throw 'Machine defaults are invalid JSON. Preserve the file and repair it before continuing.' }
    }
    $values = [ordered]@{}
    $fields = Get-MvlSetupFields
    if ($null -ne $raw -and ($stored -isnot [pscustomobject] -or
        -not $stored.PSObject.Properties['version'] -or $stored.version -ne 1)) {
        throw 'Machine defaults have an unsupported format. Preserve the file before continuing.'
    }
    foreach ($field in $fields) {
        $key = $field.key
        if ($null -ne $raw) {
            if (-not $stored.PSObject.Properties[$key]) { throw "Machine defaults are missing '$key'. Preserve the file before continuing." }
            $values[$key] = ConvertTo-MvlSetupValue $field $stored.$key
        } else { $values[$key] = $field.default }
    }
    return [pscustomobject]@{ path = $path; raw = $raw; values = $values }
}

function Set-MvlSetupDefaults($baseline, $values) {
    $record = [ordered]@{ version = 1 }
    $changed = $null -eq $baseline.raw
    foreach ($field in (Get-MvlSetupFields)) {
        $key = $field.key
        $record[$key] = ConvertTo-MvlSetupValue $field $values[$key]
        if ($record[$key] -ne $baseline.values[$key]) { $changed = $true }
    }
    if (-not $changed) { return $false }
    $path = $baseline.path
    $root = Split-Path -Parent $path
    [IO.Directory]::CreateDirectory($root) | Out-Null
    $lock = [IO.File]::Open("$path.lock", 'OpenOrCreate', 'ReadWrite', 'None')
    $temporary = Join-Path $root ('.machine-defaults-' + [guid]::NewGuid().ToString('N') + '.tmp')
    try {
        $current = if ([IO.File]::Exists($path)) { [IO.File]::ReadAllText($path) } else { $null }
        if ($current -cne $baseline.raw) { throw 'Machine defaults changed during setup. Run setup again to review the latest values.' }
        [IO.File]::WriteAllText($temporary, ($record | ConvertTo-Json))
        if ($null -eq $current) { [IO.File]::Move($temporary, $path) }
        else { [IO.File]::Replace($temporary, $path, [NullString]::Value) }
    } finally {
        [IO.File]::Delete($temporary)
        $lock.Dispose()
    }
    return $true
}
