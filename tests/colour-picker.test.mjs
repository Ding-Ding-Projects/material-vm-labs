// The one shared colour picker and the any-colour seed: the vendored Material colour engine, scheme
// generation for any seed (the seven presets reproduce schemes.js exactly), text contrast, the
// animated rainbow seed, parsing, keyboard behaviour, persistence, the rainbow sentinel rule, the
// one global rainbow duration, Cantonese, and a browser check of the picker in the manager.
// Run: node --test tests/colour-picker.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
let playwright;
for (const name of ['playwright', 'playwright-core']) {
  try { playwright = require(name); break; } catch { /* try the other supported distribution */ }
}

// A small sandbox with the renderer files the picker and the generator need.
function sandbox(files, extra) {
  const mem = new Map();
  const ctx = { console, Math, JSON, Object, Array, Number, String, Map, Set, Error, isFinite, parseInt, ...extra };
  ctx.localStorage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
  ctx.window = ctx; ctx.globalThis = ctx;
  vm.createContext(ctx);
  for (const f of files) vm.runInContext(read(f), ctx, { filename: f });
  return ctx;
}
const ENGINE = ['companion/renderer/vendor/material-color-utilities/material-color-utilities.js', 'companion/renderer/shared/seed-scheme.js', 'companion/renderer/shared/schemes.js'];
const PICKER = ['companion/renderer/shared/tools/personal-core.js', 'companion/renderer/shared/colour-picker.js'];
const HEX = /^#[0-9a-f]{6}$/;
function lum(hex) { const n = parseInt(hex.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255].map((x) => { x /= 255; return x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); }).reduce((a, c, i) => a + c * [0.2126, 0.7152, 0.0722][i], 0); }
const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const mix = (a, b) => '#' + [0, 1, 2].map((i) => { const x = parseInt(a.slice(1 + 2 * i, 3 + 2 * i), 16), y = parseInt(b.slice(1 + 2 * i, 3 + 2 * i), 16); return Math.round((x + y) / 2).toString(16).padStart(2, '0'); }).join('');

test('the vendored colour engine matches its pin, digests and licence', () => {
  const prov = JSON.parse(read('companion/renderer/vendor/material-color-utilities/provenance.json'));
  const pin = JSON.parse(read('dependencies.json')).vendored.find((v) => v.name === '@material/material-color-utilities');
  assert.ok(pin, 'dependencies.json pins the package');
  for (const k of ['version', 'source', 'sha256', 'integrity']) assert.equal(pin[k], prov[k], k);
  assert.equal(prov.license, 'Apache-2.0');
  for (const [name, digest] of Object.entries(prov.hashes)) {
    assert.equal(createHash('sha256').update(fs.readFileSync(path.join(root, 'companion/renderer/vendor/material-color-utilities', name))).digest('hex'), digest, name);
  }
  assert.match(read('companion/renderer/vendor/material-color-utilities/LICENSE'), /Apache License\s+Version 2\.0/);
  // With the pinned tarball at hand (MVL_MCU_TARBALL), the bundle is rebuilt and compared byte for byte.
  if (process.env.MVL_MCU_TARBALL) require('node:child_process').execFileSync(process.execPath, [path.join(root, 'scripts/vendor-color-utilities.mjs'), process.env.MVL_MCU_TARBALL, '--check']);
});

test('the seven preset seeds generate exactly the schemes in schemes.js (tolerance: none)', () => {
  const w = sandbox(ENGINE);
  let roles = 0;
  for (const [name, preset] of Object.entries(w.MVL_SCHEMES)) {
    const g = w.MVLSeedScheme.generate(preset.seed);
    for (const mode of ['light', 'dark']) {
      assert.deepEqual(Object.keys(g[mode]).sort(), Object.keys(preset[mode]).sort(), `${name} ${mode} roles`);
      for (const [k, v] of Object.entries(preset[mode])) { assert.equal(g[mode][k], v, `${name} ${mode} ${k}`); roles++; }
    }
    assert.equal(g.adjusted.length, 0, `${name} needs no contrast adjustment`);
  }
  assert.equal(roles, 7 * 2 * 36);
});

