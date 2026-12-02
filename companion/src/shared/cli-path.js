'use strict';

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const MARK = 'rem Written by the Material VM Labs installer.';
const SOURCE = /^[0-9a-f]{7,64}$/i;
const MANAGED = /^@echo off\r\nrem Written by the Material VM Labs installer\.\r\n(?:(?:call )?"%~dp0\.\.\\source\\[0-9a-f]{7,64}\\mvl\.bat" %\*)(?:\r\nexit \/b %ERRORLEVEL%)?\r\n$/i;

function stateDir() {
  return path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'MaterialVmLabs');
}

function binDir() { return path.join(stateDir(), 'bin'); }

function launcherText(sourceDirName) {
  if (!SOURCE.test(sourceDirName)) throw new Error(`unexpected source folder name: ${sourceDirName}`);
  // Chain to the target batch file without CALL, which would expand arguments a second time.
  return ['@echo off', MARK, `"%~dp0..\\source\\${sourceDirName}\\mvl.bat" %*`, ''].join('\r\n');
}

function readLauncher(file) {
  try {
    const entry = fs.lstatSync(file);
    if (!entry.isFile()) throw new Error(`The existing launcher path is not a regular file: ${file}`);
    return fs.readFileSync(file, 'utf8');
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return null;
  }
}

// Keep ownership beside the product's registry settings, never as an environment variable in HKCU\Environment.
const PATH_SCRIPT = String.raw`
$ErrorActionPreference = 'Stop'
$dir = $env:MVL_BIN_DIR
$mode = $env:MVL_PATH_MODE
$user = [Microsoft.Win32.Registry]::CurrentUser
$sub = if ($env:MVL_PATH_KEY) { $env:MVL_PATH_KEY } else { 'Environment' }
$stateSub = if ($env:MVL_PATH_KEY) { "$sub\Ownership" } else { 'Software\MaterialVmLabs\CliPath' }
$key = $user.OpenSubKey($sub, $true)
if (-not $key) { throw "HKCU\$sub could not be opened." }
$state = $null
try {
  $options = [Microsoft.Win32.RegistryValueOptions]::DoNotExpandEnvironmentNames
  $has = @($key.GetValueNames()) -contains 'Path'
  $kind = if ($has) { $key.GetValueKind('Path') } else { [Microsoft.Win32.RegistryValueKind]::ExpandString }
  if ($kind -notin 'String', 'ExpandString') { throw "The user PATH has an unexpected registry type ($kind); it was left alone." }
  $old = if ($has) { [string]$key.GetValue('Path', '', $options) } else { '' }
  $same = { param($entry) [Environment]::ExpandEnvironmentVariables($entry).Trim().Trim('"').TrimEnd('\') -ieq $dir.TrimEnd('\') }
  $parts = @($old -split ';')
  if ($mode -ne 'remove') {
    $search = $parts
    if (-not $env:MVL_PATH_KEY) {
      $search += @(([Environment]::GetEnvironmentVariable('Path', 'Machine') + ';' + $env:Path) -split ';')
    }
    $extensions = @('.COM', '.EXE', '.BAT', '.CMD', '.PS1') + @($env:PATHEXT -split ';')
    foreach ($entry in $search) {
      if (-not $entry) { continue }
      $folder = [Environment]::ExpandEnvironmentVariables($entry).Trim().Trim('"')
      foreach ($extension in $extensions) {
        if ($extension -notmatch '^\.[a-zA-Z0-9]+$') { continue }
        if ((& $same $entry) -and $extension -ieq '.CMD') { continue }
        $candidate = [IO.Path]::Combine($folder, "mvl$extension")
        if ([IO.File]::Exists($candidate)) { throw "Another command already uses the name mvl: $candidate" }
      }
    }
    if (@($parts | Where-Object { $_ -and (& $same $_) }).Count) { 'unchanged'; exit 0 }

    $new = if ($old -eq '') { $dir } else { $old + ';' + $dir }
    $state = $user.CreateSubKey($stateSub)
    $record = @{ directory = $dir; before = $old; after = $new; present = $has; kind = [string]$kind }
    $state.SetValue('Registration', ($record | ConvertTo-Json -Compress), [Microsoft.Win32.RegistryValueKind]::String)
    try { $key.SetValue('Path', $new, $kind) } catch {
      $state.DeleteValue('Registration', $false)
      throw
    }
  } else {
    $state = $user.OpenSubKey($stateSub, $true)
    $saved = if ($state) { $state.GetValue('Registration') }
    if (-not $saved) { 'unchanged'; exit 0 }
    $record = ConvertFrom-Json $saved
    if ($record.directory -cne $dir) { 'unchanged'; exit 0 }
    if ($old -ceq $record.after -and [string]$kind -eq $record.kind) {
      if ($record.present) { $key.SetValue('Path', [string]$record.before, $kind) }
      else { $key.DeleteValue('Path', $false) }
    } else {
      $matches = @(for ($i = 0; $i -lt $parts.Count; $i++) { if ($parts[$i] -ceq $dir) { $i } })
      if ($matches.Count -ne 1) {
        $state.DeleteValue('Registration', $false)
        'unchanged'; exit 0
      }
      $remaining = @(for ($i = 0; $i -lt $parts.Count; $i++) { if ($i -ne $matches[0]) { $parts[$i] } })
      $key.SetValue('Path', ($remaining -join ';'), $kind)
    }
    $state.DeleteValue('Registration', $false)
  }
} finally {
  if ($state) { $state.Close() }
  $key.Close()
}
if (-not $env:MVL_PATH_KEY) {
  Add-Type -Namespace Mvl -Name Env -MemberDefinition '[DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern IntPtr SendMessageTimeout(IntPtr h, uint m, UIntPtr w, string l, uint f, uint t, out UIntPtr r);'
  $r = [UIntPtr]::Zero
  [void][Mvl.Env]::SendMessageTimeout([IntPtr]0xffff, 0x1A, [UIntPtr]::Zero, 'Environment', 2, 1000, [ref]$r)
}
'changed'
`;

