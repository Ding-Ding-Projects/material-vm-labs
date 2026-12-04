// Workspace tab strip (design/canvases/10-soft-glass/TabsRedo): one row, tabs that hug their label with
// an icon each, an icon-only close button, New tab and Arrange tabs at the end of the strip, and Arrange
// tabs as a real Material 3 menu from the shared menu component. Static checks of the wiring, then a
// browser check of the build app with mocked bridges.
// Run: node --test tests/workspace-tabs.test.mjs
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
for (const name of ['playwright', 'playwright-core']) {
  try { playwright = require(name); break; } catch { /* try the other supported distribution */ }
}

test('the strip has no separate tool row and no native select', () => {
  const js = read('companion/renderer/shared/workspace.js');
  assert.doesNotMatch(js, /workspace-tools/);
  assert.doesNotMatch(js, /createElement\('select'\)/);
  assert.match(js, /createRightHeaderActionComponent: headerActions/);
  assert.match(js, /disableTabsOverflowList: true/);
  assert.match(js, /MVLContext\?\.menuButton/);
  for (const f of ['workspace.css', 'glass.css', 'polish.css']) assert.doesNotMatch(read('companion/renderer/shared/' + f), /workspace-tools/, f);
  // The library's close word is hidden; its accessible name ("Close <tab>") stays.
  assert.match(read('companion/renderer/shared/workspace.css'), /\.dv-material-tab-close-text \{ display: none !important; \}/);
});

