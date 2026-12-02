import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import cli from '../companion/src/shared/mvl-cli.js';
import wording from '../companion/src/manager/report-wording.js';

test('golden setup accepts only a repository name while per-instance local setup retains its stdin option', () => {
  assert.deepEqual(cli.buildArgs('golden-setup', { repo: 'synthetic' }), [
    'golden',
    'setup',
    '--repo',
    'synthetic',
  ]);
  assert.throws(() => cli.buildArgs('golden-setup', { repo: 'synthetic', secret: 'fixture' }));
  assert.throws(() => cli.buildArgs('golden-setup', { adminPassword: 'fixture' }));
  assert.throws(() => cli.buildArgs('golden-words', { clear: true }));
  assert.ok(
    cli
      .buildArgs('dc', { name: 'sample', domain: 'example.test', secret: 'fixture' })
      .includes('--password-stdin'),
  );
});

test('the native picker and clear actions use only bundled local functions and return no selected data', {
  skip: process.platform !== 'win32',
}, async () => {
  const temp = mkdtempSync(path.join(os.tmpdir(), 'wording-native-test-'));
  const old = Object.getOwnPropertyDescriptor(process, 'resourcesPath');
  try {
    Object.defineProperty(process, 'resourcesPath', { configurable: true, value: temp });
    const root = path.join(temp, 'report-wording'),
      priv = path.join(root, 'Private'),
      source = path.join(temp, 'synthetic.json');
    mkdirSync(priv, { recursive: true });
    mkdirSync(path.join(root, 'Golden'));
    writeFileSync(path.join(root, 'Golden', 'golden-local-words.mjs'), '// Fixture only');
    for (const name of ['Common.ps1', 'Golden.ps1']) writeFileSync(path.join(priv, name), '# Fixture only');
    writeFileSync(
      path.join(priv, 'GoldenReport.ps1'),
      `
function Set-MvlGoldenWords {
  param([string]$From,[switch]$Clear)
  if ($Clear) { [IO.File]::WriteAllText((Join-Path (Get-Location) 'observed'),'cleared') }
  else { if ([IO.File]::ReadAllText($From) -ne 'synthetic input') {throw 'bad fixture'}; [IO.File]::WriteAllText((Join-Path (Get-Location) 'observed'),'set') }
  return @{localOnly=$true}
}`,
    );
    writeFileSync(source, 'synthetic input');
    const options = {
      app: { isPackaged: true },
      win: {},
      dialog: { showOpenDialog: async () => ({ canceled: false, filePaths: [source] }) },
      mode: 'en',
    };
    assert.deepEqual(await wording.setWording({ ...options, clear: false }), { ok: true });
    assert.equal(readFileSync(path.join(root, 'observed'), 'utf8'), 'set');
    assert.deepEqual(await wording.setWording({ ...options, clear: true }), { ok: true });
    assert.equal(readFileSync(path.join(root, 'observed'), 'utf8'), 'cleared');
  } finally {
    if (old) Object.defineProperty(process, 'resourcesPath', old);
    else delete process.resourcesPath;
    rmSync(temp, { recursive: true, force: true });
  }
});