test('any seed gives every role as a valid colour and keeps text at 4.5:1 in light and dark', () => {
  const w = sandbox(ENGINE);
  const S = w.MVLSeedScheme;
  let s = 7; const rnd = () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
  const seeds = ['#E2583E', '#7FB800', '#000000', '#FFFFFF', '#FFFF00', '#00FFFF', '#808080', ...Array.from({ length: 120 }, () => '#' + Math.floor(rnd() * 0xffffff).toString(16).padStart(6, '0'))];
  const roles = Object.keys(w.MVL_SCHEMES.Lagoon.light);
  for (const seed of seeds) {
    const g = S.generate(seed);
    for (const mode of ['light', 'dark']) {
      assert.deepEqual(Object.keys(g[mode]).sort(), roles.slice().sort(), seed + ' ' + mode);
      for (const r of roles) assert.match(g[mode][r], HEX, `${seed} ${mode} ${r}`);
      for (const [fg, bg] of S.TEXT_PAIRS) assert.ok(ratio(g[mode][fg], g[mode][bg]) >= 4.5, `${seed} ${mode} ${fg} on ${bg}: ${ratio(g[mode][fg], g[mode][bg]).toFixed(2)}`);
    }
  }
  assert.throws(() => S.generate('coral'), /hex/);
  assert.equal(S.normalize('e2583e'), '#E2583E');
});

test('a text role that would fall below 4.5:1 is fixed by tone, not hue, and reported', () => {
  const w = sandbox(ENGINE);
  const S = w.MVLSeedScheme, U = w.MaterialColorUtilities;
  const roles = { ...S.generate('#E2583E').light, 'on-surface': '#a09890', primary: '#f08a70' };
  const before = { os: U.Hct.fromInt(U.argbFromHex(roles['on-surface'])), p: U.Hct.fromInt(U.argbFromHex(roles.primary)) };
  const changed = S.adjust(roles, 'light');
  assert.ok(changed.some((c) => c.role === 'on-surface') && changed.some((c) => c.role === 'primary'), JSON.stringify(changed));
  for (const [fg, bg] of S.TEXT_PAIRS) assert.ok(ratio(roles[fg], roles[bg]) >= 4.5, `${fg} on ${bg}`);
  const after = U.Hct.fromInt(U.argbFromHex(roles.primary));
  assert.ok(Math.abs(after.hue - before.p.hue) < 6, 'the primary keeps its hue (' + before.p.hue.toFixed(1) + ' to ' + after.hue.toFixed(1) + ')');
  assert.ok(after.tone < before.p.tone, 'the primary got darker against a light surface');
});

test('the rainbow seed: every stop and every step between stops keeps 4.5:1, with one global duration', () => {
  const w = sandbox(ENGINE);
  const S = w.MVLSeedScheme;
  const stops = S.rainbowStops();
  assert.equal(stops.length, S.RAINBOW_STOPS + 1);
  assert.equal(stops[0].hue, 0); assert.equal(stops.at(-1).hue, 360);
  for (let i = 0; i < stops.length; i++) for (const mode of ['light', 'dark']) {
    const a = stops[i].scheme[mode], b = (stops[i + 1] || stops[i]).scheme[mode];
    for (const [fg, bg] of S.TEXT_PAIRS) {
      assert.ok(ratio(a[fg], a[bg]) >= 4.5, `stop ${stops[i].hue} ${mode} ${fg}`);
      assert.ok(ratio(mix(a[fg], b[fg]), mix(a[bg], b[bg])) >= 4.5, `between ${stops[i].hue} and the next stop, ${mode} ${fg} on ${bg}`);
    }
  }
  const css = S.rainbowCss();
  assert.equal((css.match(/@keyframes mvl-seed-rainbow-(light|dark)/g) || []).length, 2);
  const durations = [...css.matchAll(/animation:([^}]+)\}/g)].map((m) => m[1]).filter((a) => !/none/.test(a));
  assert.equal(durations.length, 2);
  for (const a of durations) {
    assert.match(a, /^mvl-rainbow-turn var\(--mvl-rainbow-duration, 10s\) linear infinite,mvl-seed-rainbow-(light|dark) var\(--mvl-rainbow-duration, 10s\) linear infinite$/, 'the scheme turns in step with the one global hue');
  }
  assert.match(css, /data-seed="mvl:rainbow"\]:is\(\[data-reduce-motion="true"\],\[data-motion="off"\],\[data-adhd-low-stimulation="on"\]\)\{animation:none!important\}/);
  assert.match(css, /prefers-reduced-motion: reduce/);
  // The one stylesheet that turns the hue, with the one duration; nothing else defines it.
  const cp = read('companion/renderer/shared/colour-picker.css');
  assert.equal((cp.match(/@keyframes mvl-rainbow-turn/g) || []).length, 1);
  assert.match(cp, /:root\[data-mvl-rainbow="on"\] \{ animation: mvl-rainbow-turn var\(--mvl-rainbow-duration, 10s\) linear infinite; \}/);
  assert.match(cp, /\[data-motion="off"\]/);
  for (const f of ['companion/renderer/shared/tools/personal.css', 'companion/renderer/shared/glass.css', 'companion/renderer/shared/mvl.css']) assert.doesNotMatch(read(f), /@keyframes mvl-rainbow-turn|--mvl-rainbow-duration:/, f);
  assert.doesNotMatch(read('companion/renderer/shared/colour-picker.js'), /setInterval/, 'no timer repaints a colour');
});

