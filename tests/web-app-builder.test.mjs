// Web app builder studio: the engine (every element renders, safety of everything that reaches the
// built page, operations, undo, the generated project) and the screen in a browser (drag and drop,
// inspector, breakpoint overrides, undo, generated source, 390 px layout).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import http from 'node:http';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const C = require('../companion/renderer/shared/tools/web-builder-core.js');
let playwright;
for (const name of ['playwright', 'playwright-core']) { try { playwright = require(name); break; } catch { /* next */ } }

test('every element renders into the built page and the project validates', () => {
  const p = C.createProject('Every element', 'blank');
  for (const t of Object.keys(C.ELEMENTS)) C.insert(p, null, null, t);
  assert.ok(Object.keys(C.ELEMENTS).length >= 60);
  assert.deepEqual(C.validateProject(p), []);
  const files = C.generate(p);
  for (const f of ['public/index.html', 'public/assets/site.css', 'public/assets/app.js', 'public/assets/data.js', 'server.js', 'package.json', 'Dockerfile', 'compose.yaml', 'README.md', 'every-element.mvlweb.json']) assert.ok(files[f], f);
  const html = files['public/index.html'];
  for (const t of Object.keys(C.ELEMENTS)) assert.match(html, new RegExp(`class="wb-${t}`), t);
  assert.match(files.Dockerfile, /^FROM node:22-alpine/m);
  assert.match(files.Dockerfile, /HEALTHCHECK/);
  assert.match(files['compose.yaml'], /every-element-data:\/data/);
  assert.deepEqual(JSON.parse(files['every-element.mvlweb.json']).pages[0].root.children.length, Object.keys(C.ELEMENTS).length);
});

test('nothing unsafe reaches the built page', () => {
  assert.equal(C.safeUrl('javascript:alert(1)'), '');
  assert.equal(C.safeUrl('JaVaScRiPt:x'), '');
  assert.equal(C.safeUrl('data:text/html,x', 'image'), '');
  assert.equal(C.safeUrl('https://example.com/a b'), 'https://example.com/a%20b');
  assert.equal(C.safeUrl('/about'), '/about');
  assert.equal(C.safeCssValue('red;}body{color:red'), '');
  assert.equal(C.safeCssValue('url(https://x)'), '');
  assert.equal(C.safeCssValue('12px 24px'), '12px 24px');
  assert.equal(C.sanitizeRich('<img src=x onerror=alert(1)><b onclick="y">b</b><a href="javascript:z">l</a>'), '<b>b</b><a href="#">l</a>');
  const p = C.createProject('x', 'blank');
  const n = C.insert(p, null, null, 'heading');
  C.setValue(p, n.id, 'props.text', '<script>alert(1)</script>');
  C.setValue(p, n.id, 'adv.css', 'color:red;} body{display:none');
  C.setValue(p, n.id, 'adv.attrs', { 'data-ok': '1', onclick: 'x' });
  C.setValue(p, n.id, 'a11y.role', 'javascript');
  const files = C.generate(p);
  assert.doesNotMatch(files['public/index.html'], /<script>alert/);
  assert.doesNotMatch(files['public/index.html'], /onclick|role="javascript"/);
  assert.match(files['public/index.html'], /data-ok="1"/);
  assert.doesNotMatch(files['public/assets/site.css'], /display:none/);
  assert.throws(() => C.setValue(p, n.id, 'type', 'x'), /cannot be changed/);
});

