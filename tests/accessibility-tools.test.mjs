// Accessibility tools: visible on every screen and inside open dialogs, text size, contrast, motion,
// focus, larger targets, read-aloud that skips secrets, keyboard help, reset, and hiding only after a
// confirmation with Cancel focused, restored from Settings; on the site too.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
const require = createRequire(import.meta.url);
const root = path.resolve(import.meta.dirname, '..');
let pw; for (const n of ['playwright', 'playwright-core']) { try { pw = require(n); break; } catch { /* next */ } }
const src = fs.readFileSync(path.join(root, 'tests/api-running-machine-ui.test.mjs'), 'utf8');
const MOCK = src.slice(src.indexOf('const MOCK = `') + 14, src.indexOf('`;', src.indexOf('const MOCK = `')));

test('in the manager: every control, dialogs, secrets, hide and restore, persistence', { skip: !pw, timeout: 90000 }, async () => {
  const b = await pw.chromium.launch();
  try {
    const p = await b.newPage({ viewport: { width: 1280, height: 900 } });
    const errors = []; p.on('pageerror', (e) => errors.push(String(e)));
    await p.addInitScript(MOCK + ';window.__spoken=[];window.SpeechSynthesisUtterance=function(t){this.text=t};Object.defineProperty(window,"speechSynthesis",{configurable:true,value:{getVoices:()=>[],speak:(u)=>window.__spoken.push(u.text),cancel(){},pause(){},resume(){},paused:false,addEventListener(){}}});');
    await p.goto(pathToFileURL(path.join(root, 'companion/renderer/manager/index.html')).href);
    await p.locator('body > .a11y-fab').waitFor();
    errors.length = 0;
    await p.locator('body > .a11y-fab').click();
    const panel = p.locator('.a11y-panel');
    await panel.locator('[data-act="bigger"]').click(); await panel.locator('[data-act="bigger"]').click();
    assert.equal(await p.evaluate(() => document.documentElement.style.fontSize), '130%');
    await panel.locator('[data-set="contrast"][data-val="high"]').click();
    await panel.locator('[data-set="focus"][data-val="true"]').click();
    await panel.locator('[data-set="targets"][data-val="true"]').click();
    await panel.locator('[data-set="motion"][data-val="reduce"]').click();
    const ds = await p.evaluate(() => ({ ...document.documentElement.dataset }));
    assert.equal(ds.a11yContrast, 'high'); assert.equal(ds.a11yFocus, 'strong'); assert.equal(ds.a11yTargets, 'large'); assert.equal(ds.a11yMotion, 'reduce');
    // Read-aloud never speaks a password box or secret-marked text.
    await p.evaluate(() => { const m = document.querySelector('main') || document.body; const d = document.createElement('div'); d.innerHTML = '<p>Visible words here</p><input type="password" value="hunter2"><span data-secret>TOKEN-123</span><p hidden>hidden words</p>'; m.append(d); });
    await panel.locator('[data-act="read"]').click();
    const spoken = (await p.evaluate(() => window.__spoken)).join(' ');
    assert.match(spoken, /Visible words here/); assert.doesNotMatch(spoken, /hunter2|TOKEN-123|hidden words/);
    // Hiding needs the confirmation; Cancel is focused and changes nothing.
    await panel.locator('[data-act="hide"]').click();
    assert.equal(await p.evaluate(() => document.activeElement.dataset.act), 'hide-cancel');
    await p.keyboard.press('Enter');
    assert.equal(await p.locator('body > .a11y-fab').count(), 1);
    await panel.locator('[data-act="hide"]').click(); await panel.locator('[data-act="hide-yes"]').click();
    assert.equal(await p.locator('body > .a11y-fab').count(), 0);
    // Preferences survive hiding and a reload; Settings brings the button back at once.
    assert.equal(await p.evaluate(() => document.documentElement.style.fontSize), '130%', 'hiding keeps the preferences');
    await p.evaluate(() => document.body.append(window.MVLA11y.control()));
    await p.locator('[data-a11y-visible]').check();
    await p.locator('body > .a11y-fab').waitFor();
    // Inside a modal dialog the entry is there too.
    await p.evaluate(() => { const d = document.createElement('dialog'); d.innerHTML = '<p>A dialog</p>'; document.body.append(d); d.showModal(); });
    await p.locator('dialog[open] [data-a11y-proxy]').waitFor();
    await p.locator('dialog[open] [data-a11y-proxy]').click();
    await p.locator('dialog[open] .a11y-panel').waitFor();
    await p.keyboard.press('Escape');
    // Reset restores the defaults and the entry.
    await p.evaluate(() => window.MVLA11y.set({ visible: false }));
    await p.locator('[data-a11y-reset]').click();
    assert.equal(await p.evaluate(() => document.documentElement.style.fontSize), '');
    assert.equal(await p.locator('body > .a11y-fab').count(), 1);
    assert.deepEqual(errors, []);
  } finally { await b.close(); }
});

test('settings and the hidden state persist across a restart', { skip: !pw, timeout: 60000 }, async () => {
  const os = await import('node:os'); const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'a11y-'));
  const html = path.join(dir, 'page.html');
  fs.writeFileSync(html, `<!doctype html><html><head></head><body><main><p>Words</p></main><div data-a11y-control></div><script src="${pathToFileURL(path.join(root, 'companion/renderer/shared/a11ytools.js')).href}"></script></body></html>`);
  const b = await pw.chromium.launch();
  try {
    const p = await b.newPage(); await p.goto(pathToFileURL(html).href);
    await p.locator('[data-a11y-control] [data-a11y-visible]').waitFor();
    await p.evaluate(() => window.MVLA11y.set({ size: 150, visible: false }));
    await p.reload();
    assert.equal(await p.evaluate(() => document.documentElement.style.fontSize), '150%');
    assert.equal(await p.locator('body > .a11y-fab').count(), 0);
    assert.equal(await p.locator('[data-a11y-control] [data-a11y-visible]').isChecked(), false, 'the restoration switch is mounted and shows the hidden state');
    await p.locator('[data-a11y-control] [data-a11y-visible]').check();
    await p.locator('body > .a11y-fab').waitFor();
  } finally { await b.close(); }
});

test('every app loads it, Settings carries the restoration route, the site has both', () => {
  for (const a of ['manager', 'docs', 'build']) assert.match(fs.readFileSync(path.join(root, 'companion/renderer', a, 'index.html'), 'utf8'), /shared\/a11ytools\.js/);
  assert.match(fs.readFileSync(path.join(root, 'companion/renderer/shared/common.js'), 'utf8'), /MVLA11y\.control\(\)/);
  assert.match(fs.readFileSync(path.join(root, 'scripts/site-tools.mjs'), 'utf8'), /'a11ytools\.js'/);
  assert.match(fs.readFileSync(path.join(root, 'site/pages/settings.html'), 'utf8'), /data-a11y-control/);
});
