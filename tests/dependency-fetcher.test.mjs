import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test } from 'node:test';
import { verifyManifest } from '../scripts/dependency-manifest.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));

test('the Windows build tools have exact portable SHA-256 pins', () => {
  const manifest = JSON.parse(readFileSync(join(root, 'dependencies.json'), 'utf8'));
  assert.deepEqual(verifyManifest(manifest), { ok: true, errors: [] });
  const tools = manifest.dependencies.filter(({ platform }) => platform === 'win-x64');
  assert.deepEqual(tools.map(({ name }) => name).sort(), ['dotnet-sdk', 'git', 'nodejs']);
  for (const tool of tools) {
    assert.equal(tool.status, undefined);
    assert.equal(tool.archive, 'zip');
    assert.match(tool.sha256, /^[a-f0-9]{64}$/);
  }
});

test('offline Windows bootstrap exits nonzero without publishing the PATH of an empty cache',
  { skip: process.platform !== 'win32' || process.arch !== 'x64' }, () => {
    const cache = mkdtempSync(join(tmpdir(), 'mvl-deps-test-'));
    const pathFile = join(cache, 'path.txt');
    const powershell = join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
    try {
      const result = spawnSync(powershell, [
        '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File',
        join(root, 'scripts', 'download-dependencies.ps1'),
        '-SkipPackages', '-Offline', '-PathFile', pathFile,
      ], { env: { ...process.env, LOCALAPPDATA: cache }, encoding: 'utf8', timeout: 30_000 });
      assert.ifError(result.error);
      assert.equal(result.status, 1, result.stdout + result.stderr);
      assert.match(result.stdout, /Offline: nodejs .* has no verified copy/);
      assert.doesNotMatch(result.stdout, /Downloading/);
      assert.equal(existsSync(pathFile), false);
    } finally {
      rmSync(cache, { force: true, recursive: true });
    }
  });
