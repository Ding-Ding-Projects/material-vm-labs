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
  const archive = path.join(tmp, 'source.tar');
  execFileSync('git', ['-C', checkout, 'archive', '--format=tar', '--output', archive, revision, '--', prefix + '/src', prefix + '/LICENCE.md']);
  execFileSync('tar', ['-xf', archive, '-C', tmp]);
  const core = path.join(tmp, prefix);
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
    ['LICENCE.md', fs.readFileSync(path.join(core, 'LICENCE.md'))]
  ]);
  const hashes = Object.fromEntries([...files].map(([name, bytes]) => [name, digest(bytes)]));
  files.set('provenance.json', Buffer.from(JSON.stringify({
    repository, revision, branch: 'material', package: 'packages/dockview-core', entry: 'src/material/index.ts',
    license: 'MIT', tools: { esbuild: esbuild.version, 'sass-embedded': '1.100.0' }, hashes
  }, null, 2) + '\n'));
  if (mode === '--write') fs.mkdirSync(output, { recursive: true });
  for (const [name, bytes] of files) {
    const file = path.join(output, name);
    if (mode === '--write') fs.writeFileSync(file, bytes);
    else if (!Buffer.from(bytes).equals(fs.readFileSync(file))) throw new Error('Bundle differs: ' + name);
  }
  console.log(mode === '--write' ? 'Wrote verified source bundle.' : 'Pinned source reproduces all bundled bytes.');
} finally { fs.rmSync(tmp, { recursive: true, force: true }); }

