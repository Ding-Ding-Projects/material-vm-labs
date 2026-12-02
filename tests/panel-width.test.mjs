import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

test('a saved sheet width adapts to a narrow window and keyboard reset clears it', () => {
  const storage = new Map([['mvl.panel.sheet', '{"w":720}']]);
  const listeners = new Map();
  const attributes = new Map();
  const edge = {
    dataset: {}, setAttribute: (key, value) => attributes.set(key, value),
    addEventListener: (name, callback) => listeners.set(name, callback)
  };
  let attached;
  const sheet = {
    style: {}, classList: { add() {} }, append(node) { attached = node; },
    querySelector() { return attached; },
    getBoundingClientRect() { return { width: parseFloat(this.style.width) || 500 }; }
  };
  const window = { innerWidth: 320, addEventListener(name, callback) { this[name] = callback; } };
  vm.runInNewContext(readFileSync(new URL('../companion/renderer/shared/panels.js', import.meta.url), 'utf8'), {
    window, document: { createElement: () => edge },
    localStorage: { getItem: k => storage.get(k), setItem: (k, v) => storage.set(k, v) }
  });
  window.MVLPanels.sizable(sheet, { id: 'sheet', min: 360, edge: 'e' });
  assert.equal(sheet.style.width, '288px');
  assert.equal(attributes.get('aria-valuenow'), '288');
  window.innerWidth = 1024;
  window.resize();
  assert.equal(sheet.style.width, '720px');
  listeners.get('keydown')({ key: 'Home', preventDefault() {} });
  assert.equal(sheet.style.width, '');
  assert.deepEqual(JSON.parse(storage.get('mvl.panel.sheet')), {});
});
