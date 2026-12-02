import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const companion = fileURLToPath(new URL('../', import.meta.url));
const requireCompanion = createRequire(new URL('../package.json', import.meta.url));
const C = requireCompanion('./renderer/shared/tools/data-tools-core.js');

test('the packaged companions require local assets, matching documentation, and bundled source', async (t) => {
  const { inspectApplication } = await import('./inspect-package.mjs');
  const { createPackage } = requireCompanion('@electron/asar');
  const root = mkdtempSync(join(tmpdir(), 'mvl-package-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const app = join(root, 'app');
  const generated = join(app, 'generated');
  mkdirSync(generated, { recursive: true });
  for (const dir of ['src', 'renderer']) cpSync(join(companion, dir), join(app, dir), { recursive: true });

  const version = '1.2.3';
  const manifest = { version, commit: 'abc' };
  const files = { 'build.bat': 'YWJj', 'build-installer.bat': 'ZGVm' };
  writeFileSync(join(app, 'package.json'), JSON.stringify({ version, main: 'src/manager/main.js' }));
  writeFileSync(join(generated, 'docs.json'), JSON.stringify({ ...manifest, docs: [{ id: 'intro' }] }));
  writeFileSync(join(generated, 'source.bundle.json'), JSON.stringify({ manifest, files }));
  writeFileSync(join(generated, 'source-manifest.json'), JSON.stringify(manifest));

  const good = join(root, 'good.asar');
  await createPackage(app, good);
  assert.doesNotThrow(() => inspectApplication(good, 'manager', version, generated));
  assert.throws(() => inspectApplication(good, 'docs', version, generated), /expected the docs entry point/);

  const docs = join(generated, 'docs.json');
  const originalDocs = readFileSync(docs);
  writeFileSync(docs, '{}');
  assert.throws(() => inspectApplication(good, 'manager', version, generated), /generated\/docs.json differs/);
  writeFileSync(docs, originalDocs);

  const font = join(app, 'renderer', 'shared', 'fonts', 'RobotoFlex-latin.woff2');
  rmSync(font);
  const broken = join(root, 'missing-font.asar');
  await createPackage(app, broken);
  assert.throws(() => inspectApplication(broken, 'manager', version, generated), /cannot read .*RobotoFlex-latin\.woff2/);
});

test('the Squirrel full package rejects missing or byte-different payloads', async (t) => {
  const { inspectFullPackage } = await import('./inspect-package.mjs');
  const root = mkdtempSync(join(tmpdir(), 'mvl-full-package-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const name = 'resources/app.asar';
  const loose = join(root, name);
  mkdirSync(dirname(loose), { recursive: true });
  writeFileSync(loose, 'expected');

  async function packageWith(file, entries) {
    const target = join(root, file);
    writeFileSync(target, await C.buildZip(entries, { method: 'store' }));
    return target;
  }
  const matching = await packageWith('matching.nupkg', [{ name: `lib/net45/${name}`, bytes: Buffer.from('expected') }]);
  await inspectFullPackage(matching, root, [name]);
  const changed = await packageWith('changed.nupkg', [{ name: `lib/net45/${name}`, bytes: Buffer.from('replaced') }]);
  await assert.rejects(inspectFullPackage(changed, root, [name]), /bytes differ/);
  const missing = await packageWith('missing.nupkg', [{ name: 'lib/net45/en-US.pak', bytes: Buffer.from('unrelated') }]);
  await assert.rejects(inspectFullPackage(missing, root, [name]), /missing or mismatched/);
});
