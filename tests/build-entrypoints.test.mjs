import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

test('root build entrypoints respect quiet and explicit run flags and propagate child results', {
  skip: process.platform !== 'win32'
}, () => {
  const root = mkdtempSync(join(tmpdir(), "mvl build's path "));
  try {
    mkdirSync(join(root, 'scripts'));
    for (const file of ['build.bat', 'build-installer.bat', 'scripts/build-elevation.ps1']) {
      copyFileSync(new URL(`../${file}`, import.meta.url), join(root, file));
    }
    writeFileSync(join(root, 'download-dependencies.bat'), '@echo deps:%*\r\n@exit /b %TEST_FETCH_EXIT%\r\n');
    writeFileSync(join(root, 'scripts/build.ps1'), 'param([switch]$SkipCompanion)\nWrite-Output "core:$SkipCompanion"\nexit $env:TEST_BUILD_EXIT');
    writeFileSync(join(root, 'scripts/build-companion.ps1'), 'param([string]$Mode)\nWrite-Output "companion:$Mode"\nexit 43');
    writeFileSync(join(root, 'scripts/run-after-build.ps1'), 'Write-Output "launch"\nexit 47');

    function run(command, extra = {}) {
      const result = spawnSync(process.env.ComSpec || 'cmd.exe', ['/d', '/c', command], {
        cwd: root, windowsHide: true, timeout: 10000, encoding: 'utf8',
        env: { ...process.env, SILENT: '', RUN_AFTER_BUILD: '', TEST_FETCH_EXIT: '0', TEST_BUILD_EXIT: '0', ...extra }
      });
      assert.ifError(result.error);
      return result;
    }

    let result = run('build.bat --run /s');
    assert.equal(result.status, 47, result.stderr);
    assert.match(result.stdout, /deps:\/s\s+core:False\s+launch/);

    result = run('build.bat', { SILENT: '1' });
    assert.equal(result.status, 0, result.stderr);
    assert.doesNotMatch(result.stdout, /launch|Open the built/);

    result = run('build.bat /run --silent', { TEST_BUILD_EXIT: '37' });
    assert.equal(result.status, 37, result.stderr);
    assert.doesNotMatch(result.stdout, /launch/);

    result = run('build-installer.bat --silent', { TEST_FETCH_EXIT: '31' });
    assert.equal(result.status, 31, result.stderr);
    assert.doesNotMatch(result.stdout, /core:|companion:/);

    result = run('build-installer.bat /s');
    assert.equal(result.status, 43, result.stderr);
    assert.match(result.stdout, /deps:\/s\s+core:True\s+companion:installer/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
