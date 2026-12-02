import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const script = readFileSync(new URL('../companion/renderer/shared/tools/personal-name.js', import.meta.url), 'utf8');
function start() {
  const values = new Map(), events = [];
  const store = { get: (k, fallback) => values.get(k) ?? fallback, set(k, v) { values.set(k, v); return true; }, del: k => values.delete(k) };
  const document = { title: 'Material VM Labs Manager', body: null, addEventListener() {} };
  const window = { MVLPersonalCore: { store, history: { add: (...args) => events.push(args) } } };
  vm.runInNewContext(script, { window, document });
  document.body = { nodeType: 0 };
  return { name: window.MVLPersonal.displayName, document, events, store };
}

test('literal replacement, title changes and one-action reset keep the installed identity', () => {
  const { name, document, events } = start();
  const identity = name.identity;
  name.set("$& Lab");
  assert.equal(document.title, '$& Lab Manager');
  assert.equal(name.label('Welcome to Material VM Labs'), 'Welcome to $& Lab');
  document.title = 'About Material VM Labs';
  name.set('Office');
  assert.equal(document.title, 'About Office');
  name.reset();
  assert.equal(document.title, 'About Material VM Labs');
  assert.equal(name.identity, identity);
  assert.deepEqual(events.map(e => e[1]), ['rename', 'rename', 'reset']);
});

test('failed save and reset preserve the last name and do not record success', () => {
  const { name, events, store } = start();
  name.set('Office');
  store.set = () => false;
  store.del = () => {};
  assert.throws(() => name.set('Desk'), /could not be saved/);
  assert.throws(() => name.reset(), /could not be reset/);
  assert.equal(name.get(), 'Office');
  assert.equal(events.length, 1);
});