test('the picker reads every notation, keeps the rainbow sentinel apart and refuses what it cannot read', () => {
  const w = sandbox(PICKER);
  const P = w.MVLColourPicker;
  const cases = { '#e2583e': '#E2583E', e2583e: '#E2583E', '#abc': '#AABBCC', 'rgb(226 88 62)': '#E2583E', 'rgba(226, 88, 62, 0.5)': '#E2583E', 'hsl(120deg 100% 25%)': '#008000', coral: '#FF7F50', RebeccaPurple: '#663399', 'oklch(0.7 0.15 30)': '#ED7665' };
  for (const [t, want] of Object.entries(cases)) assert.equal(P.parse(t), want, t);
  assert.equal(P.parse('rgba(226, 88, 62, 0.5)', true), '#E2583E80', 'alpha kept where the use takes opacity');
  for (const bad of ['nope', '#12345', 'rgb(1 2)', '', 'mvl:rainbow33']) assert.equal(P.parse(bad), null, bad);
  assert.equal(P.parse(P.RAINBOW), P.RAINBOW);
  assert.equal(P.RAINBOW, w.MVLPersonalCore.RAINBOW, 'one sentinel for every picker');
});

test('slider keyboard: arrows, Shift for 10, Page keys, Home and End', () => {
  const w = sandbox(PICKER);
  const { step } = w.MVLColourPicker;
  const s = { h: 196, s: 0.5, v: 0.5, a: 1 };
  assert.equal(step(s, 'hue', 'ArrowRight', false).h, 197);
  assert.equal(step(s, 'hue', 'ArrowRight', true).h, 206);
  assert.equal(step(s, 'hue', 'ArrowLeft', true).h, 186);
  assert.equal(step(s, 'hue', 'Home').h, 0);
  assert.equal(step(s, 'hue', 'End').h, 359);
  assert.equal(step({ ...s, h: 355 }, 'hue', 'ArrowUp', true).h, 359, 'clamped at the end');
  assert.equal(step(s, 'area', 'ArrowRight', false).s, 0.51);
  assert.equal(step(s, 'area', 'ArrowUp', true).v, 0.6);
  assert.equal(step(s, 'area', 'ArrowDown', false).v, 0.49);
  assert.equal(step(s, 'area', 'Home').s, 0);
  assert.equal(step(s, 'area', 'End').s, 1);
  assert.equal(step(s, 'area', 'PageUp').v, 0.6);
  assert.equal(step(s, 'alpha', 'ArrowLeft', true).a, 0.9);
  assert.equal(step(s, 'area', 'a'), null, 'other keys are left alone');
});