test('operations keep the tree consistent and undo restores every step', () => {
  const p = C.createProject('ops', 'blank'); const h = new C.History();
  const sec = C.insert(p, null, null, 'section'); const t = C.insert(p, sec.id, null, 'text'); const b = C.insert(p, null, null, 'button');
  h.record(p, 'before move'); C.move(p, b.id, sec.id, 0);
  assert.deepEqual(C.find(p, sec.id).node.children.map((c) => c.type), ['button', 'text']);
  assert.throws(() => C.move(p, sec.id, t.id, 0), /cannot go inside itself|cannot hold/);
  assert.throws(() => C.insert(p, t.id, 0, 'text'), /cannot hold other elements/);
  const d = C.duplicate(p, t.id); assert.notEqual(d.id, t.id);
  const w = C.wrap(p, d.id, 'card'); assert.equal(C.find(p, d.id).parent.id, w.id);
  C.unwrap(p, w.id); assert.equal(C.find(p, d.id).parent.id, sec.id);
  C.setValue(p, t.id, 'locked', true); assert.throws(() => C.remove(p, t.id), /locked/);
  const u = h.undo(p); assert.equal(u.what, 'before move');
  assert.equal(u.project.pages[0].root.children.length, 2);
  assert.ok(h.redo(u.project));
  assert.throws(() => C.addPage(p, 'Bad', 'about'), /plain path/);
  C.addPage(p, 'About', '/about'); assert.throws(() => C.addPage(p, 'Again', '/about'), /already uses/);
  const f = C.generate(p); assert.ok(f['public/about/index.html']); assert.match(f['public/about/index.html'], /href="\.\.\/assets\/site\.css"/);
});

test('breakpoint, state and hidden settings reach the built styles', () => {
  const p = C.createProject('css', 'blank'); const n = C.insert(p, null, null, 'heading');
  C.setValue(p, n.id, 'style.base.color', '#112233');
  C.setValue(p, n.id, 'style.tablet.font-size', '20px');
  C.setValue(p, n.id, 'style.phone.padding', '4px');
  C.setValue(p, n.id, 'states.hover.color', 'red');
  C.setValue(p, n.id, 'hidden.phone', true);
  const css = C.generate(p)['public/assets/site.css'];
  assert.match(css, new RegExp(`\\[data-wb="${n.id}"\\]\\{color:#112233\\}`));
  assert.match(css, /@media \(max-width: 900px\)\{\[data-wb="[^"]+"\]\{font-size:20px\}\}/);
  assert.match(css, /@media \(max-width: 560px\)\{[^}]*padding:4px\}[^}]*display:none\}/);
  assert.match(css, /:hover\{color:red\}/);
});

test('an imported file is checked before it opens', () => {
  assert.ok(C.validateProject({ kind: 'other' }).length);
  const p = C.createProject('x', 'landing'); const bad = JSON.parse(JSON.stringify(p)); bad.pages[0].root.children[0].type = 'evil';
  assert.match(C.validateProject(bad).join(), /Unknown element type evil/);
  bad.pages[0].root.children[0].type = 'hero'; bad.pages[0].root.children[1].id = bad.pages[0].root.children[0].id;
  assert.match(C.validateProject(bad).join(), /Duplicate element id/);
});

test('the generated server serves the pages, health and form submissions', { timeout: 30000 }, async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'wb-'));
  const files = C.generate(C.createProject('Served', 'contact'));
  for (const [f, body] of Object.entries(files)) { fs.mkdirSync(path.dirname(path.join(dir, f)), { recursive: true }); fs.writeFileSync(path.join(dir, f), body); }
  const port = 20000 + Math.floor(Math.random() * 20000);
  const srv = spawn(process.execPath, ['server.js'], { cwd: dir, env: { ...process.env, PORT: String(port), DATA_DIR: path.join(dir, 'data') } });
  try {
    await new Promise((r, j) => { srv.stdout.on('data', (d) => /Listening/.test(d) && r()); srv.on('exit', () => j(new Error('server exited'))); });
    const get = (p, opt) => new Promise((r, j) => { const q = http.request({ port, path: p, ...opt }, (res) => { let b = ''; res.on('data', (c) => { b += c; }); res.on('end', () => r({ code: res.statusCode, body: b, headers: res.headers })); }); q.on('error', j); if (opt && opt.body) q.write(opt.body); q.end(); });
    const home = await get('/'); assert.equal(home.code, 200); assert.match(home.body, /Contact us/); assert.match(home.headers['content-security-policy'], /script-src 'self'/);
    assert.equal((await get('/healthz')).body, '{"ok":true}');
    assert.equal((await get('/../server.js')).code === 200 && /createServer/.test((await get('/../server.js')).body), false);
    const post = await get('/api/forms/contact', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"name":"Ann"}' });
    assert.equal(post.code, 201);
    assert.match(fs.readFileSync(path.join(dir, 'data', 'contact.jsonl'), 'utf8'), /"name":"Ann"/);
    assert.equal((await get('/nope')).code, 404);
  } finally { srv.kill(); }
});

