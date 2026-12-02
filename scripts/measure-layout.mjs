/** Measure generated documentation pages in an isolated browser with no external requests.
 * Usage: node scripts/measure-layout.mjs OUTPUT_DIRECTORY [settings.html ...]
 * Set BROWSER_EXECUTABLE to a local Chromium browser. Output must be a new directory.
 */
import { chromium } from 'playwright-core';
import { createHash } from 'node:crypto';
import { mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../site/dist/', import.meta.url));
const [output, ...selected] = process.argv.slice(2);
if (!output) throw new Error('An unused output directory is required');
const files = await readdir(root, { recursive: true, withFileTypes: true });
const assets = new Map();
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
for (const file of files.filter(entry => entry.isFile())) {
  const name = path.relative(root, path.join(file.parentPath, file.name)).split(path.sep).join('/');
  assets.set(name, await readFile(path.join(root, name)));
}
const pages = selected.length ? selected : [...assets.keys()].filter(name => name.endsWith('.html')).sort();
if (!pages.length || pages.some(name => !assets.has(name) || !name.endsWith('.html'))) throw new Error('Missing built page');
await mkdir(output);
const manifest = Object.fromEntries([...assets.keys()].sort().map(name => [name, hash(assets.get(name))]));
const source = execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
await writeFile(path.join(output, 'build.json'), JSON.stringify({ source, manifest, pages }, null, 2));
const origin = 'http://layout.invalid';
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.png': 'image/png' };
const browser = await chromium.launch({ executablePath: process.env.BROWSER_EXECUTABLE, headless: true });
let findings = 0;
try {
  for (const width of [320, 1440]) for (const scale of [1, 1.25, 1.5, 2]) {
    const context = await browser.newContext({ viewport: { width, height: 900 }, deviceScaleFactor: scale, reducedMotion: 'reduce', serviceWorkers: 'block' });
    await context.route('**/*', route => {
      const url = new URL(route.request().url());
      const name = decodeURIComponent(url.pathname.slice(1));
      return url.origin === origin && assets.has(name)
        ? route.fulfill({ body: assets.get(name), contentType: mime[path.extname(name)] || 'application/octet-stream' })
        : route.abort();
    });
    const page = await context.newPage();
    for (const name of pages) {
      await page.goto(origin + '/' + name);
      for (const theme of ['light', 'dark']) for (const language of ['en', 'yue', 'bi']) {
        await page.emulateMedia({ colorScheme: theme });
        await page.evaluate(mode => window.MVLI18n.setMode(mode), language);
        await page.waitForFunction(([mode, color]) => window.MVLI18n.mode() === mode && document.documentElement.dataset.theme === color, [language, theme]);
        await page.evaluate(async () => { await document.fonts.ready; await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))); });
        const measured = await page.evaluate(() => {
          const main = document.querySelector('main');
          if (!main || main.getBoundingClientRect().width < 1) throw new Error('Main region unavailable');
          const bounds = main.getBoundingClientRect().toJSON();
          const css = getComputedStyle(main);
          return { viewport: innerWidth, scale: devicePixelRatio, documentWidth: document.documentElement.scrollWidth,
            main: { bounds, display: css.display, overflowX: css.overflowX, fontSize: css.fontSize },
            language: window.MVLI18n.mode(), theme: document.documentElement.dataset.theme };
        });
        if (measured.viewport !== width || measured.scale !== scale) throw new Error('Viewport emulation mismatch');
        const filename = [encodeURIComponent(name), width, scale, theme, language].join('-');
        const image = await page.screenshot({ path: path.join(output, filename + '.png'), animations: 'disabled' });
        const overflow = measured.documentWidth > width + 1 || measured.main.bounds.right > width + 1 || measured.main.bounds.left < -1;
        findings += Number(overflow);
        await writeFile(path.join(output, filename + '.json'), JSON.stringify({ source, name, route: 'isolated-headless-chromium', browser: browser.version(), screenshotSha256: hash(image), pageSha256: manifest[name], measured, overflow }, null, 2));
      }
    }
    await context.close();
  }
} finally { await browser.close(); }
console.log('Measured ' + pages.length * 48 + ' states; horizontal overflow in ' + findings);
process.exitCode = findings ? 1 : 0;
