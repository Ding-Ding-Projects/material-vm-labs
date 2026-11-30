// Personal wording renames prose but never exact technical text such as host names, paths and identifiers.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const src = fs.readFileSync(fileURLToPath(new URL('../companion/renderer/shared/vocab.js', import.meta.url)), 'utf8');
function load() {
  const window = {};
  const store = new Map();
  const ctx = vm.createContext({ window, localStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) }, console });
  vm.runInContext(src, ctx);
  const v = window.MVLVocab;
  v._activate({ software: 'app', machine: 'box' });
  return v;
}

test('prose is renamed, including at the end of a sentence and with a capital', () => {
  const v = load();
  assert.equal(v.translate('Install the software on this machine.'), 'Install the app on this box.');
  assert.equal(v.translate('Software ready'), 'App ready');
  assert.equal(v.translate('(software)'), '(app)');
});

test('host names, URLs, paths, file names and identifiers keep their exact spelling', () => {
  const v = load();
  for (const t of [
    'from software-static.download.prss.microsoft.com',
    'https://example.test/software/setup.exe',
    'C:\\Program Files\\software\\machine.exe',
    'software_setup.exe',
    'user@software.test',
    'key=software',
  ]) assert.equal(v.translate(t), t, t);
});

test('a technical token next to prose leaves the prose renamed', () => {
  const v = load();
  assert.equal(v.translate('Software from software-static.download.prss.microsoft.com'), 'App from software-static.download.prss.microsoft.com');
});
