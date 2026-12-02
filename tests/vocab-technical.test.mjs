// Personal wording renames prose but never exact technical text such as host names, paths and identifiers.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const src = fs.readFileSync(fileURLToPath(new URL('../companion/renderer/shared/vocab.js', import.meta.url)), 'utf8');
function load(store = new Map()) {
  const window = { addEventListener() {} };
  const ctx = vm.createContext({ window, document: { body: null }, TextEncoder, localStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) }, console });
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


test('validates the complete bounded document before accepting any entries', () => {
  const v = load();
  const payload = entries => JSON.stringify({ schemaVersion: 1, entries });
  for (const source of [
    '{"schemaVersion":1,"schemaVersion":1,"entries":{"a":"b"}}',
    '{"schemaVersion":1,"entries":{"a":"b","\\u0061":"c"}}',
    '{"schemaVersion":1,"entries":{"constructor":"x"}}',
    '{"schemaVersion":1,"entries":{},"extra":true}',
    payload({ ok: 'valid', bad: { nested: true } }),
    payload({ ['z'.repeat(161)]: 'x' }),
    payload({ phrase: 'x'.repeat(1001) }),
    ' '.repeat(262144) + '{}',
  ]) assert.equal(v.validate(source).ok, false);
  assert.equal(v.validate(payload({ ['😀'.repeat(160)]: '😄'.repeat(1000) })).ok, true);
  assert.equal(v.validate(payload({})).count, 0);
});

test('plural phrases use explicit plural overrides and preserve literal hosts', () => {
  const v = load();
  v._activate({ machine: 'device', label: 'tag', labels: 'custom tags' });
  assert.equal(v.translate('Machines have labels at machines.example'), 'Devices have custom tags at machines.example');
});

test('restart migrates earlier valid cache privately and preserves wording after an invalid replacement', async () => {
  const key = 'mvl-personal-vocabulary';
  const entries = { panel: 'board' };
  const store = new Map([[key, JSON.stringify({ schemaVersion: 1, entries, name: 'example.json', at: '2025-01-01T00:00:00.000Z' })]]);
  const first = load(store);
  first.init();
  assert.equal(first.translate('Panel'), 'Board');
  assert.deepEqual(JSON.parse(store.get(key)), { schemaVersion: 1, entries });
  assert.deepEqual(Object.keys(first.status()).sort(), ['count', 'loaded']);
  assert.equal((await first.loadFile({ name: 'sample.json', text: async () => '{invalid' })).ok, false);
  const restarted = load(store);
  restarted.init();
  assert.equal(restarted.translate('Panel'), 'Board');
  restarted.clear();
  assert.equal(store.has(key), false);
});

test('corrupt caches and ambiguous previous envelopes are purged before activation', () => {
  const key = 'mvl-personal-vocabulary';
  for (const cached of ['broken', '{"schemaVersion":1,"entries":{"panel":"first","panel":"second"},"name":"example.json","at":"earlier"}']) {
    const store = new Map([[key, cached]]);
    const v = load(store);
    v.init();
    assert.equal(v.status().loaded, false);
    assert.equal(store.has(key), false);
    assert.equal(v.translate('Panel'), 'Panel');
  }
});
