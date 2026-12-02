import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import storage from '../companion/src/manager/storage-folders.js';

test('folder copies verify nested bytes, keep originals, and reject overlapping or occupied targets', async t => {
  const base = await fs.mkdtemp(path.join(os.tmpdir(), 'folder-choice-test-'));
  t.after(() => fs.rm(base, { recursive: true, force: true }));
  const source = path.join(base, 'profile'), target = path.join(base, 'new'), other = path.join(base, 'exports');
  const options = { source, target, other, profile: true, copy: true };
  await fs.mkdir(path.join(source, 'a'), {recursive:true});
  await fs.writeFile(path.join(source, 'a', 'sample'), Buffer.from([0, 8, 255]));
  await fs.mkdir(path.join(source, 'GPUCache'));
  await storage.prepareFolder(options);
  for (const location of [source, target]) assert.deepEqual(await fs.readFile(path.join(location, 'a', 'sample')), Buffer.from([0, 8, 255]));
  assert.deepEqual(await fs.readdir(target), ['a']);
  await assert.rejects(storage.prepareFolder(options), /empty destination/);
  await assert.rejects(storage.prepareFolder({...options, target: path.join(other, 's')}), /cannot overlap/);
  await assert.rejects(storage.prepareFolder({...options, target: path.join(source, 's')}), /cannot contain/);
  await assert.rejects(storage.prepareFolder({...options, protectedRoots: [base]}), /installation/);
});

test('restart applies selected folders and preserves the old profile on copy failure', async t => {
  const base = await fs.mkdtemp(path.join(os.tmpdir(), 'folder-restart-test-'));
  t.after(() => fs.rm(base, {recursive:true,force:true}));
  const defaults = { userData: path.join(base,'profile'), appData: base, downloads: path.join(base,'downloads') };
  const target = path.join(base,'target');
  const applied = {}, errors = [];
  const app = {getPath:key => defaults[key], setPath:(key,value) => {applied[key] = value;}};
  const dialog = {showOpenDialog:async () => ({filePaths:[target]}), showMessageBox: async () => ({response:1}), showErrorBox:(_,message) => errors.push(message)};
  const {default: make} = await import('../companion/src/manager/storage-locations.js');
  const first = make(app,dialog);
  await first.launch();
  await fs.writeFile(path.join(defaults.userData,'example'), 'synthetic');
  await first.choose({}, 'profile', false);
  assert.equal(applied.userData,defaults.userData);
  await make(app,dialog).launch();
  assert.equal(applied.userData,target);
  assert.equal(await fs.readFile(path.join(target,'example'),'utf8'),'synthetic');
  const second = make(app,dialog);
  await second.launch(); await second.choose({}, 'profile', true);
  await make(app,dialog).launch();
  assert.equal(applied.userData,target);
  assert.match(errors.at(-1), /empty destination/);
});
