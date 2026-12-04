// Material Symbols: every icon the apps and the site name is in the bundled subset font, the font
// matches its recorded digest and pin, and no hand-drawn inline SVG icon is left in the app chrome.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(root, p), 'utf8');
const FONTS = 'companion/renderer/shared/fonts';
const prov = JSON.parse(read(`${FONTS}/material-symbols-rounded.json`));

function files(dir, exts, skip = /[\\/](vendor|dist|node_modules)[\\/]/) {
  const out = [];
  for (const name of readdirSync(join(root, dir))) {
    const p = join(root, dir, name);
    if (skip.test(p + '/')) continue;
    if (statSync(p).isDirectory()) out.push(...files(relative(root, p), exts, skip));
    else if (exts.some((e) => name.endsWith(e))) out.push(relative(root, p));
  }
  return out;
}
const SIZES = new Set(['sm', 'md', 'lg', 'xl', 'xxl']);
const MAPS = /\b(?:AUTO_ICON|AUTO_PREFIX|ICONS|ICON|OS_ICON|TOOL_ICON|GROUPS|CAT_ICON|ACTION_ICON|KIND_ICON|GROUP_ICON|ICON_BY_LABEL)\s*=\s*[{[]([\s\S]*?)\n?\s*[}\]];/g;
// Every icon name written in the source: icon helper calls, data-icon attributes, icon properties,
// icon maps, *_ICON constants and CSS generated content.
export function iconNames() {
  const names = new Map();
  const add = (n, f) => { if (/^[a-z0-9_]+$/.test(n) && !SIZES.has(n)) { if (!names.has(n)) names.set(n, new Set()); names.get(n).add(f); } };
  const all = [...files('companion/renderer', ['.js', '.html', '.css']), ...files('site', ['.js', '.html', '.css']), 'scripts/build-site.mjs'];
  for (const f of all) {
    const s = read(f);
    for (const m of s.matchAll(/data-icon="([a-z0-9_]+)"/g)) add(m[1], f);
    for (const m of s.matchAll(/\bicon:\s*([^,}]{0,120})/g)) for (const q of m[1].matchAll(/(===\s*|\(\s*)?'([a-z0-9_]+)'/g)) if (!q[1]) add(q[2], f);
    for (const m of s.matchAll(/_ICON = '([a-z0-9_]+)'/g)) add(m[1], f);
    for (const m of s.matchAll(MAPS)) for (const q of m[1].matchAll(/'([a-z0-9_]+)'/g)) add(q[1], f);
    if (f.endsWith('.css')) for (const m of s.matchAll(/(?:content|--empty-glyph):\s*"([a-z0-9_]+)"/g)) add(m[1], f);
    if (f !== 'scripts/build-site.mjs') {
      for (const m of s.matchAll(/(?:MVLIcon\.html|MVLIcon\.el|MVLIcon|\bicon|\bic|svgIcon)\(([^()]{0,140})\)/g)) {
        for (const q of m[1].matchAll(/(===\s*|cls:\s*)?'([a-z0-9_]+)'/g)) if (!q[1]) add(q[2], f);
      }
    }
  }
  return names;
}

test('every icon named in the apps and the site is in the bundled font', () => {
  const have = new Set(prov.icons);
  const missing = [...iconNames()].filter(([n]) => !have.has(n)).map(([n, fs]) => `${n} (${[...fs].join(', ')})`);
  assert.deepEqual(missing, [], 'add these to material-symbols-rounded.json and rerun scripts/vendor-icon-font.py --write');
});

