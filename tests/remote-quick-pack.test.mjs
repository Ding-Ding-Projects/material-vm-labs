// Quick pack on a GitHub-hosted runner, as wired into Material VM Labs: the vendored engine matches
// its pin, the main-process bridge refuses unknown requests, names a missing gh with its fix, plans a
// real folder with the runner limits, and every app and the Quick pack panel carry it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const root = path.resolve(import.meta.dirname, '..');

test('the vendored engine matches its pin record and carries its licence', () => {
  const dir = path.join(root, 'companion/src/vendor/remote-pack');
  const pin = JSON.parse(fs.readFileSync(path.join(dir, 'PIN.json'), 'utf8'));
  assert.equal(pin.source, 'Ding-Ding-Projects/material-file-encryptor'); assert.equal(pin.license, 'GPL-3.0'); assert.match(pin.commit, /^[0-9a-f]{40}$/);
  for (const f of pin.files) assert.equal(createHash('sha256').update(fs.readFileSync(path.join(dir, f.file))).digest('hex'), f.sha256, f.file);
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8')).type, 'module');
});

test('the bridge: allow-listed actions, a named missing gh, about, and a real plan', async () => {
  const h = new Map();
  const mod = require('../companion/src/shared/remote-pack-ipc.js');
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'rqp-'));
  mod.register({ handle: (c, f) => h.set(c, f) }, { getPath: () => data }, { electron: { safeStorage: { isEncryptionAvailable: () => true, encryptString: (s) => Buffer.from(s), decryptString: (b) => b.toString() }, shell: { openExternal: async () => {} } }, findGh: () => null, dataDirectory: data });
  const callFn = h.get('remotepack:call'); const ev = { sender: { isDestroyed: () => false, send() {} } };
  assert.deepEqual(await callFn(ev, 'deleteEverything', {}), { ok: false, error: 'Unsupported remote pack request.' });
  const gh = await callFn(ev, 'ghStatus', {}); assert.equal(gh.value.present, false); assert.match(gh.value.reason, /winget install --id GitHub\.cli/);
  const about = await callFn(ev, 'about', {});
  assert.deepEqual(about.value.scopes.map((s) => s.scope), ['repo', 'workflow', 'delete_repo']);
  assert.equal(about.value.devicePage, 'https://github.com/login/device');
  assert.equal(about.value.partBytes, 1.5 * 1024 ** 3, 'parts are at most 1.5 GiB');
  const src = path.join(data, 'Holiday photos'); fs.mkdirSync(src); fs.writeFileSync(path.join(src, 'a.jpg'), Buffer.alloc(1000, 1)); fs.writeFileSync(path.join(src, 'b.jpg'), Buffer.alloc(2000, 2));
  const plan = await callFn(ev, 'plan', { items: [{ path: src }], fileSystem: 'NTFS' });
  assert.equal(plan.ok, true, plan.error); assert.equal(plan.value.files, 2); assert.equal(plan.value.inputBytes, 3000);
  assert.equal(plan.value.target, path.join(data, 'Holiday photos.vhdx'));
  assert.ok(plan.value.limits.checks.some((c) => c.id === 'work-drive'));
  const start = await callFn(ev, 'start', { items: [{ path: src }], fileSystem: 'NTFS', account: 'someone' });
  assert.equal(start.ok, false, 'nothing starts without a signed-in, confirmed account');
});

test('every app exposes it and the Quick pack panel mounts it with the two-key start', () => {
  for (const a of ['manager', 'docs', 'build']) {
    assert.match(fs.readFileSync(path.join(root, 'companion/src', a, 'main.js'), 'utf8'), /remote-pack-ipc'\)\.register\(ipcMain, app\)/);
    assert.match(fs.readFileSync(path.join(root, 'companion/src', a, 'preload.js'), 'utf8'), /mvlRemotePack/);
  }
  const ui = fs.readFileSync(path.join(root, 'companion/renderer/shared/tools/system-suites-vdisk-remote.js'), 'utf8');
  assert.match(ui, /MVLSuperConfirm\.ask/); assert.match(ui, /public until it is deleted/); assert.match(ui, /login\/device/);
  assert.match(fs.readFileSync(path.join(root, 'companion/renderer/shared/tools/system-suites-vdisk.js'), 'utf8'), /MVLRemotePackUI\.mount/);
  assert.match(fs.readFileSync(path.join(root, 'companion/renderer/shared/tools-host.js'), 'utf8'), /system-suites-vdisk-remote\.js/);
});
