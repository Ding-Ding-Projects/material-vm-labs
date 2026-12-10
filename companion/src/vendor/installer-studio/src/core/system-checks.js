'use strict';
// Checks for the system features (environment variables and file
// associations) during the per-user install test. Before installing, it
// refuses to run if a variable or file type it would set already exists for
// this user, so a real setting is never overwritten by a test. After install
// it checks each value; after uninstall it checks each one is gone.
// Services need an all-users install and administrator rights. The
// all-users install test (run elevated) checks that each service is
// registered with the right program and start type, and is gone after
// uninstall; it refuses to run if a service of that name already exists.

const { execFile } = require('child_process');
const registry = require('./registry');

// Reads a service's configuration with sc.exe, or null if it does not exist.
function serviceConfig(name) {
  return new Promise((resolve) => {
    execFile('sc.exe', ['qc', name, '4096'], { windowsHide: true, timeout: 30000 }, (err, out) => {
      if (err || !/SERVICE_NAME/.test(out || '')) return resolve(null);
      const get = (k) => { const m = new RegExp(`^\\s*${k}\\s*:\\s*(.*)$`, 'm').exec(out); return m ? m[1].trim() : ''; };
      resolve({ binary: get('BINARY_PATH_NAME'), start: get('START_TYPE') });
    });
  });
}
const START = { auto: 'AUTO_START', demand: 'DEMAND_START', manual: 'DEMAND_START', disabled: 'DISABLED' };
const { association, win } = require('./generators/common');

const ENV = 'HKCU\\Environment';
const expand = (v, dir) => win(String(v)).replace(/\{app\}/gi, dir);
const trimSlash = (s) => String(s).replace(/\\+$/, '');
const same = (a, b) => trimSlash(a).toLowerCase() === trimSlash(b).toLowerCase();

// Names of every variable the project touches, for the before/after snapshot.
function envNames(p) {
  const seen = new Map();
  for (const e of p.env) if (!/^path$/i.test(e.name) && !seen.has(e.name.toLowerCase())) seen.set(e.name.toLowerCase(), e.name);
  return [...seen.values()];
}

async function snapshot(p) {
  const out = {};
  for (const n of envNames(p)) {
    const v = await registry.readValue(ENV, n);
    out[n] = v ? `${v.type}|${v.value}` : '<none>';
  }
  return out;
}

// Puts every variable back exactly as the snapshot recorded it.
async function restore(snap) {
  const changed = [];
  for (const [n, was] of Object.entries(snap)) {
    const v = await registry.readValue(ENV, n);
    const now = v ? `${v.type}|${v.value}` : '<none>';
    if (now === was) continue;
    changed.push(n);
    if (was === '<none>') await registry.deleteValue(ENV, n);
    else await registry.writeValue(ENV, n, was.slice(0, was.indexOf('|')), was.slice(was.indexOf('|') + 1));
  }
  return changed;
}

async function preflight(p) {
  if (p.scope === 'machine') {
    for (const s of p.services) if (await serviceConfig(s.name)) throw new Error(`A service named ${s.name} already exists; the install test will not overwrite it`);
    return;
  }
  if (p.scope !== 'user') return;
  for (const e of p.env.filter((x) => x.mode === 'set')) {
    if (await registry.readValue(ENV, e.name)) throw new Error(`The variable ${e.name} already exists for this user; the install test will not overwrite it`);
  }
  for (const a of p.associations) {
    const r = association(p, a);
    if (await registry.keyExists(`HKCU\\${r.extKey}`)) throw new Error(`The file type ${a.ext} is already registered for this user; the install test will not overwrite it`);
    if (await registry.keyExists(`HKCU\\${r.progKey}`)) throw new Error(`${r.progId} is already registered for this user; the install test will not overwrite it`);
  }
}

