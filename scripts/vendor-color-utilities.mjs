// Builds the on-device Material 3 colour engine from Google's official
// @material/material-color-utilities package at a pinned version.
//
//   node scripts/vendor-color-utilities.mjs <tarball> --write   (maintainer, writes the bundle)
//   node scripts/vendor-color-utilities.mjs <tarball> --check   (proves the committed bytes)
//
// The tarball is the exact registry file named in dependencies.json (vendored). Its SHA-256 and
// npm integrity are checked first. Only the modules the scheme generator needs are taken from it,
// unchanged apart from turning each ES module into a function scope, so the renderer can load one
// classic script with no network and no module loader. Every module keeps its Apache-2.0 header.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const VERSION = '0.3.0';
const SOURCE = `https://registry.npmjs.org/@material/material-color-utilities/-/material-color-utilities-${VERSION}.tgz`;
const SHA256 = '438fc5b3ae9beef804bf7cee8ce2c235dcf596c98f45490b77d97a20e0276b14';
const INTEGRITY = 'sha512-ztmtTd6xwnuh2/xu+Vb01btgV8SQWYCaK56CkRK8gEkWe5TuDyBcYJ0wgkMRn+2VcE9KUmhvkz+N9GHrqw/C0g==';
// Entry modules; their imports inside the package are followed.
const ENTRIES = ['scheme/scheme.js', 'palettes/core_palette.js', 'palettes/tonal_palette.js', 'hct/hct.js', 'contrast/contrast.js', 'utils/string_utils.js', 'utils/color_utils.js'];
const EXPORTS = ['Scheme', 'CorePalette', 'TonalPalette', 'Hct', 'Contrast', 'argbFromHex', 'hexFromArgb', 'argbFromRgb', 'lstarFromArgb', 'redFromArgb', 'greenFromArgb', 'blueFromArgb'];
const OUT = fileURLToPath(new URL('../companion/renderer/vendor/material-color-utilities/', import.meta.url));

const [tarball, mode = '--check'] = process.argv.slice(2);
if (!tarball || !['--write', '--check'].includes(mode)) {
  console.error('Usage: node scripts/vendor-color-utilities.mjs <material-color-utilities-' + VERSION + '.tgz> [--write|--check]');
  process.exit(2);
}
const raw = fs.readFileSync(tarball);
const sha256 = createHash('sha256').update(raw).digest('hex');
const integrity = 'sha512-' + createHash('sha512').update(raw).digest('base64');
if (sha256 !== SHA256) throw new Error('Tarball SHA-256 is ' + sha256 + ', expected ' + SHA256);
if (integrity !== INTEGRITY) throw new Error('Tarball npm integrity does not match the pin');

// A minimal reader for the ustar archive inside the gzip stream: regular files only.
function untar(buf) {
  const files = new Map();
  for (let off = 0; off + 512 <= buf.length;) {
    const h = buf.subarray(off, off + 512);
    if (h.every((b) => b === 0)) break;
    const str = (a, b) => h.toString('utf8', a, b).replace(/\0.*$/s, '');
    const name = (str(345, 500) ? str(345, 500) + '/' : '') + str(0, 100);
    const size = parseInt(str(124, 136).trim() || '0', 8);
    const type = String.fromCharCode(h[156] || 48);
    if (!Number.isSafeInteger(size) || size < 0) throw new Error('Bad tar header');
    if ((type === '0' || type === '\0') && !name.split('/').includes('..')) files.set(name, buf.subarray(off + 512, off + 512 + size));
    off += 512 + Math.ceil(size / 512) * 512;
  }
  return files;
}
const tar = untar(zlib.gunzipSync(raw));
const member = (p) => { const b = tar.get('package/' + p); if (!b) throw new Error('Missing package/' + p); return b; };
const pkg = JSON.parse(member('package.json').toString('utf8'));
if (pkg.name !== '@material/material-color-utilities' || pkg.version !== VERSION || pkg.license !== 'Apache-2.0') throw new Error('Unexpected package.json');

