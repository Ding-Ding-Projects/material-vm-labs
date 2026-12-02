import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium } from 'playwright-core';

const root = path.resolve('site/dist');
const server = createServer(async (req, res) => {
  const pathname = new URL(req.url, 'http://localhost').pathname;
  const file = path.resolve(root, '.' + (pathname === '/' ? '/index.html' : pathname));
  if (!file.startsWith(root + path.sep)) { res.writeHead(403).end(); return; }
  try {
    const mime = { '.html': 'text/html', '.js': 'application/javascript', '.css': 'text/css' };
    res.setHeader('Content-Type', mime[path.extname(file)] || 'application/octet-stream');
    res.end(await readFile(file));
  } catch { res.writeHead(404).end(); }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
let browser;
try {
  browser = await chromium.launch(process.env.BROWSER_EXECUTABLE ? { executablePath: process.env.BROWSER_EXECUTABLE } : {});
  const page = await browser.newPage();
  await page.goto('http://127.0.0.1:' + server.address().port);
  await page.locator('.regex-toggle').click();
  await page.locator('[data-doc-workbench]').click();
  await page.locator('#rxw-pat').fill('install');
  await page.locator('[data-act=apply]').click();
  await page.locator('#search-results .result').first().waitFor();
  assert.equal(await page.locator('#q').inputValue(), 'install');
  await page.locator('#q').fill('[');
  await page.waitForFunction(() => document.querySelector('.regex-status').classList.contains('bad'));
  await page.keyboard.press('Control+Shift+f');
  await page.locator('[data-palette-workbench]').click();
  assert.equal(await page.locator('#rxw-pat').inputValue(), '');
  await page.locator('#rxw-pat').fill('settings');
  await page.locator('[data-act=apply]').click();
  await page.locator('#palette-list [role=option]').first().waitFor();
  assert.equal(await page.locator('#q').inputValue(), '[');
  await page.locator('.palette-close').click();
  await page.evaluate(() => { window.MVL_INDEX.sections[0].text = 'a'.repeat(18000) + '!'; });
  await page.locator('#q').fill('(a+)+$');
  await page.waitForFunction(() => document.querySelector('.regex-status').textContent.includes('Stopped after'));
  await page.locator('#q').fill('install');
  await page.locator('#search-results .result').first().waitFor();
  console.log('Public workbench apply, independent sessions, validation, timeout and recovery passed.');
} finally {
  if (browser) await browser.close();
  server.closeAllConnections();
  await new Promise(resolve => server.close(resolve));
}
