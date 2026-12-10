// Path drop helper: the decision rules, a guard that no folder or file path box ships without its
// helper, and the helper in a browser: wrong kind refused with the box unchanged, right kind set,
// several items refused, and the window-wide vocabulary drop target stepping aside.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const root = path.resolve(import.meta.dirname, '..');
const { decide } = require('../companion/renderer/shared/pathdrop.js');
let playwright; for (const n of ['playwright', 'playwright-core']) { try { playwright = require(n); break; } catch { /* next */ } }

test('one item of the right kind is accepted; everything else is refused with a reason', () => {
  const dir = { path: 'C:\\Labs', exists: true, isDir: true }, file = { path: 'C:\\Labs\\a.vhdx', exists: true, isDir: false };
  assert.deepEqual(decide('folder', [dir]), { ok: true, value: 'C:\\Labs' });
  assert.match(decide('folder', [file]).reason, /file; this box takes a folder/);
  assert.match(decide('file', [dir]).reason, /folder; this box takes a file/);
  assert.equal(decide('file', [file], { ext: ['.vhdx'] }).ok, true);
  assert.match(decide('file', [{ path: 'C:\\x.txt', exists: true }], { ext: ['.vhdx', '.vhd'] }).reason, /takes \.vhdx, \.vhd files; that is \.txt/);
  assert.match(decide('folder', [dir, dir]).reason, /one folder, not 2 items/);
  assert.match(decide('folder', [{ path: '', exists: false }]).reason, /no path on this computer/);
  assert.match(decide('folder', [{ path: 'C:\\gone', exists: false }]).reason, /does not exist/);
  assert.deepEqual(decide('save', [dir], { current: 'D:\\old\\disk.vhdx' }), { ok: true, value: 'C:\\Labs\\disk.vhdx' });
  assert.deepEqual(decide('save', [{ path: '/home/x', exists: true, isDir: true }], { defaultName: 'data.vhdx' }), { ok: true, value: '/home/x/data.vhdx' });
  assert.match(decide('save', [file]).reason, /never overwritten/);
});

test('Guard: every folder or file path box with a Browse button carries its helper marker', () => {
  const files = [];
  (function walk(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) { if (e.name !== 'vendor') walk(p); } else if (/\.(js|html)$/.test(e.name)) files.push(p); } })(path.join(root, 'companion/renderer'));
  const missing = [];
  for (const f of files) {
    const s = fs.readFileSync(f, 'utf8');
    for (const m of s.matchAll(/<input\b[^>]*>/g)) {
      const after = s.slice(m.index, m.index + m[0].length + 260);
      const pathy = /Browse|data-browse|data-q-browse/.test(after.slice(m[0].length)) && !/type="(checkbox|radio|file|search|color|range)"/.test(m[0]);
      if (pathy && !/data-path-kind=|data-not-path/.test(m[0])) missing.push(path.relative(root, f) + ':' + (s.slice(0, m.index).split('\n').length) + ' ' + m[0].slice(0, 80));
    }
  }
  assert.deepEqual(missing, [], 'path boxes without a drop helper');
  for (const [f, n] of [['companion/renderer/manager/app.js', 2], ['companion/renderer/shared/tools/system-suites-vdisk.js', 1], ['companion/renderer/shared/tools/guidance-forms.js', 1]]) assert.ok((fs.readFileSync(path.join(root, f), 'utf8').match(/data-path-kind=/g) || []).length >= n, f);
  for (const a of ['manager', 'docs', 'build']) {
    assert.match(fs.readFileSync(path.join(root, 'companion/renderer', a, 'index.html'), 'utf8'), /shared\/pathdrop\.js/);
    assert.match(fs.readFileSync(path.join(root, 'companion/src', a, 'preload.js'), 'utf8'), /mvlPathDrop', \{ pathFor: \(file\) => \{ try \{ return webUtils\.getPathForFile/);
    assert.match(fs.readFileSync(path.join(root, 'companion/src', a, 'main.js'), 'utf8'), /pathdrop-ipc'\)\.register\(ipcMain\)/);
  }
});

