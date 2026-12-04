// Build and docs app reach: the article-source and build-log guards behind the new IPC channels,
// the context-menu filter, and the wiring that gives the build and docs apps the same extensions,
// external editor and update modules as the manager.
// Run: node --test tests/reach.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const require = createRequire(import.meta.url);
const articles = require('../companion/src/docs/article-source.js');
const buildLog = require('../companion/src/build/build-log.js');
const { filterMenuItems } = require('../companion/renderer/shared/contextmenu.js');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mvl-reach-'));
process.on('exit', () => fs.rmSync(tmp, { recursive: true, force: true }));
const read = (p) => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8');

test('docs:source accepts only bundled article ids', () => {
  const known = new Set(['docs/features/README.md', 'CHANGELOG.md']);
  assert.equal(articles.checkArticleId('docs/features/README.md', known).ok, true);
  assert.equal(articles.checkArticleId('CHANGELOG.md', known).ok, true);
  for (const bad of [null, 42, {}, '', 'x'.repeat(401)]) assert.equal(articles.checkArticleId(bad, known).error, 'invalid request');
  for (const bad of ['../secret.md', 'docs/../../x.md', '/etc/passwd.md', 'C:\\x.md', 'docs\\a.md', 'docs/a.txt', 'docs//a.md', '.hidden.md', 'docs/a.md\0'])
    assert.match(articles.checkArticleId(bad, known).error, /not an article id/, bad);
  assert.match(articles.checkArticleId('docs/other.md', known).error, /not in this build/);
});

test('article sources resolve inside the checkout only, and missing files say so', () => {
  const dir = path.join(tmp, 'checkout');
  fs.mkdirSync(path.join(dir, 'docs', 'features'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'docs', 'features', 'README.md'), '# Features');
  const ok = articles.resolveSource(dir, 'docs/features/README.md');
  assert.equal(ok.ok, true); assert.equal(ok.path, path.join(dir, 'docs', 'features', 'README.md'));
  assert.match(articles.resolveSource(dir, 'docs/missing.md').error, /not in the source checkout/);
  assert.match(articles.resolveSource(null, 'docs/features/README.md').error, /No source checkout/);
  assert.match(articles.resolveSource(dir, '../outside.md').error, /outside the source checkout/);
  fs.mkdirSync(path.join(dir, 'docs', 'dir.md'));
  assert.match(articles.resolveSource(dir, 'docs/dir.md').error, /not a file/);
});

test('build logs: names, the tap, pruning and the list', () => {
  assert.equal(buildLog.logName('installer', new Date(2026, 11, 3, 14, 5, 2)), 'build-20261203-140502-installer.log');
  assert.throws(() => buildLog.logName('rm -rf', new Date()), /unknown build action/);
  assert.equal(buildLog.isLogName('build-20261203-140502-run.log'), true);
  assert.equal(buildLog.isLogName('notes.txt'), false);
  assert.equal(buildLog.isLogName('../build-20261203-140502-run.log'), false);
  const dir = path.join(tmp, 'logs');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'keep-me.txt'), 'not a log');
  for (let i = 0; i < 4; i++) fs.writeFileSync(path.join(dir, `build-2026010${i + 1}-000000-build.log`), 'old');
  const tap = buildLog.createLogTap(dir, { keep: 3, maxBytes: 200 });
  const sent = [];
  const win = { isDestroyed: () => false, webContents: { send: (c, p) => sent.push([c, p]) } };
  const w = tap.wrap(win);
  w.webContents.send('build:state', { state: 'running', action: 'build' });
  w.webContents.send('build:line', { stream: 'out', text: '[..] Building the zip' });
  w.webContents.send('build:line', { stream: 'err', text: 'warning\r\nsplit' });
  const live = tap.list();
  assert.equal(live.length, 3, 'only the newest logs are kept');
  assert.equal(live[0].running, true);
  w.webContents.send('build:line', { stream: 'out', text: 'x'.repeat(300) });
  w.webContents.send('build:state', { state: 'succeeded', code: 0, seconds: 12 });
  assert.equal(sent.length, 5, 'every message still reaches the window');
  const text = fs.readFileSync(live[0].path, 'utf8');
  assert.match(text, /\[\.\.\] Building the zip/);
  assert.match(text, /\[stderr\] warning split/);
  assert.match(text, /was cut here/);
  assert.match(text, /Finished: succeeded, exit 0, 12 s/);
  assert.ok(fs.existsSync(path.join(dir, 'keep-me.txt')), 'files that are not its logs are never removed');
  assert.equal(tap.list()[0].running, false);
});

test('context menu filter: plain text, regex, invalid and empty', () => {
  const items = [{ label: 'Copy text', shortcut: 'Ctrl+Shift+C' }, { label: 'Open the build log in VS Code' }, { label: 'Settings', shortcut: 'Ctrl+,' }, { label: 'Notifications', shortcut: 'Ctrl+Shift+N' }];
  const plain = (q) => ({ active: () => !!q, invalid: () => false, test: (t) => t.toLowerCase().includes(q.toLowerCase()) });
  const regex = (src, flags) => { let rx = null, bad = false; try { rx = new RegExp(src, flags); } catch { bad = true; } return { active: () => !!src, invalid: () => bad, test: (t) => (rx ? rx.exec(t) : null) }; };
  assert.deepEqual(filterMenuItems(items, null), { shown: [0, 1, 2, 3], filtered: false });
  assert.deepEqual(filterMenuItems(items, plain('')), { shown: [0, 1, 2, 3], filtered: false });
  assert.deepEqual(filterMenuItems(items, plain('VS code')).shown, [1]);
  assert.deepEqual(filterMenuItems(items, plain('ctrl+shift')).shown, [0, 3], 'shortcuts are matched too');
  assert.deepEqual(filterMenuItems(items, regex('^(copy|settings)\\b', 'i')).shown, [0, 2]);
  assert.deepEqual(filterMenuItems(items, regex('[', '')), { shown: [0, 1, 2, 3], filtered: false }, 'an invalid pattern filters nothing');
  assert.deepEqual(filterMenuItems(items, plain('zzz')), { shown: [], filtered: true });
  assert.deepEqual(filterMenuItems([{ label: '設定' }], plain('設定')).shown, [0]);
});

test('the build and docs apps wire extensions, the editor and updates like the manager', () => {
  for (const app of ['build', 'docs']) {
    const main = read(`companion/src/${app}/main.js`), pre = read(`companion/src/${app}/preload.js`);
    for (const mod of ['extensions-ipc', 'editor-ipc', 'updates-ipc']) assert.match(main, new RegExp(`require\\('\\.\\./shared/${mod}'\\)\\.register\\(ipcMain, app`), `${app} registers ${mod}`);
    for (const api of ['mvlUpdates', 'mvlExtensions', 'mvlEditor']) assert.match(pre, new RegExp(`exposeInMainWorld\\('${api}'`), `${app} exposes ${api}`);
  }
  assert.match(read('companion/src/build/preload.js'), /logs: \(\) => ipcRenderer\.invoke\('build:logs'\)/, 'build:logs takes no argument from the page');
  assert.match(read('companion/src/docs/preload.js'), /source: \(id\) => ipcRenderer\.invoke\('docs:source', id\)/);
  const host = read('companion/renderer/shared/tools-host.js');
  for (const f of ['guidance-registry', 'guidance-forms', 'guidance-extensions', 'guidance-editor']) assert.match(host, new RegExp(`\\{ js: '\\.\\./shared/tools/${f}\\.js' \\}`), `${f} loads in every app`);
});
