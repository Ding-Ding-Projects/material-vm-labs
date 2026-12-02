import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const source = readFileSync(new URL('../companion/renderer/shared/funny.js', import.meta.url), 'utf8');
function load(storage) {
  const window = { MVLI18n: { translate: text => text === 'Ready' ? '準備好' : text } };
  vm.runInNewContext(source, {
    window,
    localStorage: { getItem: key => storage.get(key), setItem: (key, value) => storage.set(key, value) },
    document: { readyState: 'loading', addEventListener() {} }
  });
  return window.MVLFunny;
}

test('serious voice keeps both languages and each saved preference is independent', () => {
  const storage = new Map();
  const voice = load(storage);
  assert.equal(voice.level('en'), 5);
  assert.equal(voice.level('yue'), 5);
  voice.set('en', 1);
  voice.set('yue', 1);
  voice.setEmoji(false);
  const restored = load(storage);
  assert.equal(restored.style('warning', 'Ready', {lang:'bi'}), 'Ready\n準備好');
  assert.equal(restored.style('warning', 'Ready', {lang:'yue'}), '準備好');
  assert.equal(restored.emojiHTML('warning'), '');
  restored.reset('en');
  assert.equal(restored.level('yue'), 1);
  assert.match(restored.style('warning', 'Ready', {lang:'en'}), /Ready/);
  restored.setEmoji(true);
  assert.match(restored.emojiHTML('warning'), /aria-hidden="true"/);
});