// Collect the modules in dependency order.
const IMPORT = /^import (?:\* as (\w+)|\{ ([\w, ]+) \}) from '(\.{1,2}\/[\w/]+\.js)';$/;
const order = [], seen = new Set(), sources = new Map();
function visit(p) {
  if (seen.has(p)) return; seen.add(p);
  const text = member(p).toString('utf8');
  sources.set(p, text);
  for (const line of text.split('\n')) {
    if (/^import\b/.test(line)) {
      const m = IMPORT.exec(line); if (!m) throw new Error('Unsupported import in ' + p + ': ' + line);
      visit(path.posix.normalize(path.posix.join(path.posix.dirname(p), m[3])));
    }
  }
  order.push(p);
}
ENTRIES.forEach(visit);

function wrap(p, text) {
  const names = [];
  const body = text.split('\n').filter((l) => !/^\/\/# sourceMappingURL=/.test(l)).map((line) => {
    const m = IMPORT.exec(line);
    if (m) {
      const dep = JSON.stringify(path.posix.normalize(path.posix.join(path.posix.dirname(p), m[3])));
      return m[1] ? `const ${m[1]} = __m[${dep}];` : `const { ${m[2]} } = __m[${dep}];`;
    }
    const e = /^export (class|function|const|let) (\w+)/.exec(line);
    if (e) { names.push(e[2]); return line.slice('export '.length); }
    if (/^\s*export\b/.test(line)) throw new Error('Unsupported export in ' + p + ': ' + line);
    return line;
  }).join('\n').trimEnd();
  return `// ---- ${p} ----\n__m[${JSON.stringify(p)}] = (function () {\n${body}\nreturn { ${names.join(', ')} };\n})();\n`;
}

const exported = EXPORTS.map((n) => {
  const where = order.find((p) => new RegExp(`^export (?:class|function|const|let) ${n}\\b`, 'm').test(sources.get(p)));
  if (!where) throw new Error('Not exported by the package: ' + n);
  return `  ${n}: __m[${JSON.stringify(where)}].${n}`;
});
const bundle = `/* @material/material-color-utilities ${VERSION} (Apache-2.0), the modules the Material 3 scheme
 * generator needs, made by scripts/vendor-color-utilities.mjs from ${SOURCE}
 * (SHA-256 ${SHA256}). Do not edit: rerun the script. Licence: LICENSE in this folder. */
(function (root) {
'use strict';
const __m = Object.create(null);
${order.map((p) => wrap(p, sources.get(p))).join('')}
root.MaterialColorUtilities = Object.freeze({
${exported.join(',\n')}
});
})(typeof window !== 'undefined' ? window : globalThis);
`;
const licence = member('LICENSE');
const digest = (b) => createHash('sha256').update(b).digest('hex');
const files = new Map([['material-color-utilities.js', Buffer.from(bundle)], ['LICENSE', licence]]);
files.set('provenance.json', Buffer.from(JSON.stringify({
  package: '@material/material-color-utilities', version: VERSION, source: SOURCE, sha256: SHA256, integrity: INTEGRITY,
  license: 'Apache-2.0', made: 'node scripts/vendor-color-utilities.mjs <the tarball above> --write',
  modules: Object.fromEntries(order.map((p) => [p, digest(member(p))])),
  exports: EXPORTS,
  hashes: Object.fromEntries([...files].map(([n, b]) => [n, digest(b)]))
}, null, 2) + '\n'));

if (mode === '--write') fs.mkdirSync(OUT, { recursive: true });
for (const [name, bytes] of files) {
  const file = path.join(OUT, name);
  if (mode === '--write') fs.writeFileSync(file, bytes);
  else if (!fs.existsSync(file) || !bytes.equals(fs.readFileSync(file))) throw new Error('Bundle differs from the pinned package: ' + name);
}
console.log(mode === '--write' ? `Wrote the colour engine from ${VERSION} (${order.length} modules).` : `The pinned ${VERSION} tarball reproduces every committed byte (${order.length} modules).`);
