import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const source = readFileSync(new URL('../companion/renderer/shared/palette-size.js', import.meta.url), 'utf8');
function attach(storage) {
  const window = {};
  runInNewContext(source, { window, localStorage: storage });
  const button = {
    setAttribute(key, value) { this[key] = value; },
    addEventListener(key, listener) { this[key] = listener; }
  };
  const dialog = { dataset: {}, querySelector: () => button };
  window.MVLPaletteSize.attach(dialog);
  return { dialog, button };
}
test('size choice survives reopening and can be reset', () => {
  const data = new Map();
  const storage = { getItem: data.get.bind(data), setItem: data.set.bind(data) };
  const first = attach(storage);
  assert.equal(first.dialog.dataset.size, 'card');
  first.button.click();
  const second = attach(storage);
  assert.equal(second.dialog.dataset.size, 'full');
  assert.equal(second.button['aria-pressed'], 'true');
  second.button.click();
  assert.equal(attach(storage).dialog.dataset.size, 'card');
});
test('restricted storage preserves the in-session choice', () => {
  const current = attach(null);
  current.button.click();
  assert.equal(current.dialog.dataset.size, 'full');
});
