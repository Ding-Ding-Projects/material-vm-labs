// The documentation reader, the changelog and the settings history fold their search row into a
// round Show search button, like Receipts and Runners, remember the choice and say when a search
// is still narrowing the list. Run: node --test tests/collapsible-search.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
let playwright;
for (const name of ['playwright', 'playwright-core']) { try { playwright = require(name); break; } catch { /* next */ } }

test('each search uses the shared hideable search with its own remembered id', () => {
  for (const [f, id] of [['companion/renderer/shared/docs-reader.js', 'docs-search'], ['companion/renderer/shared/tools/manager-p1-changelog.js', 'changelog-search'], ['companion/renderer/shared/tools/manager-p1-history.js', 'history-search']]) {
    assert.match(read(f), new RegExp(`hideableSearch\\(\\{ id: '${id}', search \\}\\)`), f);
    assert.match(read(f), /else \w+\.(append|replaceWith)\(search\.el\)/, f + ' keeps a plain search where the panel helper is not loaded');
  }
  assert.match(read('companion/renderer/shared/panels.css'), /\.hs-host \{ display: flex;/);
});

const DOCS = `(function(){const ok=(d)=>Promise.resolve(d);
window.mvlDocs={load:()=>ok({version:'0.1.0',docs:[{id:'a',title:'Create a lab machine',category:'Getting started',categoryKey:'start',summary:'Make one',html:'<p>Make one</p>',text:'Make one'},{id:'b',title:'Runners',category:'Runners',categoryKey:'run',summary:'Host one',html:'<p>Host one</p>',text:'Host one'}]}),openExternal:()=>ok(true),settings:()=>ok({}),setSettings:(p)=>ok(p)};
try{localStorage.setItem('mvl.onboarding.docs','{"v":1,"done":true,"step":0,"results":{},"data":{}}')}catch{}})();`;

test('the documentation reader search folds, says it is on, and comes back', { skip: !playwright, timeout: 120000 }, async () => {
  const browser = await playwright.chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    const errors = []; page.on('pageerror', (e) => errors.push(String(e)));
    await page.addInitScript(DOCS);
    await page.goto(pathToFileURL(path.join(root, 'companion/renderer/docs/index.html')).href);
    await page.waitForFunction(() => !!document.querySelector('.reader .hs-host .mvl-hsearch input[type=search]'), null, { timeout: 30000 });
    await page.evaluate(() => document.querySelector('.onb [data-later]')?.click());
    await page.fill('.reader .mvl-hsearch input[type=search]', 'runner');
    await page.click('.reader .hs-hide');
    const r = await page.evaluate(() => ({ hidden: document.querySelector('.reader .mvl-hsearch').hidden, focus: document.activeElement.matches('.reader .hs-show'),
      on: document.querySelector('.reader .hs-on').textContent, saved: localStorage.getItem('mvl.collapse.docs-search') }));
    assert.deepEqual(r, { hidden: true, focus: true, on: 'Search on: "runner"', saved: '{"collapsed":true}' });
    await page.click('.reader .hs-show');
    assert.equal(await page.evaluate(() => [document.querySelector('.reader .mvl-hsearch').hidden, document.activeElement.type].join()), 'false,search');
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
