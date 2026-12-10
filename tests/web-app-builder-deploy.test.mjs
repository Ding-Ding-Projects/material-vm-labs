// Web app builder deployment with a stand-in for Docker: version folders, image tags, only the
// module's own container replaced, a real health check against the generated server, automatic
// rollback when a new version is unhealthy, the version record, stop, and the bridge in every app.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const root = path.resolve(import.meta.dirname, '..');
const C = require('../companion/renderer/shared/tools/web-builder-core.js');
const mod = require('../companion/src/shared/web-builder-ipc.js');

function fakeIpc() { const h = new Map(); return { h, handle(c, f) { h.set(c, f); } }; }
const events = [];
const ev = { sender: { isDestroyed: () => false, send: (_c, m) => events.push(m) } };

test('deploys, health-checks, rolls back an unhealthy version and stops only its own container', { timeout: 60000 }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wbd-'));
  const calls = []; const servers = []; let breakNext = false; let containers = [];
  const fakeSpawn = (cmd, args, o) => {
    calls.push(args); assert.equal(o.shell, false);
    let out = '';
    if (args[0] === 'version') out = '27.3.1\n';
    if (args[0] === 'ps') out = containers.join('\n') + '\n';
    if (args[0] === 'rm') { containers = containers.filter((c) => c !== args[2]); for (const s of servers.splice(0)) s.kill(); }
    if (args[0] === 'build') assert.ok(fs.existsSync(path.join(o.cwd, 'Dockerfile')), 'build runs in the generated folder');
    if (args[0] === 'run') {
      const name = args[args.indexOf('--name') + 1]; containers.push(name);
      const image = args[args.length - 1]; const [, ver] = image.split(':');
      const port = args[args.indexOf('-p') + 1].split(':')[1];
      const vdir = path.join(dir, image.split(':')[0].replace('mvl-web-', ''), 'v' + ver);
      // The stand-in "container" is the generated server itself, unless this version is meant to fail.
      if (!(breakNext && ver === '2')) servers.push(spawn(process.execPath, ['server.js'], { cwd: vdir, env: { ...process.env, PORT: port, DATA_DIR: path.join(vdir, 'data') } }));
      out = 'abc123\n';
    }
    const p = spawn(process.execPath, ['-e', `process.stdout.write(${JSON.stringify(out)})`]);
    return p;
  };
  const ipc = fakeIpc();
  mod.register(ipc, { getPath: () => dir }, { spawn: fakeSpawn, dir, healthTimeout: 6000 });
  try {
    assert.deepEqual(await ipc.h.get('webapp:docker')(ev), { ok: true, version: '27.3.1' });
    const project = C.createProject('Lab status', 'status');
    assert.equal((await ipc.h.get('webapp:deploy')(ev, { project, port: 80 })).ok, false, 'a low port is refused');
    const port = 30000 + Math.floor(Math.random() * 20000);
    const r1 = await ipc.h.get('webapp:deploy')(ev, { project, port });
    assert.equal(r1.ok, true, r1.error); assert.equal(r1.version, 1); assert.equal(r1.url, `http://127.0.0.1:${port}/`);
    const html = await (await fetch(r1.url)).text(); assert.match(html, /Lab status/);
    const run = calls.find((a) => a[0] === 'run'); assert.ok(run.includes('label=mvl.webapp=lab-status') || run.includes('mvl.webapp=lab-status'));
    assert.ok(run.includes(`127.0.0.1:${port}:8080`), 'published on loopback only');
    // Version 2 is unhealthy: the module rolls back to version 1 by itself.
    breakNext = true;
    const r2 = await ipc.h.get('webapp:deploy')(ev, { project, port });
    breakNext = false;
    assert.equal(r2.ok, false); assert.match(r2.error, /did not answer/);
    assert.equal(r2.rolledBackTo, 1);
    assert.match(await (await fetch(`http://127.0.0.1:${port}/healthz`)).text(), /"ok":true/);
    const list = await ipc.h.get('webapp:deployments')(ev, { slug: 'lab-status' });
    assert.deepEqual(list.versions.map((v) => [v.version, v.state]), [[2, 'unhealthy'], [1, 'healthy']]);
    assert.ok(events.some((m) => m.phase === 'health' && /Healthy/.test(m.line)));
    // Only the module's own container is ever removed.
    assert.ok(calls.filter((a) => a[0] === 'rm').every((a) => a[2] === 'mvl-web-lab-status'));
    const st = await ipc.h.get('webapp:stop')(ev, { slug: 'lab-status' });
    assert.deepEqual(st, { ok: true, removed: ['mvl-web-lab-status'] });
    assert.equal((await ipc.h.get('webapp:stop')(ev, { slug: '../x' })).ok, false);
  } finally { for (const s of servers) s.kill(); }
});

test('without Docker the reason is named, and every app exposes the bridge', async () => {
  const ipc = fakeIpc();
  mod.register(ipc, { getPath: () => os.tmpdir() }, { docker: 'definitely-not-docker-here' });
  const r = await ipc.h.get('webapp:docker')(ev);
  assert.equal(r.ok, false); assert.match(r.reason, /not installed or not on PATH/);
  for (const a of ['manager', 'docs', 'build']) {
    assert.match(fs.readFileSync(path.join(root, 'companion/src', a, 'main.js'), 'utf8'), /web-builder-ipc'\)\.register\(ipcMain, app\)/);
    assert.match(fs.readFileSync(path.join(root, 'companion/src', a, 'preload.js'), 'utf8'), /mvlWebApp/);
  }
});

test('every saved version is a Git commit with tags, and any commit reads back as a checked project', { timeout: 30000 }, async (t) => {
  const probe = await new Promise((r) => { const p = spawn('git', ['--version']); p.on('error', () => r(false)); p.on('close', (c) => r(c === 0)); });
  if (!probe) { t.skip('git is not installed here'); return; }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wbg-'));
  const ipc = fakeIpc(); mod.register(ipc, { getPath: () => dir }, { repoDir: dir });
  const project = C.createProject('Git site', 'landing');
  const r1 = await ipc.h.get('webapp:git-save')(ev, { project, message: 'First\nline', tag: 'v1.0' });
  assert.equal(r1.ok, true, r1.error); assert.match(r1.commit, /^[0-9a-f]{7,}$/);
  assert.equal((await ipc.h.get('webapp:git-save')(ev, { project, message: 'Same' })).unchanged, true, 'no empty commits');
  project.pages[0].root.children[1].props.title = 'Changed';
  const r2 = await ipc.h.get('webapp:git-save')(ev, { project, message: 'Second' });
  const log = await ipc.h.get('webapp:git-log')(ev, { slug: 'git-site' });
  assert.deepEqual(log.commits.map((c) => c.message), ['Second', 'First line']);
  assert.deepEqual(log.commits[1].tags, ['v1.0']);
  const old = await ipc.h.get('webapp:git-show')(ev, { slug: 'git-site', commit: r1.commit });
  assert.equal(old.ok, true); assert.equal(old.project.pages[0].root.children[1].props.title, 'Your lab, at a glance');
  assert.equal((await ipc.h.get('webapp:git-show')(ev, { slug: 'git-site', commit: 'HEAD;rm' })).ok, false);
  assert.equal((await ipc.h.get('webapp:git-save')(ev, { project, message: 'x', tag: 'bad tag!' })).ok, false);
  assert.ok(fs.existsSync(path.join(dir, 'git-site', 'Dockerfile')));
  assert.notEqual(r2.commit, r1.commit);
});
