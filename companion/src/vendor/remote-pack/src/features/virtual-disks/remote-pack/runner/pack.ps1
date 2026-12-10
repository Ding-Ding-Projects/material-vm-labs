# Runs on a GitHub-hosted Windows runner inside a temporary public repository created for one Quick pack job.
#
# The repository and its logs are public, so this script prints only counts, sizes, stages and timings: never a file name,
# folder name, path, label or the password. Every message goes through Say, which takes a fixed message and numbers only.
# Exceptions are reported by stage and type, never by message, because a message can contain a path.
#
# Input:  release INPUT_TAG holds manifest.json and part-NNNN.bin: HUISRC1(zip{pack.json, files/...}).
# Output: release OUTPUT_TAG holds vhdx-manifest.json + vhdx parts (HUISRC1 of the VHDX) and checks-manifest.json + checks
#         parts (HUISRC1 of a JSON list of every file's SHA-256 read back from the mounted VHDX).
# Secret: PACK_PASSWORD (Actions secret on the temporary repository). Token: GH_TOKEN (the job's own token).
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
Set-StrictMode -Version 3

$PartBytes = [long](1.5 * 1GB)
$Magic = [Text.Encoding]::ASCII.GetBytes("HUISRC1`n")
$Stage = 'start'

function Say([string]$Message, [long[]]$Numbers = @()) {
  # Only a fixed message and numbers reach the public log.
  if ($Message -notmatch '^[A-Za-z ,.:;()%/{}0-9-]+$') { throw 'Refusing to print a message that is not fixed text.' }
  Write-Host ([string]::Format($Message, [object[]]$Numbers))
}
function Step([string]$Name) { $script:Stage = $Name; Say "Stage: $Name" }

function Get-Sha256([string]$File) { (Get-FileHash -LiteralPath $File -Algorithm SHA256).Hash.ToLowerInvariant() }

function Read-Manifest([string]$Directory, [string]$Name) {
  $m = Get-Content -LiteralPath (Join-Path $Directory $Name) -Raw | ConvertFrom-Json
  if ($m.schemaVersion -ne 1 -or $m.format -ne 'HUISRC1' -or @($m.parts).Count -lt 1) { throw 'Invalid manifest.' }
  $total = [long]0; $i = 0
  foreach ($p in @($m.parts)) {
    $expected = 'part-{0:D4}.bin' -f ($i + 1)
    if ($p.name -cne $expected) { throw 'Part out of order.' }
    if ([long]$p.bytes -gt $PartBytes -or [long]$p.bytes -lt 0) { throw 'Part too large.' }
    if ($i -lt @($m.parts).Count - 1 -and [long]$p.bytes -ne [long]$m.partBytes) { throw 'Short part.' }
    $file = Join-Path $Directory $p.name
    if (-not (Test-Path -LiteralPath $file)) { throw 'Missing part.' }
    if ((Get-Item -LiteralPath $file).Length -ne [long]$p.bytes) { throw 'Part size mismatch.' }
    if ((Get-Sha256 $file) -ne $p.sha256) { throw 'Part hash mismatch.' }
    $total += [long]$p.bytes; $i++
  }
  if ($total -ne [long]$m.totalBytes) { throw 'Parts do not add up.' }
  return $m
}

function Join-Parts([string]$Directory, $Manifest, [string]$Target) {
  $out = [IO.File]::Open($Target, [IO.FileMode]::CreateNew)
  try { foreach ($p in @($Manifest.parts)) { $in = [IO.File]::OpenRead((Join-Path $Directory $p.name)); try { $in.CopyTo($out, 4MB) } finally { $in.Dispose() } } }
  finally { $out.Dispose() }
}

function Split-ToParts([string]$Source, [string]$Directory, [string]$ManifestName, [string]$Prefix) {
  New-Item -ItemType Directory -Force $Directory | Out-Null
  $size = (Get-Item -LiteralPath $Source).Length
  $parts = @(); $offset = [long]0; $i = 0
  $in = [IO.File]::OpenRead($Source)
  try {
    do {
      $bytes = [Math]::Min($PartBytes, $size - $offset)
      $name = '{0}part-{1:D4}.bin' -f $Prefix, ($i + 1)
      $file = Join-Path $Directory $name
      $out = [IO.File]::Open($file, [IO.FileMode]::CreateNew)
      try {
        $buffer = New-Object byte[] (4MB); $left = $bytes
        while ($left -gt 0) { $n = $in.Read($buffer, 0, [int][Math]::Min($buffer.Length, $left)); if ($n -le 0) { throw 'Short read.' }; $out.Write($buffer, 0, $n); $left -= $n }
      } finally { $out.Dispose() }
      $parts += [ordered]@{ name = ('part-{0:D4}.bin' -f ($i + 1)); bytes = $bytes; sha256 = (Get-Sha256 $file) }
      $offset += $bytes; $i++
    } while ($offset -lt $size)
  } finally { $in.Dispose() }
  [ordered]@{ schemaVersion = 1; format = 'HUISRC1'; totalBytes = $size; partBytes = $PartBytes; parts = $parts } | ConvertTo-Json -Depth 4 | Set-Content -LiteralPath (Join-Path $Directory $ManifestName) -Encoding utf8
  return $i
}

