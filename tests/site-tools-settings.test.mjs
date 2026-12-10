// The site's Tools page also carries settings history, scheduled settings, the app name and the logo,
// and each one opens in a browser without errors and says which part needs the desktop app.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let playwright;
for (const name of ['playwright', 'playwright-core']) { try { playwright = require(name); break; } catch { /* next */ } }

test('settings history, scheduled settings, app name and logo on the site', { skip: !playwright || !fs.existsSync(path.join(root, 'site/dist/tools.html')), timeout: 120000 }, async () => {
  const dist = path.join(root, 'site/dist');
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml' };
  const site = http.createServer((q, r) => { const f = path.join(dist, decodeURIComponent(q.url.split('?')[0])); if (!f.startsWith(dist) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r); });
  await new Promise((res) => site.listen(0, '127.0.0.1', res));
  const browser = await playwright.chromium.launch();
  try {
    const p = await browser.newPage({ viewport: { width: 390, height: 844 } });
    const errors = []; p.on('pageerror', (e) => errors.push(String(e)));
    await p.goto(`http://127.0.0.1:${site.address().port}/tools.html`);
    await p.waitForFunction(() => window.MVLTools && ['settings-history', 'personal-schedule', 'personal-name', 'personal-logo'].every((id) => window.MVLTools.list().some((t) => t.id === id)), null, { timeout: 30000 });
    const panel = p.locator('[data-site-tools-panel]');
    await p.evaluate(() => window.MVLTools.open('personal-schedule'));
    await panel.getByText('Change theme, language and more on a weekly schedule.').waitFor();
    assert.match(await p.content(), /desktop app only/, 'HTTPS and Home Assistant sources say they need the desktop app');
    await p.evaluate(() => window.MVLTools.open('settings-history'));
    await panel.getByText('Every settings change with undo, redo, restore and export').waitFor();
    await p.evaluate(() => window.MVLTools.open('personal-name'));
    await panel.getByText('Rename what the app calls itself on screen.').waitFor();
    await p.evaluate(() => window.MVLTools.open('personal-logo'));
    await panel.getByText(/never changes the app's/).waitFor();
    const wide = await p.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
    assert.equal(wide, true, 'fits 390 px');
    assert.deepEqual(errors, []);
  } finally { await browser.close(); site.close(); }
});
