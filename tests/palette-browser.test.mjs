import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const root = fileURLToPath(new URL('../site/dist/', import.meta.url));
const executable = process.env.MVL_BROWSER_PATH || [chromium.executablePath(),
  path.join(process.env['ProgramFiles(x86)'] || '', 'Microsoft/Edge/Application/msedge.exe')
].find(p => existsSync(p));
test('keyboard palette filters actual destinations independently and activates its selected result', {
  skip: !executable || !existsSync(path.join(root, 'index.html')) ? 'Build the documentation and set MVL_BROWSER_PATH to run the isolated browser check' : false
}, async () => {
  const browser = await chromium.launch({executablePath: executable, headless: true});
  try {
    const page = await browser.newPage();
    await page.route('**/*', async route => {
      const url = new URL(route.request().url());
      if (url.origin !== 'http://palette.test') return route.abort();
      const pathname = url.pathname === '/' ? '/index.html' : url.pathname;
      const file = path.resolve(root, '.' + pathname);
      if (!file.startsWith(root)) return route.abort();
      const contentType = {'.html':'text/html', '.js':'text/javascript', '.css':'text/css'}[path.extname(file)];
      try { await route.fulfill({body: await readFile(file), contentType}); }
      catch { await route.fulfill({status: 404, body: ''}); }
    });
    await page.goto('http://palette.test/');
    await page.keyboard.press('Control+Shift+F');
    const dialog = page.locator('.palette[open]');
    const input = dialog.locator('[role=combobox]');
    assert.ok(await input.evaluate(el => document.activeElement === el));
    await dialog.locator('[data-palette-regex]').click();
    await input.fill('^(');
    await dialog.locator('[data-palette-status]:not(:empty)').waitFor();
    await input.fill('settings');
    await dialog.locator('[role=option]').first().waitFor();
    await page.keyboard.press('ArrowDown');
    assert.equal(await input.getAttribute('aria-activedescendant'), 'po-1');
    assert.equal(await page.locator('.regex-toggle').getAttribute('aria-pressed'), 'false');
    await input.fill('open every tab');
    await dialog.locator('[role=option]').filter({hasText:'Open every tab'}).waitFor();
    await page.keyboard.press('Enter');
    assert.ok(await dialog.isVisible());
    await page.keyboard.press('Escape');
    assert.equal(await dialog.count(), 0);
  } finally { await browser.close(); }
});