test('every icon the strip and the Arrange menu draw is in the bundled font', () => {
  const have = new Set(JSON.parse(read('companion/renderer/shared/fonts/material-symbols-rounded.json')).icons);
  const js = read('companion/renderer/shared/workspace.js');
  const names = new Set([
    ...[...js.matchAll(/iconButton\('[a-z-]+', '([a-z0-9_]+)'/g)].map((m) => m[1]),
    ...[...js.matchAll(/'(?:Split right|Split below|Move to next group|Widen group|Narrow group|Increase group height|Reduce group height|Name tab group|Close group|Restore closed tabs|Export layout|Import layout|Reset layout)', '([a-z0-9_]+)'/g)].map((m) => m[1]),
    ...[...js.slice(js.indexOf('const COMMAND_ICON'), js.indexOf('function arrangeItems')).matchAll(/: '([a-z0-9_]+)'/g)].map((m) => m[1]),
    'more_vert', 'tab_group', 'home', 'checklist', 'terminal', 'construction'
  ]);
  assert.ok(names.size >= 30, 'found the icon names: ' + names.size);
  for (const n of names) assert.ok(have.has(n), `${n} is in the subset font`);
});

test('every Arrange menu label has a Cantonese translation in both tables', () => {
  const js = read('companion/renderer/shared/workspace.js');
  const zh = read('companion/renderer/shared/i18n-zh-hk.js');
  const labels = [...js.matchAll(/item\('[a-z-]+', '([^']+)'/g)].map((m) => m[1]).concat(['New tab', 'Arrange tabs', 'Go to group']);
  assert.ok(labels.length >= 15);
  for (const l of labels) {
    assert.ok(js.includes(`'${l}': '`), `${l} is in the workspace table`);
    assert.ok(zh.includes(`'${l}': '`), `${l} is in i18n-zh-hk.js`);
  }
});

const BASE = `(function(){const ok=(d)=>Promise.resolve(d);
window.mvl={settings:()=>ok({theme:'light',reduceMotion:false,repo:'bundled'}),run:()=>ok({ok:true,data:[]}),recovered:()=>ok([]),receipts:()=>ok({receipts:[],dir:''}),metas:()=>ok({}),onLine:()=>{}};
window.mvlDocs={load:()=>ok({version:'0.1.0',docs:[]}),openExternal:()=>ok(true)};
window.mvlBuild={info:()=>ok({repo:'',running:null}),start:()=>ok({ok:true}),cancel:()=>ok(true),openFolder:()=>ok(true),onLine:()=>{},onState:()=>{}};
for(const k of ['manager','docs','build'])try{localStorage.setItem('mvl.onboarding.'+k,'{"v":1,"done":true,"step":0,"results":{},"data":{}}')}catch{}
})();`;

async function openBuild(browser, width = 1280) {
  const ctx = await browser.newContext({ viewport: { width, height: 860 } });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(String(e)));
  await p.addInitScript({ content: BASE });
  await p.goto(pathToFileURL(path.join(root, 'companion/renderer/build/index.html')).href);
  await p.waitForSelector('.ws-strip .dv-tab', { timeout: 15000 });
  await p.evaluate(() => document.querySelector('.onb [data-later]')?.click());
  await p.waitForTimeout(800); // let the tabs' entrance animation settle before measuring
  return { p, ctx, errors };
}

test('the strip, the icon close button and the Arrange menu in a browser', { skip: !playwright, timeout: 120000 }, async () => {
  const browser = await playwright.chromium.launch();
  try {
    const { p, ctx, errors } = await openBuild(browser);
    const strip = await p.evaluate(() => {
      const tabs = [...document.querySelectorAll('.ws-strip .dv-tab')];
      const box = (e) => e.getBoundingClientRect();
      return {
        selects: document.querySelectorAll('.workspace-host select').length,
        rows: new Set(tabs.map((t) => Math.round(box(t).top))).size,
        icons: tabs.map((t) => t.querySelector('.dv-material-tab-icon')?.dataset.icon),
        widths: tabs.map((t) => Math.round(box(t).width)),
        heights: tabs.map((t) => Math.round(box(t).height)),
        stripWidth: Math.round(box(document.querySelector('.ws-strip')).width),
        close: [...document.querySelectorAll('.ws-strip .dv-material-tab-close')].map((c) => [c.getAttribute('aria-label'), c.innerText.trim()]),
        add: document.querySelector('.ws-new')?.getAttribute('aria-label'),
        arrange: ['aria-haspopup', 'aria-expanded'].map((a) => document.querySelector('.ws-arrange')?.getAttribute(a)),
        actionsInStrip: !!document.querySelector('.ws-strip .dv-right-actions-container .ws-new')
      };
    });
    assert.equal(strip.selects, 0, 'no native select');
    assert.equal(strip.rows, 1, 'one row of tabs');
    assert.deepEqual(strip.icons, ['construction', 'checklist', 'terminal']);
    assert.ok(strip.heights.every((h) => h === 48), 'every tab is 48 px tall: ' + strip.heights);
    assert.ok(new Set(strip.widths).size > 1, 'tabs hug their label instead of sharing the width equally: ' + strip.widths);
    assert.ok(strip.widths.reduce((a, b) => a + b, 0) < strip.stripWidth * 0.6, 'tabs do not stretch across the strip');
    assert.deepEqual(strip.close[0], ['Close Actions', ''], 'close is icon-only with its accessible name');
    assert.equal(strip.add, 'New tab');
    assert.deepEqual(strip.arrange, ['menu', 'false']);
    assert.ok(strip.actionsInStrip, 'New tab and Arrange sit at the end of the tab strip');

    // The Arrange menu: icons, separators, shortcuts, disabled rows, arrow keys, Home, End and Escape.
    await p.click('.ws-arrange');
    const menu = await p.evaluate(() => {
      const m = document.querySelector('.ws-menu[role=menu]');
      const rows = [...m.querySelectorAll('[role^=menuitem]')];
      return {
        expanded: document.querySelector('.ws-arrange').getAttribute('aria-expanded'),
        labelledBy: m.getAttribute('aria-labelledby') === document.querySelector('.ws-arrange').id,
        labels: rows.map((r) => r.querySelector('.ctx-label').textContent),
        withIcons: rows.every((r) => r.querySelector('.ms[data-icon]')),
        separators: m.querySelectorAll('[role=separator]').length,
        disabled: rows.filter((r) => r.getAttribute('aria-disabled') === 'true').map((r) => r.querySelector('.ctx-label').textContent),
        shortcuts: m.querySelectorAll('kbd.ctx-key').length,
        focused: document.activeElement.querySelector('.ctx-label')?.textContent
      };
    });
    assert.equal(menu.expanded, 'true');
    assert.ok(menu.labelledBy);
    for (const l of ['Split right', 'Split below', 'Move to next group', 'Widen group', 'Narrow group', 'Increase group height', 'Reduce group height', 'Name tab group',
      'Close group', 'Restore closed tabs', 'Export layout', 'Import layout', 'Reset layout', 'Close', 'Close others', 'Maximise group', 'Next tab']) assert.ok(menu.labels.includes(l), l + ' is in the menu');
    assert.ok(menu.withIcons, 'every row has an icon');
    assert.ok(menu.separators >= 4, 'separators group the rows');
    assert.ok(menu.shortcuts >= 5, 'rows show their shortcuts');
    assert.ok(menu.disabled.includes('Move to next group'), 'unavailable rows are aria-disabled');
    assert.equal(menu.focused, 'Split right', 'the first usable row has focus');
    await p.keyboard.press('ArrowDown');
    assert.equal(await p.evaluate(() => document.activeElement.querySelector('.ctx-label').textContent), 'Split below');
    await p.keyboard.press('End');
    const last = await p.evaluate(() => document.activeElement.querySelector('.ctx-label').textContent);
    assert.equal(last, menu.labels[menu.labels.length - 1]);
    await p.keyboard.press('Home');
    assert.equal(await p.evaluate(() => document.activeElement.querySelector('.ctx-label').textContent), 'Split right');
    await p.keyboard.press('Escape');
    assert.deepEqual(await p.evaluate(() => [!!document.querySelector('.ws-menu'), document.activeElement.classList.contains('ws-arrange'), document.activeElement.getAttribute('aria-expanded')]), [false, true, 'false']);

    // Split right from the menu makes a second group; the menu then lists Go to group rows.
    await p.keyboard.press('ArrowDown');
    await p.keyboard.press('Enter');
    await p.waitForFunction(() => document.querySelectorAll('.dv-groupview').length === 2);
    await p.locator('.ws-arrange').first().click();
    const groups = await p.evaluate(() => [...document.querySelectorAll('.ws-menu [role=menuitemradio]')].map((r) => [r.querySelector('.ctx-label').textContent, r.getAttribute('aria-checked')]));
    assert.equal(groups.length, 2, 'one Go to group row per group');
    assert.match(groups[0][0], /^Go to group 1: /);
    await p.keyboard.press('Escape');

    // Bilingual mode: one label per tab, both languages in its tooltip. Cantonese mode: the Cantonese label.
    await p.evaluate(() => window.MVLI18n.setMode('bi'));
    await p.waitForTimeout(200);
    const bi = await p.evaluate(() => [...document.querySelectorAll('.ws-strip .dv-tab')].map((t) => [t.querySelector('.dv-material-tab-title').textContent, t.querySelectorAll('.i18n-bi').length, t.querySelector('.dv-material-tab').title]));
    for (const [label, extra, tip] of bi) { assert.ok(!label.includes('·'), 'one label: ' + label); assert.equal(extra, 0); assert.match(tip, / · /); }
    await p.evaluate(() => window.MVLI18n.setMode('yue'));
    await p.waitForTimeout(200);
    const yue = await p.evaluate(() => [document.querySelector('.ws-strip .dv-tab .dv-material-tab-title').textContent, document.querySelector('.ws-new').getAttribute('aria-label')]);
    assert.match(yue[0], /[一-鿿]/, 'Cantonese tab label');
    assert.match(yue[1], /[一-鿿]/, 'Cantonese New tab name');

    // Motion off: the indicator just appears.
    await p.evaluate(() => { document.documentElement.dataset.motion = 'off'; });
    const anim = await p.evaluate(() => getComputedStyle(document.querySelector('.ws-strip .dv-active-tab > .dv-material-tab'), '::after').animationName);
    assert.equal(anim, 'none');
    assert.deepEqual(errors, []);
    await ctx.close();

    // Phone width: 44 px tabs, no close button on the strip, add and more on the right, no sideways page scroll.
    const phone = await openBuild(browser, 390);
    const ph = await phone.p.evaluate(() => ({
      heights: [...document.querySelectorAll('.ws-strip .dv-tab')].map((t) => Math.round(t.getBoundingClientRect().height)),
      close: [...document.querySelectorAll('.ws-strip .dv-material-tab-close')].filter((c) => c.getBoundingClientRect().width > 0).length,
      more: getComputedStyle(document.querySelector('.ws-arrange .ws-phone-icon')).display,
      quilt: getComputedStyle(document.querySelector('.ws-arrange .ws-wide-icon')).display,
      overflow: document.documentElement.scrollWidth - innerWidth,
      actionsRight: document.querySelector('.ws-arrange').getBoundingClientRect().right <= innerWidth
    }));
    assert.ok(ph.heights.every((h) => h === 44), 'phone tabs are 44 px: ' + ph.heights);
    assert.equal(ph.close, 0);
    assert.equal(ph.quilt, 'none'); assert.notEqual(ph.more, 'none');
    assert.ok(ph.overflow <= 0, 'fits 390 px');
    assert.ok(ph.actionsRight);
    await phone.ctx.close();
  } finally { await browser.close(); }
});