async function afterInstall(p, dir) {
  const notes = [];
  if (p.scope === 'machine') {
    for (const s of p.services) {
      const c = await serviceConfig(s.name);
      if (!c) throw new Error(`Service ${s.name} was not registered`);
      const exe = `${trimSlash(dir)}\\${win(s.exe)}`.toLowerCase();
      if (!c.binary.toLowerCase().includes(exe)) throw new Error(`Service ${s.name} runs ${c.binary}, expected ${exe}`);
      const want = START[s.start] || 'AUTO_START';
      if (!c.start.includes(want)) throw new Error(`Service ${s.name} starts as ${c.start}, expected ${want}`);
    }
    if (p.services.length) notes.push(`${p.services.length} service${p.services.length === 1 ? '' : 's'} registered`);
    if (p.env.length || p.associations.length) notes.push('system environment variables and file types not checked for all-users installs');
    return notes;
  }
  if (p.scope !== 'user') return notes;
  for (const e of p.env) {
    const v = await registry.readValue(ENV, e.name);
    const want = expand(e.value, dir);
    if (e.mode === 'set') {
      if (!v || !same(v.value, want)) throw new Error(`Variable ${e.name} is "${v && v.value}", expected "${want}"`);
    } else {
      const parts = v ? v.value.split(';') : [];
      const at = parts.findIndex((x) => same(x, want));
      if (at < 0) throw new Error(`Variable ${e.name} does not contain ${want}`);
      if (e.mode === 'prepend' && at !== 0) throw new Error(`Variable ${e.name}: ${want} was not put first`);
    }
  }
  if (p.env.length) notes.push(`${p.env.length} environment variable${p.env.length === 1 ? '' : 's'}`);
  for (const a of p.associations) {
    const r = association(p, a);
    const ext = await registry.readValue(`HKCU\\${r.extKey}`, '');
    if (!ext || ext.value !== r.progId) throw new Error(`File type ${a.ext} points at "${ext && ext.value}", expected ${r.progId}`);
    const cmd = await registry.readValue(`HKCU\\${r.commandKey}`, '');
    const want = `"${trimSlash(dir)}\\${win(p.mainExe)}" "%1"`;
    if (!cmd || cmd.value.replace(/\\\\/g, '\\').toLowerCase() !== want.toLowerCase()) throw new Error(`Open command for ${a.ext} is ${cmd && cmd.value}, expected ${want}`);
  }
  if (p.associations.length) notes.push(`file type${p.associations.length === 1 ? '' : 's'} ${p.associations.map((a) => a.ext).join(' ')}`);
  if (p.services.length) notes.push('services not tested (they need an all-users install)');
  return notes;
}

async function afterUninstall(p, dir) {
  if (p.scope === 'machine') {
    for (const s of p.services) if (await serviceConfig(s.name)) throw new Error(`Service ${s.name} left behind after uninstall`);
    return;
  }
  if (p.scope !== 'user') return;
  for (const e of p.env) {
    const v = await registry.readValue(ENV, e.name);
    if (e.mode === 'set' && v) throw new Error(`Variable ${e.name} left behind after uninstall`);
    if (e.mode !== 'set' && v && v.value.split(';').some((x) => same(x, expand(e.value, dir)))) throw new Error(`Variable ${e.name} still contains ${expand(e.value, dir)}`);
  }
  for (const a of p.associations) {
    const r = association(p, a);
    if (await registry.keyExists(`HKCU\\${r.progKey}`)) throw new Error(`${r.progId} left behind after uninstall`);
    // The preflight proved the key did not exist, so nothing may be left.
    if (await registry.keyExists(`HKCU\\${r.extKey}`)) throw new Error(`File type key ${a.ext} left behind after uninstall`);
  }
}

// After a failed test: removes association keys the test install created.
async function cleanup(p, dir) {
  if (p.scope === 'machine') {
    // Only a service that runs a program from the test folder is removed:
    // the preflight proved no service of that name existed before.
    for (const s of p.services) {
      const c = await serviceConfig(s.name);
      if (c && dir && c.binary.toLowerCase().includes(trimSlash(dir).toLowerCase())) await new Promise((r) => execFile('sc.exe', ['delete', s.name], { windowsHide: true, timeout: 30000 }, () => r()));
    }
    return;
  }
  if (p.scope !== 'user') return;
  for (const a of p.associations) {
    const r = association(p, a);
    // Only called after preflight proved neither key existed before the test.
    await registry.deleteKey(`HKCU\\${r.progKey}`);
    await registry.deleteKey(`HKCU\\${r.extKey}`);
  }
}

module.exports = { snapshot, restore, preflight, afterInstall, afterUninstall, cleanup, serviceConfig };