function editUserPath(mode, dir) {
  const ps = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  const env = { ...process.env, MVL_BIN_DIR: dir, MVL_PATH_MODE: mode };
  delete env.PSModulePath;
  const args = ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-EncodedCommand',
    Buffer.from(PATH_SCRIPT, 'utf16le').toString('base64')];
  const result = spawnSync(ps, args, { env, windowsHide: true, encoding: 'utf8', timeout: 20000 });
  if (result.status !== 0) {
    const detail = (result.stderr || result.error?.message || `PowerShell exit ${result.status}`).trim();
    throw new Error(detail.slice(0, 1600));
  }
  return result.stdout.trim() === 'changed';
}

function install(sourceDir) {
  if (!fs.existsSync(path.join(sourceDir, 'mvl.bat'))) throw new Error(`mvl.bat is missing from ${sourceDir}`);
  const bin = binDir();
  const cmd = path.join(bin, 'mvl.cmd');
  const previous = readLauncher(cmd);
  if (previous !== null && !MANAGED.test(previous)) throw new Error(`Another program owns ${cmd}`);
  const next = launcherText(path.basename(sourceDir));
  fs.mkdirSync(bin, { recursive: true });
  if (previous !== next) {
    if (previous === null) fs.writeFileSync(cmd, next, { flag: 'wx' });
    else replaceLauncher(cmd, next);
  }
  try {
    return { bin, pathChanged: editUserPath('add', bin) };
  } catch (error) {
    if (previous !== next && readLauncher(cmd) === next) {
      if (previous === null) fs.rmSync(cmd);
      else replaceLauncher(cmd, previous);
    }
    throw error;
  }
}

function replaceLauncher(cmd, text) {
  const temporary = fs.mkdtempSync(path.join(path.dirname(cmd), '.mvl-launcher-'));
  try {
    const staged = path.join(temporary, 'mvl.cmd');
    fs.writeFileSync(staged, text, { flag: 'wx' });
    fs.renameSync(staged, cmd);
  } finally {
    fs.rmSync(temporary, { recursive: true, force: true });
  }
}

function uninstall(launcherBin = binDir()) {
  const bin = binDir();
  const pathChanged = editUserPath('remove', bin);
  const cmd = path.join(launcherBin, 'mvl.cmd');
  if (MANAGED.test(readLauncher(cmd) || '')) fs.rmSync(cmd);
  try { fs.rmdirSync(launcherBin); } catch { /* another file still uses this folder, or it is absent */ }
  return { bin, pathChanged };
}

function isInstalledManager(execPath, packaged, env = process.env) {
  if (!packaged || !env.LOCALAPPDATA || env.PORTABLE_EXECUTABLE_FILE || env.PORTABLE_EXECUTABLE_DIR) return false;
  const versionDir = path.dirname(execPath);
  const installRoot = path.dirname(versionDir);
  const expected = ['MaterialVmLabsApp', 'MaterialVmLabs'].map((name) => path.join(env.LOCALAPPDATA, name).toLowerCase());
  return expected.includes(installRoot.toLowerCase()) && /^app-\d/i.test(path.basename(versionDir)) &&
    path.basename(execPath).toLowerCase() === 'materialvmlabs.exe' && fs.existsSync(path.join(installRoot, 'Update.exe'));
}

function manageRegistration(action, unpack, launcherBin) {
  const pending = path.join(stateDir(), 'cli-path.pending');
  if (action === 'retry' && !fs.existsSync(pending)) return;
  try {
    if (action === 'uninstall') uninstall(launcherBin);
    else {
      // A timed-out installer process leaves a durable retry marker as well.
      fs.mkdirSync(stateDir(), { recursive: true });
      fs.writeFileSync(pending, '');
      install(unpack().dir);
    }
    fs.rmSync(pending, { force: true });
  } catch (error) {
    try { fs.appendFileSync(path.join(stateDir(), 'install.log'), `${new Date().toISOString()} mvl on PATH (${action}): ${error.message}\n`); }
    catch { /* registration diagnostics may be unwritable and must not block installation */ }
  }
}

module.exports = { binDir, launcherText, install, uninstall, isInstalledManager, manageRegistration };
