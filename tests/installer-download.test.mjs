// The Home page's download button appears only for a verified installer: the exact release asset
// URL, GitHub's own SHA-256 digest, a published (not draft) release. Otherwise it is absent.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { validateManifest } from '../scripts/release-manifest.mjs';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const REPO = 'Ding-Ding-Projects/material-vm-labs';
const sha = 'a'.repeat(64);
const good = () => ({ tag: 'v0.2.0', version: '0.2.0', verified: true, publishedAt: '2026-12-10T10:00:00Z', verifiedAt: '2026-12-10T10:05:00Z', assets: [{ role: 'installer', platform: 'windows-x64', name: 'MaterialVmLabsSetup.exe', url: `https://github.com/${REPO}/releases/download/v0.2.0/MaterialVmLabsSetup.exe`, size: 91234567, sha256: sha, githubDigest: 'sha256:' + sha }] });

test('only a verified, published installer with its exact asset URL and GitHub digest is accepted', () => {
  assert.equal(validateManifest(good(), REPO).ok, true);
  const bad = [
    [(m) => { m.verified = false; }, /not marked verified/],
    [(m) => { m.draft = true; }, /draft/],
    [(m) => { m.assets[0].url = `https://github.com/${REPO}/releases/latest`; }, /asset's own address/],
    [(m) => { m.assets[0].url = 'https://example.com/MaterialVmLabsSetup.exe'; }, /asset's own address/],
    [(m) => { m.assets[0].githubDigest = null; }, /digest GitHub publishes/],
    [(m) => { m.assets[0].githubDigest = 'sha256:' + 'b'.repeat(64); }, /digest GitHub publishes/],
    [(m) => { m.assets = []; }, /no Windows installer/],
    [(m) => { m.tag = 'latest'; }, /version tag/]
  ];
  for (const [f, re] of bad) { const m = good(); f(m); const v = validateManifest(m, REPO); assert.equal(v.ok, false); assert.match(v.reason, re); }
});

test('the built Home page offers the verified installer, and only then', { timeout: 300000 }, () => {
  let marked = true; try { execFileSync(process.execPath, ['-e', "import('marked')"], { cwd: root, stdio: 'ignore' }); } catch { marked = false; }
  if (!marked) return;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mvl-manifest-'));
  const file = path.join(dir, 'm.json'); fs.writeFileSync(file, JSON.stringify(good()));
  execFileSync(process.execPath, [path.join(root, 'scripts/build-site.mjs')], { cwd: root, env: Object.assign({}, process.env, { MVL_RELEASE_MANIFEST: file, GITHUB_REPOSITORY: REPO }), stdio: 'ignore' });
  const home = fs.readFileSync(path.join(root, 'site/dist/index.html'), 'utf8');
  assert.match(home, new RegExp(`href="https://github.com/${REPO}/releases/download/v0.2.0/MaterialVmLabsSetup.exe" download><span class="ms ic" data-icon="download" aria-hidden="true"></span>Download 0.2.0 for Windows`));
  assert.match(home, new RegExp(sha));
  assert.doesNotMatch(home, /releases\/latest/);
  execFileSync(process.execPath, [path.join(root, 'scripts/build-site.mjs')], { cwd: root, env: Object.assign({}, process.env, { MVL_RELEASE_MANIFEST: path.join(dir, 'missing.json'), GITHUB_REPOSITORY: REPO }), stdio: 'ignore' });
  const plain = fs.readFileSync(path.join(root, 'site/dist/index.html'), 'utf8');
  assert.doesNotMatch(plain, /Download [\d.]+ for Windows/); assert.match(plain, /No verified installer is published yet/);
});
