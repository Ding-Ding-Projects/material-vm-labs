import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const source = fs.readFileSync(new URL('../companion/renderer/shared/vocab.js', import.meta.url), 'utf8');

test('switching modes preserves saved wording and prevents in-flight imports', async () => {
  let active = false;
  const window = { MVLSchool: { active: () => active } };
  vm.runInNewContext(source, { window });
  const wording = window.MVLVocab;
  wording._activate({ machine: 'box' });
  assert.equal(wording.translate('machine'), 'box');
  let finishRead;
  const pending = wording.loadFile({ name: 'example.json', text: () => new Promise(resolve => { finishRead = resolve; }) });
  active = true;
  finishRead('{"schemaVersion":1,"entries":{"machine":"desk"}}');
  assert.equal((await pending).ok, false);
  assert.equal(wording.translate('machine'), 'machine');
  assert.equal((await wording.loadFile({ name: 'another.json', text: () => assert.fail('unexpected read') })).ok, false);
  active = false;
  assert.equal(wording.translate('machine'), 'box');
});
