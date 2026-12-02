param([string[]]$Arguments = @())

function Read-SetupChoice([string[]]$choices, [int]$selected) {
    while ($true) {
        for ($i = 0; $i -lt $choices.Count; $i++) {
            $marker = if ($i -eq $selected) { '>' } else { ' ' }
            Write-Host "$marker $($choices[$i])"
        }
        switch ([Console]::ReadKey($true).Key) {
            'UpArrow'   { $selected = ($selected + $choices.Count - 1) % $choices.Count }
            'DownArrow' { $selected = ($selected + 1) % $choices.Count }
            'Enter'     { return $selected }
            'Escape'    { return -1 }
        }
    }
}

$fields = Get-MvlSetupFields
$options = @{}
for ($i = 0; $i -lt $Arguments.Count; $i++) {
    $arg = $Arguments[$i]
    if ($arg -in @('--non-interactive', '--plain', '--json')) {
        $options[$arg] = $true
        continue
    }
    if ($arg -ne '--home' -and $arg -notin @($fields | ForEach-Object { "--$($_.key)" })) {
        throw "usage: unrecognized setup option '$arg'. See mvl --help."
    }
    if ($i + 1 -ge $Arguments.Count -or $Arguments[$i + 1].StartsWith('--')) {
        throw "usage: $arg requires a value."
    }
    $options[$arg] = $Arguments[++$i]
}
if ($options.ContainsKey('--json') -and -not $options.ContainsKey('--non-interactive')) {
    throw 'usage: mvl setup --json requires --non-interactive.'
}
$baseline = Get-MvlSetupDefaults
$values = [ordered]@{}
foreach ($field in $fields) {
    $key = $field.key
    $values[$key] = if ($options.ContainsKey("--$key")) {
        ConvertTo-MvlSetupValue $field $options["--$key"]
    } else { $baseline.values[$key] }
}
if (-not $options.ContainsKey('--non-interactive')) {
    $plain = $options.ContainsKey('--plain') -or [Console]::IsInputRedirected -or [Console]::IsOutputRedirected
    if (-not $plain) {
        try { $null = [Console]::KeyAvailable } catch { $plain = $true }
    }
    Write-Host 'Lab machine defaults / 實驗室虛擬機預設值'
    Write-Host 'These choices apply when you create a lab machine. / 呢啲選項會喺建立虛擬機嗰陣用。'
    for ($step = 0; $step -le $fields.Count;) {
        $review = $step -eq $fields.Count
        if ($review) {
            Write-Host 'Review before saving / 儲存前覆核'
            Write-Host "Configuration / 設定檔 $($baseline.path)"
            foreach ($field in $fields) { Write-Host "  $($field.en) / $($field.yue)   $($values[$field.key])" }
            $choices = @('Save / 儲存', 'Back / 返回', 'Cancel / 取消')
            if ($plain) {
                Write-Host 'Type save, back, or cancel. / 輸入 save、back 或 cancel。'
                $inputValue = [Console]::ReadLine()
                if ($null -ne $inputValue) { $inputValue = $inputValue.Trim() }
            }
            else {
                Write-Host 'Use Up and Down, Enter to select, Esc to cancel. / 用上下鍵揀選，Enter 確認，Esc 取消。'
                $selected = Read-SetupChoice $choices 0
                $inputValue = if ($selected -lt 0) { 'cancel' } else { @('save', 'back', 'cancel')[$selected] }
            }
            if ($plain -and $null -eq $inputValue) { return [pscustomobject]@{ cancelled = $true } }
            if ($inputValue -eq 'save') { break }
            if ($inputValue -eq 'back') { $step--; continue }
            if ($inputValue -eq 'cancel') { return [pscustomobject]@{ cancelled = $true } }
            continue
        }
        $field = $fields[$step]
        $key = $field.key
        Write-Host "[$($step + 1)/$($fields.Count)] $($field.en) / $($field.yue)   [$($values[$key])]"
        if ($field.ContainsKey('choices') -and -not $plain) {
            Write-Host 'Use Up and Down, Enter to select, Esc to go back. / 用上下鍵揀選，Enter 確認，Esc 返回。'
            $selected = Read-SetupChoice @($field.choices + 'Back / 返回' + 'Cancel / 取消') ([array]::IndexOf($field.choices, $values[$key]))
            $inputValue = if ($selected -eq $field.choices.Count + 1) { 'cancel' }
                elseif ($selected -eq -1 -or $selected -eq $field.choices.Count) { 'back' }
                else { $field.choices[$selected] }
        } else {
            if ($field.ContainsKey('choices')) { Write-Host ($field.choices -join ' | ') }
            else {
                Write-Host "Enter a whole number from $($field.min) to $($field.max). / 輸入 $($field.min) 至 $($field.max) 嘅整數。"
            }
            Write-Host 'Enter keeps this value. Type back or cancel. / 撳 Enter 保留，或者輸入 back 或 cancel。'
            $inputValue = [Console]::ReadLine()
            if ($null -eq $inputValue) { return [pscustomobject]@{ cancelled = $true } }
            $inputValue = $inputValue.Trim()
        }
        if ($inputValue -eq 'cancel') { return [pscustomobject]@{ cancelled = $true } }
        if ($inputValue -eq 'back') { $step = [Math]::Max(0, $step - 1); continue }
        if ($inputValue) {
            try { $values[$key] = ConvertTo-MvlSetupValue $field $inputValue }
            catch {
                Write-Host 'That value is invalid. Choose a displayed option or enter a number in range. / 輸入無效，請揀顯示嘅選項或者輸入範圍內嘅數字。'
                continue
            }
        }
        $step++
    }
}
$changed = Set-MvlSetupDefaults $baseline $values
$verified = Get-MvlSetupDefaults
foreach ($key in $values.Keys) {
    if ($verified.values[$key] -ne $values[$key]) { throw "Machine default '$key' did not match after saving." }
}
[pscustomobject]@{ cancelled = $false; changed = $changed; path = $verified.path; values = $verified.values }
