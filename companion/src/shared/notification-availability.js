'use strict';

const { execFile } = require('node:child_process');
const { join } = require('node:path');

// Ask Windows whether foreground notifications are welcome. Only the aggregate
// availability is returned. No device, application or session names are read back.
const query = `
$ErrorActionPreference = 'Stop'
Add-Type -Namespace Desktop -Name Notifications -MemberDefinition '[System.Runtime.InteropServices.DllImport("shell32.dll")] public static extern int SHQueryUserNotificationState(out int state);'
[int]$state = 0
if ([Desktop.Notifications]::SHQueryUserNotificationState([ref]$state) -ne 0) { exit 1 }
if ($state -eq 6) { exit 2 }
if ($state -ne 5) { exit 1 }
$consent = 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\CapabilityAccessManager\\ConsentStore'
foreach ($capability in 'microphone','graphicsCaptureProgrammatic','graphicsCaptureWithoutBorder') {
  $root = Join-Path $consent $capability
  if (Test-Path -LiteralPath $root) {
    foreach ($key in (Get-ChildItem -LiteralPath $root -Recurse)) {
      $start = $key.GetValue('LastUsedTimeStart', 0)
      $stop = $key.GetValue('LastUsedTimeStop', -1)
      if ($start -gt 0 -and $stop -eq 0) { exit 1 }
    }
  }
}
exit 0`;

async function available() {
  if (process.platform !== 'win32') return 'ready';
  const shell = join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  return new Promise(resolve => {
    execFile(shell, ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command', query],
      { windowsHide: true, timeout: 6000 }, err => resolve(!err ? 'ready' : err.code === 2 ? 'quiet' : 'busy'));
  });
}

module.exports = { available };

