import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const source = name => readFileSync(new URL('../companion/renderer/shared/' + name, import.meta.url), 'utf8');

test('model fit evidence edits the same overhead consumed by the installed-model calculation', () => {
  const page = source('tools/system-suites-ollama.js');
  assert.match(page, /Fit evidence[\s\S]*?<\/ul>\$\{overheadEditor\(\)\}/);
  assert.match(page, /How the fit verdict is worked out[\s\S]*?\$\{overheadEditor\(\)\}/);
  assert.match(page, /S\.value\(editor, 'overhead'\)[\s\S]*?api\.setOverhead\(value\)/);
});

test('skipped wording restores use the Settings file validator and local storage path', () => {
  const page = source('tools/manager-p1-history.js');
  assert.match(page, /s\.key === 'vocabulary'[^\n]*data-save-replacement/);
  assert.match(page, /root\.MVLVocab\.loadFile\(input\.files\[0\]\)/);
  assert.match(source('vocab.js'), /await loadFile\(f\)/);
});
