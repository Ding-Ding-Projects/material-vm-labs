import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import test from 'node:test';

const source = readFileSync(new URL('../companion/renderer/shared/notify.js', import.meta.url), 'utf8');
function renderer(storage, hasDevice = true) {
  const frequencies = [], events = {};
  const gain = () => ({ gain: { setValueAtTime() {}, exponentialRampToValueAtTime() {} }, connect(node) { return node; } });
  class AudioContext {
    state = 'running';
    currentTime = 10;
    createGain = gain;
    createOscillator() {
      return { frequency: {}, connect(node) { return node; }, start() { frequencies.push(this.frequency.value); }, stop() {} };
    }
  }
  const window = { AudioContext: hasDevice ? AudioContext : undefined };
  const localStorage = { getItem: k => storage.get(k), setItem: (k, v) => storage.set(k, v) };
  const document = { createElement: () => ({ querySelectorAll: () => [], addEventListener: (k, f) => { events[k] = f; } }) };
  vm.runInNewContext(source, { window, localStorage, document });
  window.MVLNotify.control();
  return { notify: window.MVLNotify, frequencies, set(key, value) {
    events.change({ target: { dataset: { p: key }, type: typeof value === 'boolean' ? 'checkbox' : 'text', checked: value, value, checkValidity: () => true } });
  } };
}
test('outcome cues are serialized, background notices are silent, and visual results survive missing audio', () => {
  const r = renderer(new Map());
  r.notify.push({ kind: 'info', title: 'Update' });
  assert.equal(r.frequencies.length, 0);
  r.notify.push({ kind: 'success', title: 'Installed' });
  r.notify.push({ kind: 'success', title: 'Installed' });
  assert.deepEqual(r.frequencies, [523, 659, 784]);
  const unavailable = renderer(new Map(), false);
  unavailable.notify.push({ kind: 'error', title: 'Operation stopped' });
  assert.equal(unavailable.notify.list()[0].title, 'Operation stopped');
});
test('mute, zero volume and quiet hours take effect immediately and survive reopening', () => {
  const storage = new Map();
  const r = renderer(storage);
  r.set('sounds', false);
  r.notify.tone('error');
  assert.equal(r.frequencies.length, 0);
  const next = renderer(storage);
  next.notify.tone('error');
  assert.equal(next.frequencies.length, 0);
  next.set('sounds', true);
  next.set('volume', '0');
  next.notify.tone('error');
  next.set('quietStart', '09:00');
  next.set('quietEnd', '09:00');
  next.set('quiet', true);
  next.set('volume', '80');
  next.notify.tone('error');
  assert.equal(next.frequencies.length, 0);
  next.set('quiet', false);
  next.notify.tone('error');
  assert.deepEqual(next.frequencies, [392, 311]);
});