function New-Key([string]$Password, [byte[]]$Salt, [int]$Iterations) {
  [Security.Cryptography.Rfc2898DeriveBytes]::Pbkdf2([Text.Encoding]::UTF8.GetBytes($Password), $Salt, $Iterations, [Security.Cryptography.HashAlgorithmName]::SHA256, 32)
}
function Get-Nonce([byte[]]$Prefix, [long]$Index) { $n = New-Object byte[] 12; [Array]::Copy($Prefix, 0, $n, 0, 4); $b = [BitConverter]::GetBytes([UInt64]$Index); [Array]::Reverse($b); [Array]::Copy($b, 0, $n, 4, 8); $n }
function Get-Aad([byte[]]$Header, [long]$Index, [bool]$Final) { $b = [BitConverter]::GetBytes([UInt64]$Index); [Array]::Reverse($b); [byte[]]($Header + $b + [byte]([int]$Final)) }
function Read-Exact($Stream, [int]$Count) { $buffer = New-Object byte[] $Count; $read = 0; while ($read -lt $Count) { $n = $Stream.Read($buffer, $read, $Count - $read); if ($n -le 0) { break }; $read += $n }; if ($read -eq 0) { return ,([byte[]]@()) }; if ($read -lt $Count) { return ,([byte[]]$buffer[0..($read - 1)]) }; ,$buffer }
function U32([byte[]]$Bytes, [int]$Offset) { $b = $Bytes[$Offset..($Offset + 3)]; [Array]::Reverse($b); [BitConverter]::ToUInt32([byte[]]$b, 0) }
function U32Bytes([uint32]$Value) { $b = [BitConverter]::GetBytes($Value); [Array]::Reverse($b); $b }

function Unprotect-Huisrc([string]$Source, [string]$Target, [string]$Password) {
  $in = [IO.File]::OpenRead($Source); $out = [IO.File]::Open($Target, [IO.FileMode]::CreateNew)
  try {
    $header = Read-Exact $in 36
    if ($header.Length -lt 36 -or -not [Linq.Enumerable]::SequenceEqual([byte[]]$header[0..7], [byte[]]$Magic)) { throw 'Not HUISRC1.' }
    $iterations = U32 $header 24; $chunk = U32 $header 28; $prefix = [byte[]]$header[32..35]
    if ($iterations -lt 100000 -or $iterations -gt 10000000 -or $chunk -lt 4096 -or $chunk -gt 64MB) { throw 'Unsupported header.' }
    $aes = [Security.Cryptography.AesGcm]::new((New-Key $Password ([byte[]]$header[8..23]) $iterations), 16)
    $index = [long]0; $final = $false
    while ($true) {
      $lengthBytes = Read-Exact $in 4
      if ($lengthBytes.Length -eq 0) { break }
      if ($final) { throw 'Data after final chunk.' }
      if ($lengthBytes.Length -lt 4) { throw 'Truncated.' }
      $length = U32 $lengthBytes 0
      if ($length -gt $chunk) { throw 'Chunk too large.' }
      $body = if ($length -gt 0) { Read-Exact $in $length } else { New-Object byte[] 0 }
      $tag = Read-Exact $in 16
      if ($body.Length -ne $length -or $tag.Length -ne 16) { throw 'Truncated.' }
      $plain = New-Object byte[] $length; $opened = $false
      foreach ($flag in @(($length -lt $chunk), ($length -ge $chunk))) {
        try { $aes.Decrypt((Get-Nonce $prefix $index), [byte[]]$body, [byte[]]$tag, $plain, (Get-Aad ([byte[]]$header) $index $flag)); $opened = $true; $final = $flag; break } catch { }
      }
      if (-not $opened) { throw 'Authentication failed.' }
      $out.Write($plain, 0, $length); $index++
    }
    if (-not $final) { throw 'Final chunk missing.' }
  } finally { $in.Dispose(); $out.Dispose() }
}

