'use strict';
// Small registry reader and writer on top of reg.exe. It avoids starting
// PowerShell, which can stall when a parent process keeps its stdin open,
// and it reads REG_EXPAND_SZ values raw, without expanding %VARIABLES%.

const { execFile } = require('child_process');

function reg(args, timeout = 30000) {
  return new Promise((resolve) => {
    execFile('reg.exe', args, { windowsHide: true, timeout, maxBuffer: 16 << 20 }, (err, stdout) => {
      resolve({ ok: !err, out: stdout || '' });
    });
  });
}

// Returns { type, value } or null when the value or key is missing.
async function readValue(key, name) {
  const args = name === null || name === '' ? ['query', key, '/ve'] : ['query', key, '/v', name];
  const r = await reg(args);
  if (!r.ok) return null;
  for (const line of r.out.split(/\r?\n/)) {
    const m = /^\s{4}(.+?)\s{4}(REG_[A-Z_]+)\s{4}?(.*)$/.exec(line);
    if (m) {
      let value = m[3];
      if (m[2] === 'REG_DWORD') value = String(parseInt(value, 16));
      return { type: m[2], value };
    }
  }
  return null;
}

async function keyExists(key) { return (await reg(['query', key])).ok; }

async function writeValue(key, name, type, value) {
  const r = await reg(['add', key, '/v', name, '/t', type, '/d', value, '/f']);
  if (!r.ok) throw new Error(`Could not write ${key}\\${name}`);
}

async function deleteValue(key, name) { return (await reg(['delete', key, '/v', name, '/f'])).ok; }
async function deleteKey(key) { return (await reg(['delete', key, '/f'])).ok; }

// The raw user PATH, exactly as stored.
async function readUserPath() {
  const v = await readValue('HKCU\\Environment', 'Path');
  return v ? `${v.type}|${v.value}` : '<none>';
}

// The PATH an install of this scope changes: the user's own for a per-user
// install, the system PATH for an all-users install.
async function readScopePath(scope) {
  if (scope !== 'machine') return readUserPath();
  const v = await readValue('HKLM\\SYSTEM\\CurrentControlSet\\Control\\Session Manager\\Environment', 'Path');
  return v ? `${v.type}|${v.value}` : '<none>';
}

async function restoreUserPath(saved) {
  if (saved === '<none>') return;
  const i = saved.indexOf('|');
  await writeValue('HKCU\\Environment', 'Path', saved.slice(0, i), saved.slice(i + 1));
}

function pathEntries(saved) {
  return saved === '<none>' ? [] : saved.slice(saved.indexOf('|') + 1).split(';');
}

// Windows Installer stores GUIDs "packed": each group reversed.
function packGuid(g) {
  const h = g.replace(/[{}-]/g, '').toUpperCase();
  const rev = (s) => s.split('').reverse().join('');
  const pairs = (s) => s.match(/../g).map(rev).join('');
  return rev(h.slice(0, 8)) + rev(h.slice(8, 12)) + rev(h.slice(12, 16)) + pairs(h.slice(16, 20)) + pairs(h.slice(20));
}

function unpackGuid(p) {
  const rev = (s) => s.split('').reverse().join('');
  const pairs = (s) => s.match(/../g).map(rev).join('');
  return `{${rev(p.slice(0, 8))}-${rev(p.slice(8, 12))}-${rev(p.slice(12, 16))}-${pairs(p.slice(16, 20))}-${pairs(p.slice(20, 32))}}`;
}

// Where Windows Installer records the products under an upgrade code:
// per user under HKCU, for all users under HKLM.
const upgradeKey = (upgradeCode, scope) => (scope === 'machine'
  ? `HKLM\\SOFTWARE\\Classes\\Installer\\UpgradeCodes\\${packGuid(upgradeCode)}`
  : `HKCU\\Software\\Microsoft\\Installer\\UpgradeCodes\\${packGuid(upgradeCode)}`);

// Product codes of MSI installs of this scope that share this upgrade code.
async function relatedProducts(upgradeCode, scope = 'user') {
  const r = await reg(['query', upgradeKey(upgradeCode, scope)]);
  if (!r.ok) return [];
  return [...r.out.matchAll(/^\s{4}([0-9A-F]{32})\s/gm)].map((m) => unpackGuid(m[1]));
}

const UNINSTALL ='HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall';
// All-users entries: 64-bit setups write the first, 32-bit ones the second.
const UNINSTALL_MACHINE = ['HKLM\\SOFTWARE\\Microsoft\\Windows\\CurrentVersion\\Uninstall', 'HKLM\\SOFTWARE\\WOW6432Node\\Microsoft\\Windows\\CurrentVersion\\Uninstall'];

// Is the app listed in Apps? Inno adds "_is1" to the key, NSIS (here) uses
// the bare id, and an MSI registers its upgrade code.
async function isListed(target, appId, scope = 'user') {
  if (target === 'wix') return keyExists(upgradeKey(appId, scope));
  const name = target === 'inno' ? `{${appId}}_is1` : `{${appId}}`;
  if (scope !== 'machine') return keyExists(`${UNINSTALL}\\${name}`);
  for (const k of UNINSTALL_MACHINE) if (await keyExists(`${k}\\${name}`)) return true;
  return false;
}

// The Apps entry key of an Inno Setup or NSIS install, or null.
async function uninstallKey(target, appId, scope = 'user') {
  const name = target === 'inno' ? `{${appId}}_is1` : `{${appId}}`;
  for (const k of scope === 'machine' ? UNINSTALL_MACHINE : [UNINSTALL]) if (await keyExists(`${k}\\${name}`)) return `${k}\\${name}`;
  return null;
}

// True when this process runs with administrator rights: only then can it
// open the LocalService profile hive.
async function isElevated() { return (await reg(['query', 'HKU\\S-1-5-19'])).ok; }

module.exports = { readValue, keyExists, writeValue, deleteValue, deleteKey, readUserPath, readScopePath, restoreUserPath, pathEntries, packGuid, unpackGuid, relatedProducts, isListed, uninstallKey, isElevated };
