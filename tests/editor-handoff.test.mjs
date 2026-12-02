import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import editor from '../companion/src/shared/editor-ipc.js';

test('manager references cannot traverse a directory link to an unrelated folder', (t) => {
  const parent = fs.mkdtempSync(path.join(os.tmpdir(), 'editor-target-'));
  t.after(() => fs.rmSync(parent, { recursive: true, force: true }));
  const owned = path.join(parent, 'owned');
  const outside = path.join(parent, 'outside');
  fs.mkdirSync(owned);
  fs.mkdirSync(outside);
  fs.writeFileSync(path.join(outside, 'fixture.txt'), 'sample');
  fs.symlinkSync(outside, path.join(owned, 'link'), 'junction');
  assert.equal(editor.checkTarget(path.join(owned, 'link', 'fixture.txt'), [owned]).ok, false);
});

test('custom editor choices accept supported names and reject other executable names', (t) => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), 'editor-choice-'));
  t.after(() => fs.rmSync(folder, { recursive: true, force: true }));
  for (const [name, expected] of [['Code.exe', true], ['unrelated.exe', false]]) {
    const fixture = path.join(folder, name);
    fs.writeFileSync(fixture, 'inert fixture');
    assert.equal(editor.validateCustom(fixture, 'win32').ok, expected);
  }
});