function Protect-Huisrc([string]$Source, [string]$Target, [string]$Password) {
  $salt = New-Object byte[] 16; $prefix = New-Object byte[] 4
  $rng = [Security.Cryptography.RandomNumberGenerator]::Create(); $rng.GetBytes($salt); $rng.GetBytes($prefix)
  $iterations = 600000; $chunk = 1MB
  [byte[]]$header = $Magic + $salt + (U32Bytes $iterations) + (U32Bytes $chunk) + $prefix
  $aes = [Security.Cryptography.AesGcm]::new((New-Key $Password $salt $iterations), 16)
  $in = [IO.File]::OpenRead($Source); $out = [IO.File]::Open($Target, [IO.FileMode]::CreateNew)
  try {
    $out.Write($header, 0, $header.Length)
    $size = $in.Length; $index = [long]0; $done = [long]0
    do {
      $length = [int][Math]::Min($chunk, $size - $done)
      $plain = if ($length -gt 0) { Read-Exact $in $length } else { New-Object byte[] 0 }
      $done += $length
      # Keep the encoder's rule: the last chunk is never empty unless the whole input is empty.
      $final = $done -ge $size
      $cipher = New-Object byte[] $length; $tag = New-Object byte[] 16
      $aes.Encrypt((Get-Nonce $prefix $index), [byte[]]$plain, $cipher, $tag, (Get-Aad $header $index $final))
      $lengthBytes = U32Bytes ([uint32]$length)
      $out.Write($lengthBytes, 0, 4); $out.Write($cipher, 0, $length); $out.Write($tag, 0, 16)
      $index++
    } while (-not $final)
  } finally { $in.Dispose(); $out.Dispose() }
}

function Invoke-DiskPart([string[]]$Lines) {
  $script = Join-Path $env:RUNNER_TEMP ('dp-' + [Guid]::NewGuid().ToString('N') + '.txt')
  Set-Content -LiteralPath $script -Value $Lines -Encoding ascii
  try { $null = & diskpart.exe /s $script 2>&1; if ($LASTEXITCODE -ne 0) { throw 'diskpart failed.' } } finally { Remove-Item -LiteralPath $script -Force }
}

