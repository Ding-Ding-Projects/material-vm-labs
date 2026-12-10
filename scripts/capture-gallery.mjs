#!/usr/bin/env node
// Captures gallery screenshots of the web app builder from the renderer source in headless Chromium,
// with stand-in bridges and sample projects (not the packaged app and not a live host), and writes
// provenance.json beside them: the source commit, capture time, viewport, scale, theme and method.
// Usage: node scripts/capture-gallery.mjs <output folder>
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { pathToFileURL, fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = process.argv[2]; if (!out) { console.error('usage: node scripts/capture-gallery.mjs <output folder>'); process.exit(2); }
let pw; for (const n of ['playwright', 'playwright-core']) { try { pw = require(n); break; } catch { /* next */ } }
if (!pw) { console.error('Playwright is not installed; run npm install first.'); process.exit(1); }
const commit = execFileSync('git', ['-C', root, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
if (execFileSync('git', ['-C', root, 'status', '--porcelain', '--untracked-files=no'], { encoding: 'utf8' }).trim()) { console.error('Commit first: captures are bound to a clean source commit.'); process.exit(1); }
const testSrc = fs.readFileSync(path.join(root, 'tests/api-running-machine-ui.test.mjs'), 'utf8');
const MOCK = testSrc.slice(testSrc.indexOf('const MOCK = `') + 14, testSrc.indexOf('`;', testSrc.indexOf('const MOCK = `')));
fs.mkdirSync(out, { recursive: true });
const shots = [];
const browser = await pw.chromium.launch();
async function page(width, height, dark) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, colorScheme: dark ? 'dark' : 'light' });
  const p = await ctx.newPage();
  await p.addInitScript({ content: MOCK + (dark ? "try{localStorage.setItem('mvl-theme','\"dark\"')}catch{}" : '') });
  await p.goto(pathToFileURL(path.join(root, 'companion/renderer/manager/index.html')).href);
  await p.waitForFunction(() => window.MVLTools && window.MVLTools.list().some((t) => t.id === 'web-app-builder'));
  if (dark) await p.evaluate(() => window.MVL && window.MVL.setTheme && window.MVL.setTheme('dark'));
  await p.evaluate(() => window.MVLTools.open('web-app-builder'));
  await p.locator('.wbs-layer').first().waitFor();
  return { p, ctx };
}
async function shot(p, name, alt, caption, meta) {
  const file = name + '.png'; await p.waitForTimeout(500);
  // Wait for passing notifications to leave so they do not cover the subject.
  await p.waitForFunction(() => !document.querySelector('.toast, .mvl-toast, [class*="toast"]:not(.wbs-root *)') || [...document.querySelectorAll('.toast, .mvl-toast, [class*="toast"]')].every((t) => !t.offsetParent), null, { timeout: 15000 }).catch(() => {}); await p.screenshot({ path: path.join(out, file) });
  const vp = p.viewportSize(); shots.push({ file, alt, caption, width: vp.width * 2, height: vp.height * 2, theme: meta.theme, viewport: `${vp.width} × ${vp.height}`, scale: 2 });
}
{ const { p, ctx } = await page(1440, 1000, false);
  await p.locator('.wbs-layer', { hasText: 'Hero' }).click();
  await p.evaluate(() => { for (const el of document.querySelectorAll('.tools-body, .tools-panel, dialog.tools-host *')) if (el.scrollTop) el.scrollTop = 0; });
  await shot(p, 'web-builder-studio', 'Web app builder studio: element list and layers on the left, a landing page with its hero selected on the canvas, and the inspector with the Content group on the right.', 'The studio with the sample landing page and its hero selected.', { theme: 'light' });
  await p.locator('[data-a="savever"]').click(); await p.locator('[data-x="vmsg"]').fill('First version'); await p.locator('[data-a="savever-go"]').click();
  await p.locator('[data-igroup="Content"]').click(); const tf = p.locator('input[data-path="props.title"]'); await tf.fill('A new hero'); await tf.dispatchEvent('change');
  await p.locator('[data-a="versions"]').click(); await p.waitForFunction(() => /A new hero/.test(document.querySelector('[data-x="fb"]')?.contentDocument?.body?.textContent || ''));
  await shot(p, 'web-builder-compare', 'Versions dialog comparing version 1 with the working copy side by side; the right preview shows the changed hero title.', 'Two versions compared side by side, with the element change list below.', { theme: 'light' });
  await p.locator('[data-a="close"]').click(); await p.locator('[data-a="manager"]').click(); await p.locator('.wbs-mcard').first().waitFor();
  await shot(p, 'web-builder-projects', 'All projects dialog with a project card showing a live preview of its home page, its versions and actions.', 'The project manager with a live preview of the project.', { theme: 'light' });
  await ctx.close(); }
{ const { p, ctx } = await page(390, 844, false);
  await shot(p, 'web-builder-phone', 'Web app builder at a 390-pixel-wide window: the toolbar and element list stack in one column.', 'The studio in a 390-pixel-wide window.', { theme: 'light' }); await ctx.close(); }
{ const { p, ctx } = await page(1440, 1000, true);
  await shot(p, 'web-builder-dark', 'Web app builder studio in the dark theme with the sample landing page on the canvas.', 'The studio in the dark theme.', { theme: 'dark' }); await ctx.close(); }
await browser.close();
const provenance = { commit, capturedAt: new Date().toISOString(), method: 'Renderer source in headless Chromium (Playwright) with stand-in bridges and sample projects; not the packaged app and not a live host.', shots };
fs.writeFileSync(path.join(out, 'provenance.json'), JSON.stringify(provenance, null, 2) + '\n');
console.log(`Captured ${shots.length} images at ${commit}.`);