const MOCK = (() => { const s = fs.readFileSync(path.join(root, 'tests/api-running-machine-ui.test.mjs'), 'utf8'); return s.slice(s.indexOf('const MOCK = `') + 14, s.indexOf('`;', s.indexOf('const MOCK = `'))); })();

test('the studio screen: drag and drop, inspector, breakpoints, undo and the generated source', { skip: !playwright, timeout: 180000 }, async () => {
  const browser = await playwright.chromium.launch();
  try {
    const p = await browser.newPage({ viewport: { width: 1400, height: 1000 } });
    const errors = []; p.on('pageerror', (e) => errors.push(String(e)));
    await p.addInitScript(MOCK);
    await p.goto(pathToFileURL(path.join(root, 'companion/renderer/manager/index.html')).href);
    await p.waitForFunction(() => !!window.MVLTools && window.MVLTools.list().some((t) => t.id === 'web-app-builder'), null, { timeout: 30000 });
    errors.length = 0;
    await p.evaluate(() => window.MVLTools.open('web-app-builder'));
    const host = p.locator('dialog.tools-host .wbs-root');
    await host.locator('.wbs-layer').first().waitFor();
    const canvasText = () => p.evaluate(() => document.querySelector('.wbs-canvas').shadowRoot.textContent);
    assert.match(await canvasText(), /Your lab, at a glance/, 'the landing preset is on the canvas');
    const layersBefore = await host.locator('.wbs-layer').count();
    // Drag a heading from the palette onto the canvas.
    const src = host.locator('.wbs-el[data-type="heading"]'); await src.scrollIntoViewIfNeeded();
    const a = await src.boundingBox(); const c = await host.locator('.wbs-canvas').boundingBox();
    await p.mouse.move(a.x + a.width / 2, a.y + a.height / 2); await p.mouse.down();
    await p.mouse.move(a.x + a.width / 2 + 10, a.y + a.height / 2, { steps: 3 });
    await p.mouse.move(c.x + 200, c.y + 12, { steps: 12 }); await p.mouse.up();
    await p.waitForFunction((n) => document.querySelectorAll('.wbs-layer').length === n + 1, layersBefore);
    assert.match(await canvasText(), /A clear heading/);
    // The inspector edits the selected element.
    await host.locator('[data-igroup="Content"]').click();
    const textField = host.locator('textarea[data-path="props.text"]');
    await textField.fill('Built by drag and drop'); await textField.dispatchEvent('change');
    await p.waitForFunction(() => /Built by drag and drop/.test(document.querySelector('.wbs-canvas').shadowRoot.textContent));
    // A tablet-only override is marked and lands in the generated CSS.
    await host.locator('[data-bp="tablet"]').click();
    await host.locator('[data-igroup="Style"]').click();
    const fs1 = host.locator('input[data-path="style.tablet.font-size"]');
    await fs1.fill('19px'); await fs1.dispatchEvent('change');
    await host.locator('[data-igroup="Responsive"]').click();
    await host.locator('code', { hasText: '19px' }).waitFor();
    assert.equal(await p.evaluate(() => document.querySelector('.wbs-canvas').style.width), '820px');
    // Undo twice takes back the size and the text; redo twice returns both.
    await host.locator('[data-a="undo"]').click(); await host.locator('[data-a="undo"]').click();
    assert.match(await canvasText(), /A clear heading/);
    await host.locator('[data-a="redo"]').click(); await host.locator('[data-a="redo"]').click();
    assert.match(await canvasText(), /Built by drag and drop/);
    // Click-to-add after the selection, duplicate and delete.
    await host.locator('.wbs-el[data-type="button"]').click();
    const n2 = await host.locator('.wbs-layer').count();
    await host.locator('[data-a="dup"]').click();
    assert.equal(await host.locator('.wbs-layer').count(), n2 + 1);
    await host.locator('[data-a="del"]').click();
    assert.equal(await host.locator('.wbs-layer').count(), n2);
    // The generated source.
    await host.locator('[data-a="code"]').click();
    await host.locator('[data-x="cf"]').selectOption('Dockerfile');
    assert.match(await host.locator('[data-x="cv"]').textContent(), /FROM node:22-alpine/);
    await host.locator('[data-x="cf"]').selectOption('public/assets/site.css');
    assert.match(await host.locator('[data-x="cv"]').textContent(), /font-size:19px/);
    await host.locator('[data-a="close"]').click();
    // Without the desktop bridge, Deploy names the reason and the route instead of pretending.
    await host.locator('[data-a="deploy"]').click();
    await host.locator('text=Needs the desktop app: a web page cannot run Docker').waitFor();
    assert.equal(await host.locator('.wbs-target[data-off="true"]').count(), 5);
    await host.locator('[data-a="close"]').click();
    // Versions: save, change, compare with the working copy, restore an element, restore a version.
    await host.locator('[data-a="savever"]').click();
    await host.locator('[data-x="vmsg"]').fill('Before the hero change');
    await host.locator('[data-a="savever-go"]').click();
    await host.locator('.wbs-layer', { hasText: 'Hero' }).click();
    await host.locator('[data-igroup="Content"]').click();
    const tf = host.locator('input[data-path="props.title"]'); await tf.fill('A new hero'); await tf.dispatchEvent('change');
    await host.locator('[data-a="versions"]').click();
    await host.locator('.wbs-changes li', { hasText: 'Content changed' }).waitFor();
    await p.waitForFunction(() => /A new hero/.test(document.querySelector('[data-x="fb"]').contentDocument?.body?.textContent || ''));
    assert.match(await p.evaluate(() => document.querySelector('[data-x="fa"]').contentDocument.body.textContent), /Your lab, at a glance/);
    assert.match(await host.locator('[data-x="cdv"]').textContent(), /\+ .*A new hero/);
    await host.locator('[data-restore-el]').first().click();
    await p.waitForFunction(() => /Your lab, at a glance/.test(document.querySelector('.wbs-canvas').shadowRoot.textContent));
    await host.locator('[data-a="close"]').click();
    // The project manager: live previews, rename, duplicate, and delete behind the two keys.
    await host.locator('[data-a="manager"]').click();
    await host.locator('.wbs-mcard').first().waitFor();
    assert.equal(await host.locator('.wbs-mcard').count(), 1);
    await host.locator('.wbs-mcard [data-mdup]').first().click();
    await p.waitForFunction(() => document.querySelectorAll('.wbs-mcard').length === 2);
    await host.locator('.wbs-mcard [data-mdel]').last().click();
    await p.locator('.superconfirm').waitFor();
    await p.keyboard.press('Escape');
    assert.equal(await host.locator('.wbs-mcard').count(), 2, 'nothing is deleted without both keys');
    await host.locator('[data-a="close"]').click();
    // Saved in this window: reopening the tool shows the same project.
    await p.evaluate(() => { window.MVLTools.close && window.MVLTools.close(); });
    await p.evaluate(() => window.MVLTools.open('web-app-builder'));
    await p.waitForFunction(() => /Built by drag and drop/.test((document.querySelector('.wbs-canvas') || {}).shadowRoot?.textContent || ''));
    // 390 px: nothing overflows sideways.
    await p.setViewportSize({ width: 390, height: 900 });
    await p.waitForTimeout(300);
    const over = await p.evaluate(() => { const r = document.querySelector('.wbs-root'); return r.scrollWidth - r.clientWidth; });
    assert.ok(over <= 2, 'no sideways overflow at 390 px, got ' + over);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});

test('version compare lists element changes and a line diff', () => {
  const a = C.createProject('cmp', 'landing'); const b = JSON.parse(JSON.stringify(a));
  const kids = b.pages[0].root.children; kids[1].props.title = 'New'; kids[2].style.base.color = 'red'; const gone = kids.pop();
  C.insert(b, null, null, 'text'); b.tokens.seed = '#123456';
  const d = C.diffProjects(a, b).map((x) => x.kind + ':' + x.label);
  for (const want of ['content:Hero', 'restyled:Feature grid', 'removed:' + C.label(gone), 'added:Text', 'theme:Theme']) assert.ok(d.includes(want), want + ' in ' + d.join());
  assert.deepEqual(C.lineDiff('a\nb\nc', 'a\nc\nd').map((x) => x.op + x.text), [' a', '-b', ' c', '+d']);
});
