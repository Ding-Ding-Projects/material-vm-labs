import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {fileURLToPath, pathToFileURL} from 'node:url';
import {chromium} from 'playwright-core';

const dist = fileURLToPath(new URL('../site/dist/', import.meta.url));
const destination = process.argv[2];
if (!destination) throw new Error('Supply a new output .webm path for the documentation walkthrough.');
const scratch = await fs.mkdtemp(path.join(os.tmpdir(), 'mvl-video-'));
const size = {width: 1280, height: 800};
const browser = await chromium.launch({headless:true, executablePath:process.env.CHROMIUM_EXECUTABLE_PATH});
try {
  const context = await browser.newContext({viewport:size, recordVideo:{dir:scratch, size}, permissions:[], serviceWorkers:'block'});
  await context.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.protocol !== 'file:') return route.abort();
    const relative = path.relative(dist, fileURLToPath(url));
    return relative.startsWith('..') || path.isAbsolute(relative) ? route.abort() : route.continue();
  });
  const page = await context.newPage();
  const video = page.video();
  await page.goto(pathToFileURL(path.join(dist,'index.html')).href);
  assert.match(await page.title(), /Material VM Labs/);
  await page.waitForTimeout(1200);
  await page.locator('.tabs a[href="guides.html"]').click();
  await page.getByRole('link',{name:'Receipt flow',exact:true}).click();
  await page.waitForTimeout(1200);
  await page.locator('[data-flow="play"]').click();
  await page.locator('.flow-stage:last-child.active').waitFor({timeout:30000});
  await page.locator('.flow-stage:last-child').scrollIntoViewIfNeeded();
  assert.equal(context.pages().length,1);
  await page.waitForTimeout(1500);
  await context.close();
  await fs.copyFile(await video.path(),destination,fs.constants.COPYFILE_EXCL);
} finally {
  await browser.close();
  await fs.rm(scratch,{recursive:true,force:true});
}
