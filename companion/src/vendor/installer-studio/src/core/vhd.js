'use strict';
// Virtual disk staging: create a VHDX, attach it with a drive letter so people can
// drop files in with File Explorer, then copy its contents back into the project.
// Attaching and detaching a virtual disk needs administrator rights on Windows, so
// those steps run diskpart through the normal elevation prompt. The person approves
// that prompt themselves; nothing here tries to avoid it.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');

function freeLetter() {
  // Pick from the end of the alphabet so we do not collide with removable drives.
  for (const l of 'ZYXWVUTSRQPONLKJIHG') {
    if (!fs.existsSync(`${l}:\\`)) return l;
  }
  throw new Error('No free drive letter');
}

// Run a diskpart script elevated and wait for it. Resolves with the exit code.
// Start-Process -Verb RunAs shows the elevation prompt; -Wait returns when diskpart ends.
function runDiskpartElevated(lines) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'is-vhd-'));
  const script = path.join(dir, 'script.txt');
  fs.writeFileSync(script, lines.join('\r\n') + '\r\n', 'ascii');
  const ps = `$p = Start-Process -FilePath diskpart.exe -ArgumentList '/s','"${script.replace(/'/g, "''")}"' -Verb RunAs -Wait -PassThru -WindowStyle Hidden; exit $p.ExitCode`;
  return new Promise((resolve) => {
    const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', ps], { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    let err = '';
    child.stderr.on('data', (d) => { err += d; });
    child.on('close', (code) => {
      fs.rmSync(dir, { recursive: true, force: true });
      // A cancelled prompt makes Start-Process throw, which shows up as a non-zero exit with an error.
      resolve({ code, cancelled: /canceled by the user|cancelled by the user/i.test(err), error: err.trim() });
    });
  });
}

function validSizeMb(mb) {
  const n = Number(mb);
  if (!Number.isInteger(n) || n < 16 || n > 1024 * 1024) throw new Error('Size must be a whole number of MB between 16 and 1048576');
  return n;
}

async function create(file, sizeMb, label = 'Payload') {
  const mb = validSizeMb(sizeMb);
  if (fs.existsSync(file)) throw new Error('That disk file already exists');
  if (!/\.vhdx?$/i.test(file)) throw new Error('Use a .vhdx or .vhd file name');
  if (/["\r\n]/.test(file) || /["\r\n=]/.test(label)) throw new Error('Unsupported character in path or label');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const letter = freeLetter();
  const r = await runDiskpartElevated([
    `create vdisk file="${file}" maximum=${mb} type=expandable`,
    `select vdisk file="${file}"`,
    'attach vdisk',
    'create partition primary',
    `format fs=ntfs quick label="${label.slice(0, 32)}"`,
    `assign letter=${letter}`,
  ]);
  if (r.code !== 0) throw new Error(r.cancelled ? 'The elevation prompt was cancelled; no disk was created' : `diskpart failed (${r.code}) ${r.error}`);
  return { file, letter, root: `${letter}:\\` };
}

async function attach(file) {
  if (!fs.existsSync(file)) throw new Error('Disk file not found');
  const letter = freeLetter();
  const r = await runDiskpartElevated([
    `select vdisk file="${file}"`,
    'attach vdisk',
    'select partition 1',
    `assign letter=${letter}`,
  ]);
  if (r.code !== 0) throw new Error(r.cancelled ? 'The elevation prompt was cancelled; the disk stays detached' : `diskpart failed (${r.code}) ${r.error}`);
  return { file, letter, root: `${letter}:\\` };
}

async function detach(file) {
  const r = await runDiskpartElevated([`select vdisk file="${file}"`, 'detach vdisk']);
  if (r.code !== 0) throw new Error(r.cancelled ? 'The elevation prompt was cancelled; the disk is still attached' : `diskpart failed (${r.code}) ${r.error}`);
  return { file };
}

// Copy everything from the attached disk into a folder inside the project, replacing
// what was there. System folders that NTFS creates on its own are skipped.
const SKIP = new Set(['System Volume Information', '$RECYCLE.BIN']);
function syncInto(root, dest) {
  if (!fs.existsSync(root)) throw new Error('The disk is not attached');
  fs.rmSync(dest, { recursive: true, force: true });
  fs.mkdirSync(dest, { recursive: true });
  let count = 0;
  let bytes = 0;
  const walk = (from, to) => {
    for (const e of fs.readdirSync(from, { withFileTypes: true })) {
      if (from === root && SKIP.has(e.name)) continue;
      const a = path.join(from, e.name);
      const b = path.join(to, e.name);
      if (e.isDirectory()) { fs.mkdirSync(b, { recursive: true }); walk(a, b); }
      else if (e.isFile()) { fs.copyFileSync(a, b); count += 1; bytes += fs.statSync(b).size; }
    }
  };
  walk(root, dest);
  return { count, bytes, dest };
}

module.exports = { create, attach, detach, syncInto, freeLetter };