test('the main process confirms a path exists and whether it is a folder', async () => {
  const h = new Map(); require('../companion/src/shared/pathdrop-ipc.js').register({ handle: (c, f) => h.set(c, f) });
  const stat = h.get('pathdrop:stat');
  assert.deepEqual(await stat(null, root), { exists: true, isDir: true });
  assert.deepEqual(await stat(null, path.join(root, 'package.json')), { exists: true, isDir: false });
  assert.deepEqual(await stat(null, 'relative/path'), { exists: false, isDir: false });
  assert.deepEqual(await stat(null, path.join(root, 'nope-' + Date.now())), { exists: false, isDir: false });
});

test('in a browser: refused drops leave the box alone, a good drop sets it, the window drop steps aside', { skip: !playwright, timeout: 60000 }, async () => {
  const browser = await playwright.chromium.launch();
  try {
    const p = await browser.newPage();
    const errors = []; p.on('pageerror', (e) => errors.push(String(e)));
    await p.setContent(`<!doctype html><html><head></head><body><label>State root <input id="root" value="C:\\Old" data-path-kind="folder"></label><button>Browse…</button></body></html>`);
    await p.evaluate(() => {
      const FS = { 'C:\\Labs': true, 'C:\\Labs\\a.txt': false };
      window.mvlPathDrop = { pathFor: (f) => f.name, stat: async (x) => (x in FS ? { exists: true, isDir: FS[x] } : { exists: false, isDir: false }) };
      window.windowDrops = 0; window.addEventListener('dragover', () => document.documentElement.classList.add('vocab-drop')); window.addEventListener('drop', () => { window.windowDrops++; });
    });
    await p.addScriptTag({ content: fs.readFileSync(path.join(root, 'companion/renderer/shared/pathdrop.js'), 'utf8') });
    await p.locator('.pd-zone').waitFor();
    const drop = (names) => p.evaluate(async (names) => {
      const z = document.querySelector('.pd-zone'); const dt = new DataTransfer(); for (const n of names) dt.items.add(new File(['x'], n));
      document.documentElement.classList.add('vocab-drop');
      z.dispatchEvent(new DragEvent('dragover', { dataTransfer: dt, bubbles: true, cancelable: true }));
      const stepped = !document.documentElement.classList.contains('vocab-drop');
      z.dispatchEvent(new DragEvent('drop', { dataTransfer: dt, bubbles: true, cancelable: true }));
      await new Promise((r) => setTimeout(r, 50));
      return { value: document.getElementById('root').value, state: z.dataset.state, said: z.querySelector('.pd-live').textContent, stepped };
    }, names);
    let r = await drop(['C:\\Labs\\a.txt']);
    assert.deepEqual([r.value, r.state], ['C:\\Old', 'bad']); assert.match(r.said, /file; this box takes a folder\. The box was not changed/); assert.equal(r.stepped, true);
    r = await drop(['C:\\Labs', 'C:\\Labs']);
    assert.deepEqual([r.value, r.state], ['C:\\Old', 'bad']); assert.match(r.said, /not 2 items/);
    r = await drop(['C:\\Labs']);
    assert.deepEqual([r.value, r.state], ['C:\\Labs', 'ok']); assert.match(r.said, /Path set to C:\\Labs/);
    assert.equal(await p.evaluate(() => window.windowDrops), 0, 'a drop on the helper never reaches the window target');
    // Typing still works and boxes added later get a helper too.
    await p.locator('#root').fill('D:\\Typed'); assert.equal(await p.locator('#root').inputValue(), 'D:\\Typed');
    await p.evaluate(() => { const i = document.createElement('input'); i.dataset.pathKind = 'file'; i.id = 'late'; document.body.append(i); });
    await p.waitForFunction(() => document.querySelectorAll('.pd-zone').length === 2);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
