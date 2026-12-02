import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const revision = '020974734536782fcd1b5cf2d4b1d5200360e303';
const repository = 'https://github.com/Ding-Ding-Projects/dockview-material';
const output = fileURLToPath(new URL('../companion/renderer/vendor/dockview/', import.meta.url));
const [checkout, toolModules, mode = '--check'] = process.argv.slice(2);
if (!checkout || !toolModules || !['--write', '--check'].includes(mode)) {
  throw new Error('Usage: node scripts/vendor-dockview.mjs <source checkout> <node_modules directory> [--write|--check]');
}
const pkg = createRequire(path.resolve(toolModules, '../package.json'));
const esbuild = pkg('esbuild');
const sass = pkg('sass-embedded');
if (esbuild.version !== '0.27.7' || !sass.info.includes('1.100.0')) throw new Error('Expected esbuild 0.27.7 and sass-embedded 1.100.0');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'dockview-core-'));
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
try {
  const prefix = 'packages/dockview-core';
  const core = path.join(tmp, prefix);
  const git = (args, options = {}) => execFileSync('git', ['-C', checkout, ...args], { maxBuffer: 64 * 1024 * 1024, ...options });
  // Checkout and archive paths may apply end-of-line or export transformations.
  // Read the pinned tree and its raw blobs without consulting those settings.
  const entries = git(['ls-tree', '-rz', revision, '--', prefix + '/src']).toString('utf8')
    .split('\0').filter(Boolean).map(line => {
      const match = /^100(?:644|755) blob ([a-f0-9]{40})\t(.+)$/.exec(line);
      if (!match || !match[2].startsWith(prefix + '/src/') || match[2].split('/').includes('..')) throw new Error('Unexpected source tree entry');
      return { object: match[1], file: match[2] };
    });
  const batch = git(['cat-file', '--batch'], { input: entries.map(e => e.object).join('\n') + '\n' });
  let offset = 0;
  for (const entry of entries) {
    const headerEnd = batch.indexOf(10, offset);
    if (headerEnd < 0) throw new Error('Incomplete blob header');
    const [id, type, bytes] = batch.toString('ascii', offset, headerEnd).split(' ');
    const length = Number(bytes), start = headerEnd + 1;
    if (id !== entry.object || type !== 'blob' || !Number.isSafeInteger(length) || length < 0 || batch[start + length] !== 10) {
      throw new Error('Incomplete or unexpected pinned source blob');
    }
    const file = path.join(tmp, entry.file);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, batch.subarray(start, start + length));
    offset = start + length + 1;
  }
  if (offset !== batch.length) throw new Error('Unexpected trailing blob data');
  const licenseRef = revision + ':' + prefix + '/LICENCE.md';
  const license = git(['cat-file', 'blob', licenseRef]);
  const licenseBlob = git(['rev-parse', licenseRef]).toString('ascii').trim();
  if (licenseBlob !== '7ec9c34314180c0f160839b8fdc80f74d0c2dadd') throw new Error('Unexpected license blob');
  const bundle = esbuild.buildSync({
    absWorkingDir: core, entryPoints: ['src/material/index.ts'], bundle: true,
    format: 'iife', globalName: 'MaterialDockview', target: 'es2022', minify: true,
    legalComments: 'inline', write: false, metafile: true
  });
  if (Object.keys(bundle.metafile.inputs).some(p => !p.startsWith('src/'))) throw new Error('Unexpected dependency outside the MIT core');
  const styles = fs.readdirSync(path.join(core, 'src'), { recursive: true })
    .map(name => name.split(path.sep).join('/')).filter(name => name.endsWith('.scss') && !path.posix.basename(name).startsWith('_')).sort();
  const css = styles.map(name => sass.compile(path.join(core, 'src', name), { style: 'compressed', charset: false }).css).join('\n');
  const files = new Map([
    ['dockview.js', bundle.outputFiles[0].contents],
    ['dockview.css', Buffer.from(css + '\n')],
    ['LICENCE.md', license]
  ]);
  const hashes = Object.fromEntries([...files].map(([name, bytes]) => [name, digest(bytes)]));
  files.set('provenance.json', Buffer.from(JSON.stringify({
    repository, revision, branch: 'material', package: 'packages/dockview-core', entry: 'src/material/index.ts',
    license: 'MIT', licenseBlob, tools: { esbuild: esbuild.version, 'sass-embedded': '1.100.0' }, hashes
  }, null, 2) + '\n'));
  if (mode === '--write') fs.mkdirSync(output, { recursive: true });
  for (const [name, bytes] of files) {
    const file = path.join(output, name);
    if (mode === '--write') fs.writeFileSync(file, bytes);
    else if (!Buffer.from(bytes).equals(fs.readFileSync(file))) throw new Error('Bundle differs: ' + name);
  }
  console.log(mode === '--write' ? 'Wrote verified source bundle.' : 'Pinned source reproduces all bundled bytes.');
} finally { fs.rmSync(tmp, { recursive: true, force: true }); }
