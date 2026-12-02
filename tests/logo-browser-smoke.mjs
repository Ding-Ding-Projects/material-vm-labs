import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright-core';

const dir = path.resolve('site/dist');
const server = http.createServer(async (request, response) => {
  const file = path.resolve(dir, '.' + new URL(request.url, 'http://localhost').pathname);
  if (!file.startsWith(dir + path.sep)) { response.writeHead(404).end(); return; }
  try {
    const body = await readFile(file);
    const type = { '.js': 'text/javascript', '.html': 'text/html', '.css': 'text/css' }[path.extname(file)];
    response.writeHead(200, { 'Content-Type': type || 'application/octet-stream' }).end(body);
  } catch { response.writeHead(404).end(); }
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
let browser;
try {
  browser = await chromium.launch({channel:'msedge',headless:true});
  const page = await browser.newPage();
  const origin = 'http://127.0.0.1:' + server.address().port;
  const visit = () => page.goto(origin + '/settings.html');
  await visit();
  const input = page.locator('[data-pl-file]');
  const png = await page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 31; canvas.height = 17;
    canvas.getContext('2d').fillRect(2, 2, 4, 4);
    return canvas.toDataURL().split(',')[1];
  });
  await input.setInputFiles({ name: 'mark.png', mimeType: 'image/png', buffer: Buffer.from(png,'base64') });
  await page.waitForFunction(() => document.querySelector('[data-pl-status]').textContent.startsWith('Previewing'));
  await page.locator('[data-pl-apply]').click();
  assert.equal(await page.locator('.topbar [data-app-logo] img').count(),1);
  await page.goto(origin + '/overview.html');
  await page.locator('.topbar [data-app-logo] img').waitFor();
  await visit();
  await page.locator('.topbar [data-app-logo] img').waitFor();
  await input.setInputFiles({name:'mark.png',mimeType:'image/png',buffer:Buffer.from('invalid')});
  await page.waitForFunction(() => document.querySelector('[data-pl-status]').textContent.startsWith('Not used:'));
  assert.equal(await page.locator('.topbar [data-app-logo] img').count(),1);
  await page.locator('[data-pl-reset]').click();
  assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('mvl-logo'))), {kind:'preset',id:'shipped'});
  await page.evaluate(() => localStorage.setItem('mvl-logo',JSON.stringify({kind:'custom',variants:{16:'data:image/png;base64,AA=='}})));
  await page.reload();
  await page.waitForFunction(() => !localStorage.getItem('mvl-logo'));
  assert.equal(await page.locator('.topbar [data-app-logo] img').count(),0);
  for (const companion of ['manager','build','docs']) {
    await page.goto(pathToFileURL(path.resolve('companion/renderer', companion, 'index.html')).href);
    await page.waitForFunction(() => window.MVLPersonal?.logo);
    await page.evaluate(() => document.body.append(window.MVLPersonal.logo.control()));
    await page.locator('[data-pl-file]').last().setInputFiles({ name: 'mark.png', mimeType: 'image/png', buffer: Buffer.from(png,'base64') });
    await page.waitForFunction(() => [...document.querySelectorAll('[data-pl-status]')].some(el => /^(Previewing|Not used:|Conversion failed:)/.test(el.textContent)), null, { timeout: 12000 });
    assert.match(await page.locator('[data-pl-status]').last().textContent(), /^Previewing/);
    await page.locator('[data-pl-apply]').last().evaluate(button => button.click());
    assert.equal(await page.locator('.rail [data-app-logo] img').count(),1);
  }
  console.log('PASS: local conversion, live brand, navigation, invalid replacement, reset and corrupt storage');
} finally { await browser?.close(); server.close(); }
