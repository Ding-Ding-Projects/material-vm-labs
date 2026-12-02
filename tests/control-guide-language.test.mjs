import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import registry from '../companion/renderer/shared/tools/guidance-registry.js';

test('every manager guidance entry translates its explanation and accessible names', () => {
  const phrases = {};
  const context = { window: { MVLI18nZhHK: { phrases }, MVLGuidanceRegistry: registry } };
  for (const file of ['guidance-zh-hk.js', 'guidance-control-locale.js']) {
    const url = new URL('../companion/renderer/shared/tools/' + file, import.meta.url);
    vm.runInNewContext(fs.readFileSync(url, 'utf8'), context);
  }
  for (const { title, explain } of registry.CONTROLS) {
    assert.match(phrases[explain], /[\u3400-\u9fff]/u);
    for (const name of [`About ${title}: explanation, steps and practice`, `Close the guide for ${title}`, `Practice area for ${title}`]) {
      assert.ok(phrases[name].includes(phrases[title]), name);
    }
  }
});
