// The .NET SDK dependency installs itself instead of stopping lab machine creation.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const sdk = read('src/MaterialVmLabs/Private/DotnetSdk.ps1');
const owner = read('src/MaterialVmLabs/Private/Owner.ps1');
const build = read('scripts/build.ps1');

test('creating an owner machine installs the .NET SDK instead of throwing', () => {
  assert.match(owner, /\$dotnet = Install-MvlDotnetSdk/);
  assert.doesNotMatch(owner, /needs the \.NET SDK \(dependency\): choco install/);
});

test('the build script uses the same installer', () => {
  assert.match(build, /DotnetSdk\.ps1/);
  assert.match(build, /\$dotnetExe = Install-MvlDotnetSdk/);
});

test('the official installer runs only after its Microsoft signature is valid', () => {
  const check = sdk.indexOf('Get-AuthenticodeSignature');
  const run = sdk.indexOf('-Channel "$script:MvlDotnetSdkMajor.0" -InstallDir');
  assert.ok(check > 0 && run > check);
  assert.match(sdk, /O=Microsoft Corporation/);
  assert.match(sdk, /-NoPath/);
});

test('the installer is per user and falls back to winget then Chocolatey with an exact reason', () => {
  assert.match(sdk, /Join-Path \(Join-Path \$base 'deps'\) 'dotnet'/);
  assert.ok(sdk.indexOf('winget.exe') < sdk.indexOf('choco.exe'));
  assert.match(sdk, /could not be installed automatically: /);
});

test('an SDK is required, not only a runtime', () => {
  assert.match(sdk, /--list-sdks/);
});
