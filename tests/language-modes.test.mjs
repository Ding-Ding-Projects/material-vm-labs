import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const shared = new URL('../companion/renderer/shared/', import.meta.url);
function page(storage) {
  const events = new Map();
  const window = { addEventListener: (event, handler) => events.set(event, handler) };
  const document = {
    title: 'Settings', head: { append() {} }, body: { nodeType: 1, hasAttribute: () => false,
      closest: () => null, querySelectorAll: () => [] },
    documentElement: { dataset: {} }, getElementById: () => null, createElement: () => ({}),
    createTreeWalker: () => ({ nextNode: () => null })
  };
  const context = vm.createContext({ window, document, localStorage: storage,
    NodeFilter: {}, MutationObserver: class { observe() {} disconnect() {} } });
  for (const file of ['i18n-zh-hk.js', 'i18n.js'])
    vm.runInContext(fs.readFileSync(new URL(file, shared), 'utf8'), context);
  window.MVLI18n.init();
  return { language: window.MVLI18n, document, events };
}

test('saved choices reach new and existing windows, including clearing the preference', () => {
  const values = new Map();
  const storage = { getItem: key => values.get(key) ?? null, setItem: (k, v) => values.set(k, v) };
  const first = page(storage);
  const other = page(storage);
  for (const mode of ['yue', 'bi', 'en']) {
    first.language.setMode(mode);
    const fresh = page(storage);
    assert.equal(fresh.language.mode(), mode);
    other.events.get('storage')({ storageArea: storage, key: 'mvl-lang' });
    assert.equal(other.document.documentElement.dataset.lang, mode);
    assert.equal(other.document.title, fresh.document.title);
    assert.equal(other.document.documentElement.lang, mode === 'yue' ? 'zh-HK' : 'en');
  }
  other.language.setMode('bi');
  values.clear();
  other.events.get('storage')({ storageArea: storage, key: null });
  assert.equal(other.document.title, 'Settings');
  assert.equal(other.language.mode(), 'en');
});
