// Pure logic behind the documentation site's tools: the scoped component styles, the dim sum
// catalogue reading and the settings export.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { mvlUiCss, scopeSelector, splitSelectors, SHARED_FILES, ENGINE_FILES, toolTags } from '../scripts/site-tools.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// The site scripts are classic browser scripts; each exports its pure parts when `module` exists.
const load = (rel) => { const module = { exports: {} }; vm.runInNewContext(fs.readFileSync(path.join(ROOT, rel), 'utf8'), { module, globalThis: {} }); return module.exports; };
// Values made in the script's own context are compared through JSON, which ignores the realm.
const plain = (v) => JSON.parse(JSON.stringify(v));
const { dishesFrom, fresh, CATALOG_URL } = load('site/assets/site-dimsum.js');
const { exportableSettings } = load('site/assets/site-tools-after.js');

test('selectors are split on top-level commas only', () => {
  assert.deepEqual(splitSelectors('.btn, .m3-btn:is(.a, .b) , .x'), ['.btn', '.m3-btn:is(.a, .b)', '.x']);
});

test('a scoped selector matches inside a marked surface and on the surface itself', () => {
  assert.equal(scopeSelector('.btn.primary:hover'), '.mvl-ui .btn.primary:hover, .btn.primary:hover.mvl-ui');
  assert.equal(scopeSelector('.m3-dialog::backdrop'), '.mvl-ui .m3-dialog::backdrop, .m3-dialog.mvl-ui::backdrop');
  assert.equal(scopeSelector('.kv dt'), '.mvl-ui .kv dt');
});

test('the generated component styles never touch bare elements or the site\'s own classes', () => {
  const css = mvlUiCss(fs.readFileSync(path.join(ROOT, 'companion/renderer/shared/mvl.css'), 'utf8'));
  const rules = css.split('\n').filter((l) => /\{.*\}$/.test(l));
  assert.ok(rules.length > 40);
  for (const r of rules) {
    const sels = splitSelectors(r.slice(0, r.indexOf('{')));
    for (const s of sels) assert.match(s, /\.mvl-ui/, `unscoped selector: ${s}`);
  }
  assert.doesNotMatch(css, /\.m3-btn/, 'the site styles its own .m3-btn');
  assert.doesNotMatch(css, /(^|[\s,}])(html|body|\*)\s*[,{]/m);
  assert.match(css, /^\.mvl-ui \{/m);
});

test('every shared file the site loads exists', () => {
  for (const f of SHARED_FILES) assert.ok(fs.existsSync(ENGINE_FILES.has(f) ? path.join(ROOT, 'companion/src/shared', path.basename(f)) : path.join(ROOT, 'companion/renderer/shared', f)), f);
  const tags = toolTags('../', { toolsPage: true });
  assert.match(tags.late, /site-tools\.js[\s\S]*personal-school\.js[\s\S]*data-tools-base64\.js[\s\S]*site-tools-after\.js/);
  assert.doesNotMatch(toolTags('', {}).late, /data-tools-base64/);
});

test('only dishes with a published catalogue photo are offered', () => {
  const catalog = { dishes: [
    { id: 'a', name: { en: 'Har Gow', zhHant: '蝦餃' }, image: { path: 'images/a.png', alt: { en: 'Har gow', yue: '蝦餃' } } },
    { id: 'b', name: { en: 'Siu Mai', zhHant: '燒賣' }, image: { path: 'images/b.png' } },
    { id: 'c', name: { en: 'Bad', zhHant: '' }, image: { path: 'images/../c.svg' } },
  ] };
  const releases = [
    { tag_name: 'catalog-v1.2', assets: [{ name: 'a.png', browser_download_url: 'https://github.com/x/y/releases/download/catalog-v1.2/a.png' }, { name: 'c.svg', browser_download_url: 'https://github.com/x/y/c.svg' }] },
    { tag_name: 'other', assets: [{ name: 'b.png', browser_download_url: 'https://github.com/x/y/b.png' }] },
    { tag_name: 'catalog-v1.3', assets: [{ name: 'b.png', browser_download_url: 'http://example.com/b.png' }] },
  ];
  const d = plain(dishesFrom(catalog, releases));
  assert.equal(d.length, 1);
  assert.deepEqual(d[0], { id: 'a', en: 'Har Gow', zhHant: '蝦餃', url: 'https://github.com/x/y/releases/download/catalog-v1.2/a.png', altEn: 'Har gow', altYue: '蝦餃' });
  assert.deepEqual(plain(dishesFrom(null, null)), []);
  assert.match(CATALOG_URL, /^https:\/\/raw\.githubusercontent\.com\/Ding-Ding-Projects\/dim-sum-photos\//);
});

test('a cached catalogue is used for one day', () => {
  const rec = { fetchedAt: 1000, dishes: [{ id: 'a' }] };
  assert.equal(fresh(rec, 1000 + 60_000), true);
  assert.equal(fresh(rec, 1000 + 25 * 3600_000), false);
  assert.equal(fresh({ fetchedAt: 1000, dishes: [] }, 2000), false);
  assert.equal(fresh(rec, 500), false, 'a clock that moved back does not trust the cache');
});

test('the settings export leaves secrets out', () => {
  const out = plain(exportableSettings([
    ['mvl-lang', 'yue'],
    ['mvl-funny', '{"en":3,"yue":5,"emoji":true}'],
    ['mvl-safety-local:lock-1', 'sealed-secret'],
    ['mvl-school-shared', '{"v":1,"on":true,"name":"","cred":{"salt":"x","hash":"y"}}'],
    ['other-site-key', 'x'],
  ], Date.UTC(2026, 11, 3)));
  assert.equal(out.schema, 'mvl.site-settings/1');
  assert.equal(out.exported, '2026-12-03T00:00:00.000Z');
  assert.deepEqual(Object.keys(out.settings).sort(), ['mvl-funny', 'mvl-lang', 'mvl-school-shared']);
  assert.equal(out.settings['mvl-funny'].en, 3);
  assert.equal(typeof out.settings['mvl-school-shared'].cred, 'string');
  assert.doesNotMatch(JSON.stringify(out), /sealed-secret|"hash"/);
  assert.deepEqual(out.leftOut, ['mvl-safety-local:lock-1', 'mvl-school-shared unlock hash']);
});
