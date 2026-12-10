// The dim sum surprise stays away while a problem is showing or was just reported, while a task is
// in progress and while an update is being checked, downloaded or applied, and shows when all is calm.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const root = path.resolve(import.meta.dirname, '..');
let pw; for (const n of ['playwright', 'playwright-core']) { try { pw = require(n); break; } catch { /* next */ } }

test('quiet times keep the surprise away; a calm app shows it', { skip: !pw, timeout: 60000 }, async () => {
  const b = await pw.chromium.launch();
  try {
    const p = await b.newPage();
    await p.setContent('<!doctype html><html><body><main id="m"></main></body></html>');
    await p.evaluate(() => {
      window.__upd = 'idle'; window.__notes = [];
      window.MVLIcon = { html: () => '×' };
      window.mvlDimsum = { pick: async () => ({ en: 'Har gow', zhHant: '蝦餃', altEn: 'Shrimp dumplings', dataUrl: 'data:image/png;base64,iVBORw0KGgo=' }) };
      window.mvlUpdates = { state: async () => ({ state: window.__upd }) };
      window.MVLNotify = { list: () => window.__notes };
    });
    await p.addScriptTag({ content: fs.readFileSync(path.join(root, 'companion/renderer/shared/dimsum.js'), 'utf8') });
    const why = () => p.evaluate(() => window.MVLDimsum.blocker());
    assert.equal(await why(), '');
    await p.evaluate(() => { document.getElementById('m').innerHTML = '<p role="alert">The build failed</p>'; });
    assert.equal(await why(), 'a problem is showing');
    await p.evaluate(() => { document.getElementById('m').innerHTML = ''; window.__notes = [{ kind: 'error', at: new Date().toISOString() }]; });
    assert.equal(await why(), 'a problem is showing');
    await p.evaluate(() => { window.__notes = [{ kind: 'error', at: new Date(Date.now() - 3600000).toISOString() }]; });
    assert.equal(await why(), '', 'an old problem no longer counts');
    await p.evaluate(() => { document.getElementById('m').innerHTML = '<section aria-busy="true">Creating proof-1</section>'; });
    assert.equal(await why(), 'a task is in progress');
    await p.evaluate(() => { document.getElementById('m').innerHTML = '<progress></progress>'; });
    assert.equal(await why(), 'a task is in progress');
    await p.evaluate(() => { document.getElementById('m').innerHTML = ''; });
    for (const st of ['checking', 'downloading', 'ready', 'restarting']) { await p.evaluate((s) => { window.__upd = s; }, st); assert.equal(await why(), 'an update is in progress', st); }
    await p.evaluate(() => { window.__upd = 'none'; });
    assert.equal(await p.evaluate(() => window.MVLDimsum.tryDraw()), true);
    await p.locator('.dimsum-card', { hasText: 'Har gow' }).waitFor();
    await p.evaluate(() => { document.querySelector('.dimsum-card').remove(); window.__upd = 'downloading'; });
    assert.equal(await p.evaluate(() => window.MVLDimsum.tryDraw()), false);
    assert.equal(await p.locator('.dimsum-card').count(), 0);
  } finally { await b.close(); }
});
