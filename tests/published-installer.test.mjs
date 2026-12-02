import test from 'node:test';
import assert from 'node:assert/strict';
import { installerFromRelease, publishedInstaller } from '../scripts/published-installer.mjs';

const repo = 'sample/project';
const tagName = 'v1.0.0';
const name = 'MaterialVmLabsSetup.exe';
const url = `https://github.com/${repo}/releases/download/${tagName}/${name}`;
const asset = { name, url, state: 'uploaded', size: 10, digest: 'sha256:' + 'a'.repeat(64) };
const release = { tagName, isDraft: false, isPrerelease: false, assets: [asset] };

test('only the version-specific uploaded installer qualifies', () => {
  assert.equal(installerFromRelease(repo, release).url, url);
  for (const changes of [{isDraft:true}, {isPrerelease:true}, {assets:[{...asset, url:'https://example.com'}]},
    {assets:[asset, asset]}, {assets:[{...asset, digest:null}]}, {assets:[{...asset, size:0}]}]) {
    assert.equal(installerFromRelease(repo, {...release, ...changes}).state, 'unavailable');
  }
});

test('a release without the installer differs from a transport failure', () => {
  assert.equal(installerFromRelease(repo, {...release, assets:[]}).state, 'missing');
  assert.equal(publishedInstaller(repo, () => []).state, 'missing');
  assert.equal(publishedInstaller(repo, () => { throw Error('offline'); }).state, 'unavailable');
});