$started = Get-Date
try {
  $work = Join-Path $env:RUNNER_TEMP 'pack'
  New-Item -ItemType Directory -Force $work | Out-Null

  Step 'measure'
  $drive = [IO.DriveInfo]::new([IO.Path]::GetPathRoot($work))
  $need = [long]$env:NEED_BYTES
  Say 'Work drive free {0} bytes, job needs {1} bytes.' @($drive.AvailableFreeSpace, $need)
  if ($drive.AvailableFreeSpace -lt $need) { Say 'Stopping early: the runner has {0} bytes free and the job needs {1} bytes.' @($drive.AvailableFreeSpace, $need); exit 3 }

  Step 'download'
  $in = Join-Path $work 'in'
  & gh release download $env:INPUT_TAG --repo $env:GITHUB_REPOSITORY --dir $in 2>&1 | Out-Null
  if ($LASTEXITCODE -ne 0) { throw 'Download failed.' }
  $manifest = Read-Manifest $in 'manifest.json'
  Say 'Checked {0} input parts, {1} bytes.' @(@($manifest.parts).Count, [long]$manifest.totalBytes)

  Step 'decrypt'
  $joined = Join-Path $work 'input.huisrc'; Join-Parts $in $manifest $joined
  Remove-Item -LiteralPath $in -Recurse -Force
  $zip = Join-Path $work 'input.zip'; Unprotect-Huisrc $joined $zip $env:PACK_PASSWORD
  Remove-Item -LiteralPath $joined -Force

  Step 'unpack'
  $files = Join-Path $work 'files'
  Add-Type -AssemblyName System.IO.Compression.FileSystem
  [IO.Compression.ZipFile]::ExtractToDirectory($zip, $files)
  Remove-Item -LiteralPath $zip -Force
  $pack = Get-Content -LiteralPath (Join-Path $files 'pack.json') -Raw | ConvertFrom-Json
  Remove-Item -LiteralPath (Join-Path $files 'pack.json') -Force
  $payload = Join-Path $files 'files'
  $count = @(Get-ChildItem -LiteralPath $payload -Recurse -File -Force).Count
  Say 'Unpacked {0} files.' @($count)
  if ($pack.fileSystem -notin @('NTFS', 'exFAT', 'ReFS')) { throw 'Unsupported file system.' }
  $vhdxBytes = [long]$pack.vhdxBytes
  if ($vhdxBytes -lt 16MB -or $vhdxBytes -gt 64TB) { throw 'Unsupported size.' }

  Step 'pack'
  $vhdx = Join-Path $work 'pack.vhdx'
  $mb = [long][Math]::Ceiling($vhdxBytes / 1MB)
  $label = ([string]$pack.label -replace '[^A-Za-z0-9 _-]', '').Trim(); if (-not $label) { $label = 'Pack' }; if ($label.Length -gt 32) { $label = $label.Substring(0, 32) }
  Invoke-DiskPart @("create vdisk file=""$vhdx"" maximum=$mb type=expandable", "select vdisk file=""$vhdx""", 'attach vdisk', 'convert gpt', 'create partition primary', "format fs=$($pack.fileSystem.ToLowerInvariant()) label=""$label"" quick", 'assign')
  $volume = Get-DiskImage -ImagePath $vhdx | Get-Disk | Get-Partition | Get-Volume | Where-Object DriveLetter | Select-Object -First 1
  if (-not $volume) { throw 'The new volume has no letter.' }
  $root = "$($volume.DriveLetter):\"
  & robocopy.exe $payload $root /E /COPY:DAT /DCOPY:DAT /R:1 /W:1 /NFL /NDL /NJH /NJS /NP /NS /NC | Out-Null
  if ($LASTEXITCODE -ge 8) { throw 'Copy failed.' }

  Step 'check'
  $checks = @(); $mismatch = 0
  foreach ($file in Get-ChildItem -LiteralPath $payload -Recurse -File -Force) {
    $relative = $file.FullName.Substring($payload.Length).TrimStart('\')
    $copied = Join-Path $root $relative
    $hash = if (Test-Path -LiteralPath $copied) { Get-Sha256 $copied } else { '' }
    if ($hash -ne (Get-Sha256 $file.FullName)) { $mismatch++ }
    $checks += [ordered]@{ name = ($relative -replace '\\', '/'); sha256 = $hash }
  }
  Say 'Read back {0} files from the VHDX, {1} did not match.' @($checks.Count, $mismatch)
  Invoke-DiskPart @("select vdisk file=""$vhdx""", 'detach vdisk')
  if ($mismatch -gt 0) { throw 'Files did not match after copying.' }
  Remove-Item -LiteralPath $files -Recurse -Force
  $checksFile = Join-Path $work 'checks.json'
  ConvertTo-Json -InputObject @($checks) -Depth 3 | Set-Content -LiteralPath $checksFile -Encoding utf8

  Step 'encrypt'
  $out = Join-Path $work 'out'
  Protect-Huisrc $vhdx (Join-Path $work 'pack.huisrc') $env:PACK_PASSWORD
  Remove-Item -LiteralPath $vhdx -Force
  Protect-Huisrc $checksFile (Join-Path $work 'checks.huisrc') $env:PACK_PASSWORD
  $vhdxParts = Split-ToParts (Join-Path $work 'pack.huisrc') (Join-Path $out 'vhdx') 'manifest.json' ''
  $null = Split-ToParts (Join-Path $work 'checks.huisrc') (Join-Path $out 'checks') 'manifest.json' ''
  Say 'Encrypted the VHDX into {0} parts.' @($vhdxParts)

  Step 'upload'
  $assets = @()
  foreach ($kind in 'vhdx', 'checks') {
    $dir = Join-Path $out $kind
    foreach ($f in Get-ChildItem -LiteralPath $dir -File) { $named = Join-Path $out ("$kind-" + $f.Name); Move-Item -LiteralPath $f.FullName -Destination $named; $assets += $named }
  }
  & gh release create $env:OUTPUT_TAG --repo $env:GITHUB_REPOSITORY --title 'output' --notes 'Encrypted output.' @assets 2>&1 | Out-Null
  if ($LASTEXITCODE -ne 0) { throw 'Upload failed.' }
  $published = (& gh release view $env:OUTPUT_TAG --repo $env:GITHUB_REPOSITORY --json assets | ConvertFrom-Json).assets
  foreach ($a in $assets) { $match = @($published | Where-Object { $_.name -eq (Split-Path $a -Leaf) -and $_.size -eq (Get-Item -LiteralPath $a).Length }); if ($match.Count -ne 1) { throw 'Upload read-back failed.' } }
  Say 'Uploaded {0} files. Took {1} seconds.' @($assets.Count, [long]((Get-Date) - $started).TotalSeconds)
}
catch {
  Say "Failed at stage $Stage ({0} seconds)." @([long]((Get-Date) - $started).TotalSeconds)
  Write-Host ('Error type: ' + ($_.Exception.GetType().Name -replace '[^A-Za-z]', ''))
  exit 1
}
