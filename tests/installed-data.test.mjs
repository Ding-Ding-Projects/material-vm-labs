// Uninstalling an old build must never delete lab machines, media or keys.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync, openSync, closeSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

const require = createRequire(import.meta.url);
const D = require('../companion/src/shared/installed-data.js');

function layout() {
  const base = mkdtempSync(path.join(tmpdir(), 'mvl-data-'));
  const root = path.join(base, 'MaterialVmLabs');
  for (const d of ['app-0.1.0', 'packages', 'vms/dc', 'media', 'golden-key']) mkdirSync(path.join(root, d), { recursive: true });
  for (const f of ['Update.exe', 'MaterialVmLabs.exe', 'app.ico', 'Squirrel-Shortcut.log']) writeFileSync(path.join(root, f), 'x');
  writeFileSync(path.join(root, 'vms/dc/disk.vmdk'), 'disk'); writeFileSync(path.join(root, 'golden-key/k'), 'key'); writeFileSync(path.join(root, 'golden.json'), '{}');
  return { base, root, end: () => rmSync(base, { recursive: true, force: true }) };
}

test('every data entry leaves before the installer deletes its folder, and comes back', () => {
  const l = layout();
  try {
    assert.deepEqual(D.dataEntries(l.root).sort(), ['golden-key', 'golden.json', 'media', 'vms']);
    D.protect(l.root);
    assert.deepEqual(D.dataEntries(l.root), []);
    rmSync(l.root, { recursive: true });                       // what the uninstaller does
    mkdirSync(path.join(l.root, 'vms'), { recursive: true });  // the app's own empty folder
    const r = D.restore(l.root);
    assert.deepEqual(r.left, []);
    assert.equal(readFileSync(path.join(l.root, 'vms/dc/disk.vmdk'), 'utf8'), 'disk');
    assert.equal(readFileSync(path.join(l.root, 'golden-key/k'), 'utf8'), 'key');
    assert.ok(!existsSync(D.keptDir(l.root)));
  } finally { l.end(); }
});

test('nothing is overwritten when the kept folder already has that name', () => {
  const l = layout();
  try {
    mkdirSync(path.join(D.keptDir(l.root), 'vms'), { recursive: true }); writeFileSync(path.join(D.keptDir(l.root), 'vms/old'), 'old');
    assert.throws(() => D.protect(l.root), /not moved/);
    assert.equal(readFileSync(path.join(l.root, 'vms/dc/disk.vmdk'), 'utf8'), 'disk');
    assert.ok(existsSync(path.join(l.root, 'golden-key/k')), 'entries already moved are put back');
    assert.equal(readFileSync(path.join(D.keptDir(l.root), 'vms/old'), 'utf8'), 'old');
  } finally { l.end(); }
});

test('a newer machine folder is not replaced on restore', () => {
  const l = layout();
  try {
    D.protect(l.root); mkdirSync(path.join(l.root, 'vms')); writeFileSync(path.join(l.root, 'vms/new'), 'n');
    const r = D.restore(l.root);
    assert.deepEqual(r.left, ['vms']);
    assert.ok(existsSync(path.join(D.keptDir(l.root), 'vms/dc/disk.vmdk')));
    assert.ok(existsSync(path.join(l.root, 'vms/new')));
  } finally { l.end(); }
});

test('a running machine (an open disk) stops the move and everything goes back', { skip: process.platform !== 'win32' }, async () => {
  const l = layout();
  const disk = path.join(l.root, 'vms/dc/disk.vmdk');
  const child = spawn('powershell.exe', ['-NoProfile', '-Command', `$f=[IO.File]::Open('${disk}','Open','ReadWrite','None'); 'open'; Start-Sleep 60`], { stdio: ['ignore', 'pipe', 'ignore'] });
  try {
    await new Promise((res) => child.stdout.once('data', res));
    assert.throws(() => D.protect(l.root), /not moved/);
    assert.ok(existsSync(path.join(l.root, 'golden-key/k'))); assert.ok(existsSync(path.join(l.root, 'golden.json')));
    assert.ok(!existsSync(D.keptDir(l.root)));
  } finally { child.kill(); await new Promise((r) => child.once('exit', r)); l.end(); }
});

test('stopping an uninstall never ends a process that is not the installer', { skip: process.platform !== 'win32' }, () => {
  assert.equal(D.stopUninstall('C:\\Nowhere\\MaterialVmLabs', process.pid), false);
});

test('only an install inside the data folder is treated as sharing it', () => {
  assert.equal(D.sharesFolder('C:\\L\\MaterialVmLabs\\app-0.1.0\\MaterialVmLabs.exe', 'C:\\L\\MaterialVmLabs'), process.platform === 'win32');
  assert.equal(D.sharesFolder('C:\\L\\MaterialVmLabsApp\\app-0.1.0\\MaterialVmLabs.exe', 'C:\\L\\MaterialVmLabs'), false);
});

test('Setup installs into a folder of its own, never the data folder', () => {
  const t = readFileSync(new URL('../companion/tools/run-builder.mjs', import.meta.url), 'utf8');
  const name = /squirrelWindows:\s*\{\s*name:\s*'([^']+)'/.exec(t)[1];
  assert.notEqual(name.toLowerCase(), 'materialvmlabs');
  assert.equal(name, 'MaterialVmLabsApp');
});