test('the rainbow sentinel never enters recent colours, favourites or the saved palette', () => {
  const w = sandbox(PICKER);
  const P = w.MVLColourPicker, C = w.MVLPersonalCore;
  P.addRecent('#E2583E'); P.addRecent(P.RAINBOW); P.addRecent('#7FB800');
  assert.deepEqual([...P.recent()], ['#7FB800', '#E2583E']);
  for (let i = 0; i < 12; i++) P.addRecent('#0000' + (10 + i));
  assert.equal(P.recent().length, P.RECENT_MAX, 'eight recent colours');
  P.addFavourite('Sunset', '#E2583E'); P.addFavourite('Never', P.RAINBOW);
  assert.deepEqual(JSON.parse(JSON.stringify(P.favourites())), [{ name: 'Sunset', hex: '#E2583E' }]);
  w.localStorage.setItem('mvl-colour-favourites', JSON.stringify([{ name: 'x', hex: 'mvl:rainbow' }, { name: 'ok', hex: '#7FB800' }]));
  w.localStorage.setItem('mvl-colour-recent', JSON.stringify(['mvl:rainbow', '#E2583E']));
  assert.deepEqual(JSON.parse(JSON.stringify(P.favourites())), [{ name: 'ok', hex: '#7FB800' }], 'a hand-edited sentinel is dropped');
  assert.deepEqual([...P.recent()], ['#E2583E']);
  for (let i = 0; i < 40; i++) P.addFavourite('Favourite ' + i, '#11' + String(i).padStart(4, '0'));
  assert.ok(P.favourites().length > 40, 'favourites have no small limit');
  assert.deepEqual([...C.addToPalette(['#E2583E'], P.RAINBOW)], ['#E2583E']);
  assert.doesNotMatch(read('companion/renderer/shared/colour-picker.js'), /(RAINBOW|rainbow\w*|value\(\))\s*\+\s*['"][0-9a-f]{2}['"]/i, 'nothing appends alpha to the sentinel');
});

test('the rainbow speed is one stored level with one mapping, and a bad level never makes NaN', () => {
  const w = sandbox(PICKER);
  const R = w.MVLColourPicker.rainbow;
  assert.equal(R.level(), 3); assert.equal(R.seconds(), 10);
  w.localStorage.setItem('mvl-rainbow-level', '"fast"'); assert.equal(R.level(), 3);
  w.localStorage.setItem('mvl-rainbow-level', '5'); assert.equal(R.seconds(), w.MVLPersonalCore.rainbowSeconds(5));
  assert.equal(R.settledHue(), w.MVLPersonalCore.RAINBOW_SETTLED_HUE);
});

test('a custom or rainbow seed persists and validates everywhere a seed is stored', () => {
  const pp = require(path.join(root, 'companion/src/shared/portable-preferences.js'));
  assert.deepEqual(pp.validate({ seed: '#E2583E' }), { seed: '#E2583E' });
  assert.deepEqual(pp.validate({ seed: 'mvl:rainbow' }), { seed: 'mvl:rainbow' });
  assert.deepEqual(pp.validate({ seed: 'Teal' }), { seed: 'Teal' });
  for (const bad of ['custom-value', '#e2583e', '#E2583E80', 'javascript:', 'mvl:rainbow33']) assert.throws(() => pp.validate({ seed: bad }), /Unknown|Invalid/, bad);
  const C = require(path.join(root, 'companion/renderer/shared/tools/personal-core.js'));
  const rule = { id: 'rabc123', label: 'Evening', every: true, days: [], start: '18:00', end: '22:00', setting: 'seed', source: 'local' };
  const seeds = ['Lagoon', 'Violet'];
  assert.deepEqual(C.validateRule({ ...rule, value: '#7FB800' }, seeds), []);
  assert.deepEqual(C.validateRule({ ...rule, value: C.RAINBOW }, seeds), []);
  assert.deepEqual(C.validateRule({ ...rule, value: 'Violet' }, seeds), []);
  assert.equal(C.validateRule({ ...rule, value: 'Ruby' }, seeds).length, 1);
});

test('every new picker string has Cantonese', () => {
  const w = sandbox(['companion/renderer/shared/i18n-zh-hk.js']);
  const { phrases, rules } = w.MVLI18nZhHK;
  const zh = (s) => phrases[s] || rules.map(([re, f]) => { const m = re.exec(s); return m ? f(m, (x) => phrases[x] || x) : null; }).find(Boolean);
  for (const s of ['Seed colour', 'Colour', 'Pen colour', 'Custom colour', 'Custom colour #E2583E', 'Animated rainbow', 'Any colour', 'Pick from the screen', 'Saturation and brightness', 'Hue', 'Opacity',
    'Saturation 93 percent, brightness 64 percent', 'Hue 196 degrees', 'Opacity 50 percent', 'Colour format', 'Colour in any notation', 'Paste a colour', 'Presets · recent · saved', 'Save this colour', 'Surprise me',
    'Use this colour', 'Cancel', 'Reset to Lagoon', 'Recent: #E2583E', 'Saved: Sunset', '3 saved colours', '1 saved colour', 'Use Sunset', 'Delete Sunset', 'Name for this colour', 'Translator', 'Copy HEX',
    '#E2583E · contrast 5.7:1', 'Active space: HEX. Display gamut: sRGB.', 'Level 3: one full turn every 10 seconds.', 'Turns through every hue · level 3',
    'Rainbow speed, level 1 slowest to 5 fastest (shared by every rainbow)', 'Contrast with white 3.68:1 (AA large text only), with black 5.70:1 (AA), with this surface 3.60:1 (AA large text only).',
    'Arrow keys move it, Shift moves 10 times further, Home and End go to the ends.', 'Seed colour: Any colour', 'Seed colour: Animated rainbow', 'Chosen: Custom colour #E2583E', 'Chosen: Animated rainbow',
    'Pick any colour', 'Seed colour for this rule', 'Rainbow ink', 'Clip to sRGB and use it',
    'The full light and dark scheme is made from this colour on this device. Text keeps 4.5:1 or more.',
    'The whole scheme turns through the hue wheel with every other rainbow, at the one rainbow speed. Every step keeps text at 4.5:1 or more. With motion off or reduced it rests on one violet scheme.']) {
    assert.ok(zh(s) && zh(s) !== s, `Cantonese for "${s}"`);
  }
});

test('every page that has colour choices loads the shared picker and the colour engine', () => {
  for (const app of ['manager', 'docs', 'build']) {
    const html = read(`companion/renderer/${app}/index.html`);
    const order = ['../shared/schemes.js', '../vendor/material-color-utilities/material-color-utilities.js', '../shared/seed-scheme.js', '../shared/tools/personal-core.js', '../shared/colour-picker.js', '../shared/common.js'].map((s) => html.indexOf(`<script src="${s}"`));
    assert.ok(order.every((i, k) => i > 0 && (k === 0 || i > order[k - 1])), app + ' loads them in order');
    assert.match(html, /colour-picker\.css/);
  }
  const site = read('scripts/site-tools.mjs');
  assert.match(site, /'colour-picker\.js'/); assert.match(site, /'colour-picker\.css'/);
  assert.doesNotMatch(read('companion/renderer/shared/tools/guidance-draw.js'), /\$\{[^}]*\}<input type="color"[^`]*`;\s*$/m);
  assert.match(read('companion/renderer/shared/tools/guidance-draw.js'), /MVLColourPicker\.open\(\{ title: 'Pen colour', rainbow: true/);
});

test('the picker in the manager: any colour, live preview, Escape restores, keyboard, rainbow, persistence', { skip: !playwright, timeout: 180000 }, async () => {
  const browser = await playwright.chromium.launch();
  try {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const page = await ctx.newPage();
    const errors = []; page.on('pageerror', (e) => { if (!/docs-reader/.test(String(e.stack))) errors.push(String(e)); });
    // The same mocked bridges as tests/ugly-fixes.test.mjs: no real machine, no network.
    const ugly = read('tests/ugly-fixes.test.mjs');
    await page.addInitScript(ugly.slice(ugly.indexOf('const MOCK = `') + 14, ugly.indexOf('})();`;', ugly.indexOf('const MOCK = `')) + 5));
    const url = pathToFileURL(path.join(root, 'companion/renderer/manager/index.html')).href;
    await page.goto(url);
    await page.waitForFunction(() => !!document.querySelector('#tab-settings') && !!window.MVLColourPicker);
    await page.evaluate(() => { document.querySelector('.onb [data-later]')?.click(); document.querySelector('#tab-settings').click(); });
    await page.waitForSelector('.set-cards [data-seed-custom]');
    const sw = await page.evaluate(() => [...document.querySelectorAll('.set-cards .swatch')].map((b) => b.getAttribute('aria-label')));
    assert.deepEqual(sw.slice(-2), ['Animated rainbow', 'Custom colour']);

    // Open, type, live preview of the whole app, Escape restores.
    await page.evaluate(() => document.querySelector('.set-cards [data-seed-custom]').click());
    await page.waitForSelector('.cpk-dialog[open]');
    assert.equal(await page.evaluate(() => document.activeElement.matches('.cpk-dialog [data-cpk-area][role="slider"]')), true, 'focus starts on the colour field');
    await page.fill('.cpk-dialog [data-cpk-text]', 'coral');
    await page.waitForFunction(() => document.documentElement.dataset.seed === '#FF7F50');
    const live = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--md-sys-color-primary').trim());
    assert.notEqual(live, '#006686', 'the whole app follows while picking');
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => !document.querySelector('.cpk-dialog'));
    assert.equal(await page.evaluate(() => document.documentElement.dataset.seed), 'Lagoon', 'Escape restores the previous seed');

    // Keyboard on the hue rail, then Enter uses the colour; it persists as a hex.
    await page.evaluate(() => document.querySelector('.set-cards [data-seed-custom]').click());
    await page.waitForSelector('.cpk-dialog[open]');
    await page.focus('.cpk-dialog [data-cpk-hue]');
    const h0 = Number(await page.getAttribute('.cpk-dialog [data-cpk-hue]', 'aria-valuenow'));
    await page.keyboard.press('Shift+ArrowRight');
    assert.equal(Number(await page.getAttribute('.cpk-dialog [data-cpk-hue]', 'aria-valuenow')), h0 + 10);
    assert.match(await page.getAttribute('.cpk-dialog [data-cpk-hue]', 'aria-valuetext'), /^Hue \d+ degrees$/);
    await page.focus('.cpk-dialog [data-cpk-area]'); await page.keyboard.press('End');
    assert.match(await page.getAttribute('.cpk-dialog [data-cpk-area]', 'aria-valuetext'), /^Saturation 100 percent, brightness \d+ percent$/);
    await page.fill('.cpk-dialog [data-cpk-text]', '#E2583E');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => !document.querySelector('.cpk-dialog'));
    assert.deepEqual(await page.evaluate(() => [document.documentElement.dataset.seed, localStorage.getItem('mvl-seed'), document.querySelector('.set-cards .swatch-name').textContent, JSON.parse(localStorage.getItem('mvl-colour-recent'))[0]]),
      ['#E2583E', '#E2583E', 'Chosen: Custom colour #E2583E', '#E2583E']);
    await page.reload();
    await page.waitForFunction(() => !!window.MVLColourPicker && document.documentElement.dataset.seed === '#E2583E');
    assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--md-sys-color-primary').trim()), await page.evaluate(() => window.MVLSeedScheme.generate('#E2583E').light.primary), 'a custom seed survives a restart');

    // The animated rainbow seed turns the whole scheme, and settles on one hue with motion reduced.
    await page.evaluate(() => window.MVL.setSeed(window.MVL.RAINBOW));
    const rb = await page.evaluate(() => [document.documentElement.dataset.mvlRainbow, getComputedStyle(document.documentElement).animationName]);
    assert.deepEqual(rb, ['on', 'mvl-rainbow-turn, mvl-seed-rainbow-light']);
    const p1 = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--md-sys-color-primary'));
    await page.waitForTimeout(1200);
    const p2 = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--md-sys-color-primary'));
    assert.notEqual(p1, p2, 'the primary role turns');
    await page.evaluate(() => { document.documentElement.dataset.reduceMotion = 'true'; });
    await page.waitForTimeout(100);
    const settled = await page.evaluate(() => { const cs = getComputedStyle(document.documentElement); return [cs.animationName, cs.getPropertyValue('--mvl-rainbow-hue').trim(), cs.getPropertyValue('--md-sys-color-primary').trim()]; });
    const want = await page.evaluate(() => { const S = window.MVLSeedScheme; const hex = S.generate(S.rainbowSeed(285)).light.primary; const n = parseInt(hex.slice(1), 16); return `rgb(${n >> 16}, ${(n >> 8) & 255}, ${n & 255})`; });
    assert.deepEqual(settled, ['none', '285', want], 'reduced motion rests on the one settled hue');
    await page.waitForTimeout(400);
    assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--md-sys-color-primary').trim()), want, 'and stays there');
    assert.equal(await page.evaluate(() => localStorage.getItem('mvl-seed')), 'mvl:rainbow');
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
