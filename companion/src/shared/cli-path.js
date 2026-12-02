'use strict';
// Puts the mvl command on the signed-in user's PATH when the app is installed, and takes it off again
// when the app is uninstalled. No administrator rights: only HKCU is touched.
//   %LOCALAPPDATA%\MaterialVmLabs\bin\mvl.cmd  -> the mvl.bat of the installed version's unpacked source
// The bin folder stays the same across versions, so an update only rewrites mvl.cmd.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { spawnSync } = require('node:child_process');

const MARK = 'rem Written by the Material VM Labs installer.';

function stateDir() { return path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'MaterialVmLabs'); }
function binDir() { return path.join(stateDir(), 'bin'); }

// The launcher finds the source relative to itself, so no user name or drive is written into it.
function launcherText(sourceDirName) {
  if (!/^[0-9a-f]{7,64}$/i.test(sourceDirName)) throw new Error(`unexpected source folder name: ${sourceDirName}`);
  return ['@echo off', MARK, `call "%~dp0..\\source\\${sourceDirName}\\mvl.bat" %*`, 'exit /b %ERRORLEVEL%', ''].join('\r\n');
}

// Edits HKCU\Environment\Path. It is read unexpanded and written back with its own registry type, an
// entry is never added twice, nothing is written when nothing changes or the read fails, and setx is
// never used (it cuts PATH off at 1024 characters). MVL_PATH_KEY points the tests at a scratch key.
const PATH_SCRIPT = `
$ErrorActionPreference = 'Stop'
$dir = $env:MVL_BIN_DIR; $mode = $env:MVL_PATH_MODE
$sub = if ($env:MVL_PATH_KEY) { $env:MVL_PATH_KEY } else { 'Environment' }
$key = [Microsoft.Win32.Registry]::CurrentUser.OpenSubKey($sub, $true)
if (-not $key) { throw "HKCU\\$sub could not be opened." }
try {
  $has = @($key.GetValueNames()) -contains 'Path'
  $kind = if ($has) { $key.GetValueKind('Path') } else { [Microsoft.Win32.RegistryValueKind]::ExpandString }
  if ($kind -notin 'String', 'ExpandString') { throw "The user PATH has an unexpected registry type ($kind); it was left alone." }
  $old = if ($has) { [string]$key.GetValue('Path', '', [Microsoft.Win32.RegistryValueOptions]::DoNotExpandEnvironmentNames) } else { '' }
  $same = {
    param($entry)
    if ($kind -eq 'ExpandString') { $entry = [Environment]::ExpandEnvironmentVariables($entry) }
    $entry.Trim().Trim('"').TrimEnd('\\') -ieq $dir.TrimEnd('\\')
  }
  $parts = @($old -split ';')
  if ($mode -eq 'add') {
    if (@($parts | Where-Object { $_ -and (& $same $_) }).Count) { 'unchanged'; exit 0 }
    $new = if ($old -eq '') { $dir } else { $old + ';' + $dir }
  } else {
    $keep = @($parts | Where-Object { -not ($_ -and (& $same $_)) })
    if ($keep.Count -eq $parts.Count) { 'unchanged'; exit 0 }
    $new = $keep -join ';'
  }
  $key.SetValue('Path', $new, $kind)
} finally { $key.Close() }
if (-not $env:MVL_PATH_KEY) {
  # Tell running programs (Explorer, so new terminals see it) that the environment changed.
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
  const r = spawnSync(ps, ['-NoProfile', '-NonInteractive', '-EncodedCommand', Buffer.from(PATH_SCRIPT, 'utf16le').toString('base64')], { env, windowsHide: true, encoding: 'utf8', timeout: 20000 });
  if (r.status !== 0) throw new Error(`the user PATH was not changed: ${(r.stderr || (r.error && r.error.message) || '').trim().slice(0, 400)}`);
  return /changed/.test(r.stdout) && !/unchanged/.test(r.stdout);
}

function readLauncher(file) {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    return null;
  }
}

function ownsLauncher(content) {
  return content !== null && content.split(/\r?\n/)[1] === MARK;
}

function checkCommandCollision(bin) {
  const where = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'where.exe');
  const result = spawnSync(where, ['$PATH:mvl'], {
    encoding: 'utf8', cwd: os.tmpdir(), windowsHide: true, timeout: 3000,
    env: process.env,
  });
  if (result.error) throw result.error;
  if (result.status === 1) return;
  if (result.status !== 0) throw new Error('Could not check for an existing mvl command.');
  const first = result.stdout.trim().split(/\r?\n/, 1)[0];
  if (path.resolve(first).toLowerCase() !== path.join(bin, 'mvl.cmd').toLowerCase()) {
    throw new Error(`The existing mvl command at ${first} retains priority.`);
  }
}

function install(sourceDir) {
  const bin = binDir();
  const cmd = path.join(bin, 'mvl.cmd');
  const existing = readLauncher(cmd);
  if (existing !== null && !ownsLauncher(existing)) {
    throw new Error('The existing mvl.cmd in the command folder belongs to another installation.');
  }
  checkCommandCollision(bin);
  if (typeof sourceDir === 'function') sourceDir = sourceDir();
  if (!fs.existsSync(path.join(sourceDir, 'mvl.bat'))) throw new Error(`mvl.bat is missing from ${sourceDir}`);
  const contents = launcherText(path.basename(sourceDir));
  if (existing !== contents) {
    fs.mkdirSync(bin, { recursive: true });
    if (existing === null) {
      fs.writeFileSync(cmd, contents, { flag: 'wx' });
    } else {
      const temporary = path.join(bin, `mvl-${randomUUID()}.tmp`);
      try {
        fs.writeFileSync(temporary, contents, { flag: 'wx' });
        fs.renameSync(temporary, cmd);
      } finally {
        fs.rmSync(temporary, { force: true });
      }
    }
  }
  return { bin, pathChanged: editUserPath('add', bin) };
}

function uninstall() {
  const bin = binDir();
  const pathChanged = editUserPath('remove', bin);
  const cmd = path.join(bin, 'mvl.cmd');
  // Only our own launcher is removed; anything else a person put in the folder stays.
  if (ownsLauncher(readLauncher(cmd))) fs.rmSync(cmd);
  try { fs.rmdirSync(bin); } catch { /* not empty, or already gone */ }
  return { bin, pathChanged };
}

module.exports = { binDir, launcherText, editUserPath, install, uninstall };
