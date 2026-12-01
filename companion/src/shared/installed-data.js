'use strict';
// The installer's own uninstall deletes its whole folder. Builds before this one were installed into
// %LOCALAPPDATA%\MaterialVmLabs, which is also where lab machines, media and keys live. This module moves
// that data to a sibling folder before such an uninstall, and brings it back the next time the app starts.
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

// Everything the installer itself puts in its folder. All other entries are the person's data.
const INSTALLER_ENTRY = /^(app-\d.*|packages|update\.exe|materialvmlabs\.exe|app\.ico|setup\.log|squirrel.*\.log|\.dead|squirreltemp)$/i;

const keptDir = (dataRoot) => `${dataRoot}-kept`;

function dataEntries(root) {
  if (!fs.existsSync(root)) return [];
  return fs.readdirSync(root).filter((n) => !INSTALLER_ENTRY.test(n));
}

// Is the app installed inside the data folder? execPath is <install folder>\app-<version>\MaterialVmLabs.exe.
function sharesFolder(execPath, dataRoot) {
  return path.resolve(path.dirname(path.dirname(execPath))).toLowerCase() === path.resolve(dataRoot).toLowerCase();
}

// Same-volume renames, so moving a 100 GB machine is instant. Nothing is ever overwritten. If one entry
// cannot move (a machine is running), everything already moved is put back and an error is thrown.
function moveAll(from, to) {
  const names = dataEntries(from);
  const moved = [];
  fs.mkdirSync(to, { recursive: true });
  try {
    for (const n of names) {
      const target = path.join(to, n);
      if (fs.existsSync(target)) throw new Error(`${target} already exists`);
      fs.renameSync(path.join(from, n), target);
      moved.push(n);
    }
  } catch (e) {
    for (const n of moved.reverse()) fs.renameSync(path.join(to, n), path.join(from, n));
    try { fs.rmdirSync(to); } catch { /* it held something before */ }
    throw new Error(`the data in ${from} was not moved: ${e.message}`);
  }
  return moved;
}

function protect(dataRoot) { return dataEntries(dataRoot).length ? moveAll(dataRoot, keptDir(dataRoot)) : []; }

// Puts kept data back. An entry that already exists in the data folder is left in the kept folder; nothing is merged.
function restore(dataRoot) {
  const kept = keptDir(dataRoot);
  if (!fs.existsSync(kept)) return { restored: [], left: [] };
  fs.mkdirSync(dataRoot, { recursive: true });
  const restored = [], left = [];
  for (const n of fs.readdirSync(kept)) {
    const target = path.join(dataRoot, n);
    try {
      // The app makes empty media, vms and runs folders on its own; those may be replaced.
      if (fs.existsSync(target)) fs.rmdirSync(target);
      fs.renameSync(path.join(kept, n), target);
      restored.push(n);
    } catch { left.push(n); }
  }
  try { fs.rmdirSync(kept); } catch { /* something was left */ }
  return { restored, left };
}

// Stops the uninstall that is running this hook. Only a process that is Update.exe in that folder is ended.
function stopUninstall(installRoot, ppid = process.ppid) {
  const ps = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  const env = { ...process.env, MVL_PID: String(ppid), MVL_EXE: path.join(installRoot, 'Update.exe') };
  delete env.PSModulePath;
  const script = "$p = Get-Process -Id ([int]$env:MVL_PID) -ErrorAction SilentlyContinue; if ($p -and $p.Path -ieq $env:MVL_EXE) { Stop-Process -Id $p.Id -Force; 'stopped' } else { exit 3 }";
  const r = spawnSync(ps, ['-NoProfile', '-NonInteractive', '-Command', script], { env, windowsHide: true, encoding: 'utf8', timeout: 8000 });
  return r.status === 0 && /stopped/.test(r.stdout);
}

module.exports = { dataEntries, keptDir, sharesFolder, protect, restore, stopUninstall };
