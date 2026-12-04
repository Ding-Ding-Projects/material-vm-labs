// The six spots on design/canvases/10-soft-glass/UglyFixes.dc.html: the Settings section list, the
// hideable page search, status chips and the Receipts toolbar, wizard steps, the first-run welcome
// tiles and the Settings swatches, credential disclosure and empty cards.
// Static checks of icons and Cantonese, then a browser check with mocked bridges.
// Run: node --test tests/ugly-fixes.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import fs from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
let playwright;
for (const name of ['playwright', 'playwright-core']) {
  try { playwright = require(name); break; } catch { /* try the other supported distribution */ }
}

test('every icon the six fixes draw is in the bundled font', () => {
  const have = new Set(JSON.parse(read('companion/renderer/shared/fonts/material-symbols-rounded.json')).icons);
  const app = read('companion/renderer/manager/app.js'), runner = read('companion/renderer/manager/runner.js'), dc = read('companion/renderer/manager/dc-wizard.js');
  const names = new Set([
    ...[...app.matchAll(/data-sec-icon="([a-z0-9_]+)"/g)].map((m) => m[1]),
    ...[...(runner.match(/STEP_ICON = \[([^\]]+)\]/) || ['', ''])[1].matchAll(/'([a-z0-9_]+)'/g)].map((m) => m[1]),
    ...[...(dc.match(/STEP_ICON = \{([^}]+)\}/) || ['', ''])[1].matchAll(/'([a-z0-9_]+)'/g)].map((m) => m[1]),
    ...['companion/renderer/build/app.js', 'companion/renderer/docs/app.js', 'companion/renderer/manager/app.js'].flatMap((f) => [...read(f).matchAll(/onb-ticon t\d">' \+ window\.MVLIcon\.html\('([a-z0-9_]+)'/g)].map((m) => m[1])),
    ...[...read('companion/renderer/shared/tools/personal-school.js').matchAll(/IC\('([a-z0-9_]+)'/g)].map((m) => m[1]),
    'storage', 'tune', 'unfold_less', 'search', 'sync', 'verified_user', 'progress_activity', 'lock', 'warning', 'check_circle', 'receipt_long', 'folder_open', 'refresh', 'check'
  ]);
  assert.ok(names.size >= 40, 'found the icon names (' + names.size + ')');
  for (const n of names) assert.ok(have.has(n), `${n} is in the subset font`);
});

test('the welcome tiles of all three apps are icon tiles, not digits', () => {
  for (const f of ['companion/renderer/build/app.js', 'companion/renderer/docs/app.js', 'companion/renderer/manager/app.js']) {
    assert.equal([...read(f).matchAll(/class="onb-ticon t\d"/g)].length, 3, f);
  }
  assert.doesNotMatch(read('companion/renderer/shared/polish.css'), /counter\(onbt\)/, 'no digit counter is drawn in front of a tile');
  assert.match(read('companion/renderer/shared/onboarding.css'), /\.onb \.onb-card \{[^}]*min-height: 0;[^}]*align-self: start;/, 'the card sizes to its content');
});

test('new wording has Cantonese', () => {
  global.window = {};
  vm.runInThisContext(read('companion/renderer/shared/i18n-zh-hk.js'));
  const { phrases, rules } = window.MVLI18nZhHK;
  const zh = (s) => phrases[s] || rules.map(([re, f]) => { const m = re.exec(s); return m ? f(m, (x) => phrases[x] || x) : null; }).find(Boolean);
  for (const s of ['Hide search', 'Show search', 'Search on: "golden"', 'Signed in to GitHub as', 'Signed in to GitHub', 'Not signed in to GitHub',
    'Run gh auth login, then check again.', 'GitHub sign-in could not be checked', 'gh gave no reason.', 'Checking GitHub sign-in', 'Reading receipts',
    '0 receipts', '1 receipt', '2 of 5 receipts', 'Stored in C:\\runs', 'Runs folder', 'Open the runs folder', 'Refresh receipts', 'Runner setup progress',
    'Step 1 of 4: Repository, done', 'Step 2 of 4: Machine', 'Settings sections', 'Lagoon', 'Chosen: Lagoon']) {
    assert.ok(zh(s), `Cantonese for "${s}"`);
  }
  assert.match(zh('Step 1 of 4: Repository, done'), /做完/);
  assert.match(zh('2 of 5 receipts'), /收據/);
  assert.match(read('companion/renderer/shared/tools/personal-zh-hk.js'), /'Name and unlock credential': '/);
  delete global.window;
});

const MOCK = `(function(){const ok=(d)=>Promise.resolve(d);window.__gh={ok:false,error:'Sign in to GitHub with gh auth login first.'};
window.mvl={settings:()=>ok({stateRoot:'',theme:'light',reduceMotion:false,repo:'bundled'}),setSettings:(p)=>ok(p),recovered:()=>ok([]),dismissRecovered:()=>ok(true),cancel:()=>ok(true),
receipts:()=>ok({receipts:[{runId:'r1',repository:'example-user/app',commit:'abc1234def',verdict:'passed',entrypoints:[],machine:{name:'w1'}},{runId:'r2',repository:'example-user/other',commit:'99aa',verdict:'failed',entrypoints:[]}],dir:'C:\\\\runs'}),
metas:()=>ok({}),mediaInfo:()=>ok({dir:'',receipts:[],files:[]}),copy:()=>ok(true),openFolder:()=>ok(true),onLine:()=>{},ghStatus:()=>ok(window.__gh),runnerLive:()=>ok({}),ghRepos:()=>ok({ok:true,repos:[]}),onRunnerStep:()=>{},
run:(op)=>{if(op==='ls')return ok({ok:true,data:[]});return ok({ok:true,data:{}})}};
window.mvlDocs={load:()=>ok({version:'0.1.0',docs:[]}),openExternal:()=>ok(true)};
window.mvlBuild={info:()=>ok({repo:'',running:null}),start:()=>ok({ok:true}),cancel:()=>ok(true),openFolder:()=>ok(true),onLine:()=>{},onState:()=>{}};
for(const k of ['manager'])try{localStorage.setItem('mvl.onboarding.'+k,'{"v":1,"done":true,"step":0,"results":{},"data":{}}')}catch{}
})();`;

test('the six fixes behave as the board shows, with real data only', { skip: !playwright, timeout: 120000 }, async () => {
  const browser = await playwright.chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    const errors = []; page.on('pageerror', (e) => errors.push(String(e)));
    await page.addInitScript(MOCK);
    await page.goto(pathToFileURL(path.join(root, 'companion/renderer/manager/index.html')).href);
    await page.waitForFunction(() => !!document.querySelector('#tab-settings'));
    await page.evaluate(() => { document.querySelector('.onb [data-later]')?.click(); document.querySelector('#tab-settings').click(); });

    // 1. Settings index: an icon per entry, one current entry, a click moves it; arrow keys move focus.
    await page.waitForFunction(() => document.querySelectorAll('.set-index button .ms').length > 8);
    const idx = await page.evaluate(() => { const bs = [...document.querySelectorAll('.set-index button')];
      return { n: bs.length, icons: bs.every((b) => b.querySelector('.ms[aria-hidden="true"]')), cur: bs.filter((b) => b.getAttribute('aria-current') === 'true').length, first: bs[0].textContent }; });
    assert.equal(idx.icons, true); assert.equal(idx.cur, 1); assert.equal(idx.first, 'State');
    await page.click('.set-index button:nth-child(4)');
    assert.equal(await page.evaluate(() => document.querySelector('.set-index [aria-current="true"]').textContent), 'Language', 'a click makes that entry current');
    await page.focus('.set-index button:nth-child(4)'); await page.keyboard.press('ArrowDown');
    assert.equal(await page.evaluate(() => document.activeElement === document.querySelector('.set-index button:nth-child(5)')), true);

    // 6. Empty cards are not shown or listed; swatches are named buttons with one pressed and a check.
    const cards = await page.evaluate(() => ({ empty: [...document.querySelectorAll('.set-cards > section')].filter((s) => !s.hidden && !s.children.length && !s.textContent.trim()).length,
      sw: [...document.querySelectorAll('.set-cards .swatch')].map((b) => [b.getAttribute('aria-label'), b.getAttribute('aria-pressed'), !!b.querySelector('.sw-check')]),
      name: document.querySelector('.set-cards .swatch-name').textContent, sum: !!document.querySelector('.personal-more > summary .ms[data-icon="key"]') }));
    assert.equal(cards.empty, 0);
    assert.ok(cards.sw.length >= 5 && cards.sw.every(([l, , c]) => l && c));
    assert.equal(cards.sw.filter(([, p]) => p === 'true').length, 1);
    assert.equal(cards.name, 'Chosen: ' + cards.sw.find(([, p]) => p === 'true')[0]);

    // 2. Receipts: the text toggle is gone; the field hides from its own icon button and comes back from the header.
    await page.evaluate(() => document.querySelector('#tab-receipts').click());
    await page.waitForFunction(() => /receipts/.test(document.querySelector('#rCount').textContent) && !/Reading/.test(document.querySelector('#rCount').textContent));
    assert.equal(await page.evaluate(() => document.querySelectorAll('#panel-receipts .ctoggle').length), 0);
    assert.equal(await page.textContent('#rCount'), '2 receipts', 'the toolbar count is the real number of receipts');
    assert.equal(await page.getAttribute('#rRefresh', 'aria-label'), 'Refresh receipts');
    await page.fill('#panel-receipts .phead input[type=search]', 'other');
    await page.waitForFunction(() => document.querySelector('#rCount').textContent === '1 of 2 receipts');
    await page.click('#panel-receipts .hs-hide');
    const hidden = await page.evaluate(() => ({ field: document.querySelector('#panel-receipts .mvl-hsearch').hidden, show: document.activeElement.matches('#panel-receipts .hs-show'),
      on: document.querySelector('#panel-receipts .hs-on').textContent, saved: localStorage.getItem('mvl.collapse.receipts-search') }));
    assert.deepEqual(hidden, { field: true, show: true, on: 'Search on: "other"', saved: '{"collapsed":true}' });
    await page.evaluate(() => document.body.focus()); await page.keyboard.press('/');
    assert.equal(await page.evaluate(() => [document.querySelector('#panel-receipts .mvl-hsearch').hidden, document.activeElement.type].join()), 'false,search', '/ shows and focuses the search');

    // 3 and 4. Runners: a chip that states a whole fact; steps with icons and a progress bar.
    await page.evaluate(() => document.querySelector('#tab-runner').click());
    await page.waitForFunction(() => /Not signed in to GitHub/.test(document.querySelector('#ghChip').textContent));
    assert.doesNotMatch(await page.textContent('#ghChip'), /·\s*$/);
    assert.equal(await page.textContent('#ghWhy'), 'Run gh auth login, then check again.');
    await page.evaluate(() => { window.__gh = { ok: true, login: '' }; document.querySelector('#ghRecheck').click(); });
    await page.waitForFunction(() => document.querySelector('#ghChip').classList.contains('ok'));
    assert.equal(await page.textContent('#ghChip'), 'Signed in to GitHub', 'no login is invented when gh gives none');
    const steps = await page.evaluate(() => [...document.querySelectorAll('.gh-tab')].map((t) => [t.textContent, t.getAttribute('aria-label'), t.querySelector('.ms').dataset.icon]));
    assert.deepEqual(steps.map((s) => s[0]), ['Repository', 'Machine', 'Name and labels', 'Host it']);
    assert.deepEqual(steps.map((s) => s[2]), ['book', 'computer', 'label', 'rocket_launch']);
    assert.equal(steps[0][1], 'Step 1 of 4: Repository');
    assert.equal(await page.getAttribute('.gh-pbar', 'aria-valuetext'), 'Step 1 of 4');
    assert.deepEqual(errors.filter((e) => !/docs-reader/.test(e)), []);
  } finally { await browser.close(); }
});

test('the build app welcome card sizes to its content with Back and Next right under it', { skip: !playwright, timeout: 60000 }, async () => {
  const browser = await playwright.chromium.launch();
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
    await page.addInitScript(MOCK);
    await page.goto(pathToFileURL(path.join(root, 'companion/renderer/build/index.html')).href);
    await page.waitForSelector('.onb .onb-ticon');
    const m = await page.evaluate(() => { const c = document.querySelector('.onb-card').getBoundingClientRect(), t = document.querySelector('.onb-tiles').getBoundingClientRect(), f = document.querySelector('.onb-foot').getBoundingClientRect();
      return { gap: Math.round(f.top - t.bottom), tail: Math.round(c.bottom - f.bottom), tiles: document.querySelectorAll('.onb-tile .onb-ticon .ms').length, digits: /\d/.test([...document.querySelectorAll('.onb-ticon')].map((x) => x.textContent).join('')) }; });
    assert.equal(m.tiles, 3); assert.equal(m.digits, false);
    assert.ok(m.gap < 80, 'Back and Next sit right under the tiles (' + m.gap + ' px)');
    assert.ok(m.tail < 80, 'no empty area under the actions (' + m.tail + ' px)');
  } finally { await browser.close(); }
});
