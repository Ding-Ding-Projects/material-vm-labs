import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import locations from '../companion/src/shared/data-locations.js';

function mockApp(root) {
  const paths = { appData: root, userData: path.join(root, 'original') };
  return { getPath: key => paths[key], setPath: (key, value) => { paths[key] = value; } };
}

test('the three companion profiles are isolated and share only the selected workspace store', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mvl-workspace-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const profiles = new Set();
  const shared = new Set();
  for (const role of ['manager', 'docs', 'build']) {
    const app = mockApp(root);
    locations.configure(app, role, ['--workspace-folder', root]);
    profiles.add(app.getPath('userData'));
    assert.equal(app.getPath('userData'), app.getPath('sessionData'));
    shared.add(locations.sharedDirectory(app));
    const reopened = mockApp(root);
    locations.configure(reopened, role, ['--workspace-folder=' + root]);
    assert.equal(reopened.getPath('userData'), app.getPath('userData'));
  }
  assert.equal(profiles.size, 3);
  assert.deepEqual([...shared], [path.join(root, 'Material VM Labs Workspace', 'shared')]);
  assert.equal(fs.existsSync(path.join(root, 'Material VM Labs Shared')), false);
});

test('default manager and shared paths retain their original locations', () => {
  const app = mockApp(os.tmpdir());
  locations.configure(app, 'manager', []);
  assert.equal(app.getPath('userData'), path.join(os.tmpdir(), 'original'));
  assert.equal(locations.sharedDirectory(app), path.join(os.tmpdir(), 'Material VM Labs Shared'));
});

test('unknown existing workspace contents and ambiguous selections are refused', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mvl-workspace-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const child = path.join(root, 'Material VM Labs Workspace');
  fs.mkdirSync(child);
  assert.throws(() => locations.configure(mockApp(root), 'docs', ['--workspace-folder', root]));
  assert.deepEqual(fs.readdirSync(child), []);
  assert.throws(() => locations.workspaceArgument(['--workspace-folder', root, '--workspace-folder', root]));
  assert.throws(() => locations.workspaceArgument(['--workspace-folder', 'relative']));
});
