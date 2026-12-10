// Installer Studio inside Material VM Labs (feature installer-builder): the vendored studio matches
// its pin record, the host module registers the studio's channels under a prefix in every app,
// opens one sandboxed window, and the Tools entry is wired in.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

const require = createRequire(import.meta.url);
const root = path.resolve(import.meta.dirname, '..');
const vendor = path.join(root, 'companion', 'src', 'vendor', 'installer-studio');

test('vendored files match the pin record exactly', () => {
  const pin = JSON.parse(fs.readFileSync(path.join(vendor, 'PIN.json'), 'utf8'));
  assert.equal(pin.source, 'Ding-Ding-Projects/installer-studio');
  assert.match(pin.commit, /^[0-9a-f]{40}$/);
  for (const f of pin.files) {
    const body = fs.readFileSync(path.join(vendor, f.file));
    assert.equal(createHash('sha256').update(body).digest('hex'), f.sha256, f.file);
  }
  for (const need of ['src/host.js', 'src/preload.js', 'src/renderer/index.html', 'src/core/build.js', 'LICENSE']) assert.ok(pin.files.some((f) => f.file === need), need);
});

function fakeElectron() {
  const made = [];
  class BrowserWindow {
    constructor(o) { this.o = o; this.dead = false; this.ev = {}; this.webContents = { setWindowOpenHandler() {}, on() {} }; made.push(this); }
    isDestroyed() { return this.dead; } isMinimized() { return false; } restore() {} focus() { this.focused = true; }
    once(e, f) { this.ev[e] = f; } on(e, f) { this.ev[e] = f; } loadFile(f) { this.file = f; } removeMenu() {} show() {}
  }
  return { made, electron: { BrowserWindow, dialog: {}, shell: { openExternal() {} } } };
}
function fakeIpc() { const h = new Map(); return { h, handle(c, f) { assert.ok(!h.has(c), 'twice ' + c); h.set(c, f); }, removeHandler(c) { h.delete(c); } }; }

test('registers prefixed studio channels plus open and status, and opens one sandboxed window', async () => {
  const mod = require('../companion/src/shared/installer-studio-ipc.js');
  const ipc = fakeIpc();
  const { made, electron } = fakeElectron();
  mod.register(ipc, { getPath: () => '/tmp' }, { electron, platform: 'linux', tools: { catalog: () => [{ id: 'inno', group: 'build', name: 'Inno Setup', purpose: 'p', ready: false, version: '7.1.1', path: '/x' }] } });
  assert.ok(ipc.h.has('installer-studio:project:new'));
  assert.ok(ipc.h.has('installer-studio:build:run'));
  assert.ok(![...ipc.h.keys()].some((c) => c === 'project:new' || c === 'build:run'), 'no unprefixed studio channel');
  const st = await ipc.h.get('installer-studio-host:status')();
  assert.equal(st.canBuild, false);
  assert.match(st.reason, /Windows host/);
  assert.equal(st.toolchains[0].name, 'Inno Setup');
  assert.equal(st.toolchains[0].path, undefined, 'no local path reaches the page');
  const a = await ipc.h.get('installer-studio-host:open')();
  const b = await ipc.h.get('installer-studio-host:open')();
  assert.deepEqual([a.opened, b.focused], [true, true]);
  assert.equal(made.length, 1);
  const wp = made[0].o.webPreferences;
  assert.equal(wp.sandbox, true); assert.equal(wp.contextIsolation, true); assert.equal(wp.nodeIntegration, false);
  assert.deepEqual(wp.additionalArguments, ['--studio-prefix=installer-studio:']);
  assert.match(made[0].file, /vendor[\\/]installer-studio[\\/]src[\\/]renderer[\\/]index\.html$/);
  // Another page of the app cannot call the studio's channels.
  const r = await ipc.h.get('installer-studio:project:new')({ sender: { id: 99 } });
  assert.equal(r.ok, false);
  const own = await ipc.h.get('installer-studio:project:new')({ sender: made[0].webContents });
  assert.equal(own.ok, true);
});

test('every app registers it, exposes the bridge, and the Tools page loads the entry', () => {
  for (const a of ['manager', 'docs', 'build']) {
    assert.match(fs.readFileSync(path.join(root, 'companion/src', a, 'main.js'), 'utf8'), /installer-studio-ipc'\)\.register\(ipcMain, app\)/, a);
    assert.match(fs.readFileSync(path.join(root, 'companion/src', a, 'preload.js'), 'utf8'), /mvlInstallerStudio/, a);
  }
  const host = fs.readFileSync(path.join(root, 'companion/renderer/shared/tools-host.js'), 'utf8');
  assert.match(host, /tools\/installer-studio\.js/);
  const tool = fs.readFileSync(path.join(root, 'companion/renderer/shared/tools/installer-studio.js'), 'utf8');
  assert.match(tool, /id: 'installer-studio'/);
  assert.match(tool, /Unsigned is the default/);
});

test('the packaged app unpacks the helper files the studio hands to external programs', () => {
  const rb = fs.readFileSync(path.join(root, 'companion/tools/run-builder.mjs'), 'utf8');
  assert.match(rb, /asarUnpack: \['src\/vendor\/installer-studio\/src\/core\/helpers\/\*\*'\]/);
});