test('the icon font matches its pin and recorded digest, with its licence', () => {
  const deps = JSON.parse(read('dependencies.json'));
  const pin = deps.vendored.find((v) => v.name === 'material-symbols');
  assert.equal(pin.version, prov.version);
  assert.equal(pin.sha256, prov.sha256);
  assert.match(pin.source, new RegExp(prov.version.replace(/\./g, '\\.')));
  const font = readFileSync(join(root, FONTS, prov.output.file));
  assert.equal(createHash('sha256').update(font).digest('hex'), prov.output.sha256);
  assert.equal(font.length, prov.output.bytes);
  assert.ok(font.length < 60000, 'the subset stays small');
  assert.match(read(`${FONTS}/LICENSE-Material-Symbols.txt`), /Apache License\s+Version 2\.0/);
  assert.deepEqual(prov.icons, [...prov.icons].sort(), 'the icon list is sorted');
});

test('the icon helper returns an aria-hidden span that keeps the name out of text', () => {
  const require = createRequire(import.meta.url);
  const MVLIcon = require('../companion/renderer/shared/icons.js');
  assert.equal(MVLIcon.html('settings'), '<span class="ms" data-icon="settings" aria-hidden="true"></span>');
  assert.equal(MVLIcon.html('check', { fill: true, size: 'sm' }), '<span class="ms fill sm" data-icon="check" aria-hidden="true"></span>');
  assert.throws(() => MVLIcon.html('<img>'));
  assert.deepEqual(['Top', 'Bottom', 'Float', 'Reset', 'Export details', 'Light', 'Cancel'].map(MVLIcon.autoIconFor),
    ['vertical_align_top', 'vertical_align_bottom', 'picture_in_picture', 'restart_alt', 'download', 'light_mode', 'close'], 'text-only buttons get an icon from their label');
  assert.equal(MVLIcon.autoIconFor('Bilingual'), '', 'no guessed icon for a label it does not know');
  const css = read('companion/renderer/shared/icons.css');
  assert.match(css, /url\("fonts\/MaterialSymbolsRounded-subset\.woff2"\)/);
  assert.match(css, /\.ms::before \{\s*content: attr\(data-icon\)/);
  assert.match(css, /"FILL" var\(--ms-fill\)/);
});

test('every app and the site load the icon font and helper', () => {
  for (const app of ['manager', 'docs', 'build']) {
    const html = read(`companion/renderer/${app}/index.html`);
    assert.match(html, /<link rel="stylesheet" href="\.\.\/shared\/icons\.css">/, app);
    assert.match(html, /<script src="\.\.\/shared\/icons\.js"><\/script>/, app);
    assert.doesNotMatch(html, /<svg/, `${app} has no inline SVG icons`);
  }
  const site = read('scripts/build-site.mjs');
  assert.match(site, /shared\/icons\.css/); assert.match(site, /'icons\.css', 'icons\.js'/);
  assert.doesNotMatch(read('site/pages/home.html'), /<svg/);
});

test('system badges are shapes, never vendor logos', () => {
  const app = read('companion/renderer/manager/app.js');
  const m = /const OS_ICON = (\{[^}]*\})/.exec(app);
  const map = Function(`return ${m[1]}`)();
  assert.deepEqual(map, { windows: 'grid_view', linux: 'terminal', duty: 'bolt', dc: 'dns', ubuntu: 'terminal', desktop: 'desktop_mac', debian: 'deployed_code' });
});

test('the command palette lists each page once', () => {
  const require = createRequire(import.meta.url);
  const { uniqueNav } = require('../companion/renderer/shared/palette.js');
  const rows = uniqueNav([
    { key: 'machines', title: 'Machines', icon: 'computer' }, { key: 'runner', title: 'Runners' },
    { key: 'machines', title: 'Machines', current: true }, { key: 'runner', title: 'Runners' }, { key: 'receipts', title: 'Receipts' },
    { key: '', title: 'receipts' }, { key: 'build', title: 'Build' }, { key: 'build', title: 'Build' }
  ]);
  assert.deepEqual(rows.map((r) => r.title), ['Machines', 'Runners', 'Receipts', 'Build']);
  assert.equal(rows[0].current, true, 'a duplicate that is current marks the row current');
  assert.equal(rows[0].icon, 'computer');
});
