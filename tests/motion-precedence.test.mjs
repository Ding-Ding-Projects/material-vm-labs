import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import test from 'node:test';

test('accessibility preferences suspend motion without overwriting editor settings', () => {
  const values = new Map();
  const root = { dataset: { reduceMotion: 'false' }, style: { setProperty: (k, v) => values.set(k, v) } };
  let systemChanged;
  let attributesChanged;
  const media = { matches: true, addEventListener: (_, cb) => { systemChanged = cb; } };
  const notice = {};
  const window = { matchMedia: () => media };
  const document = { documentElement: root, addEventListener() {}, querySelectorAll: () => [notice] };
  class Observer {
    constructor(cb) { attributesChanged = cb; }
    observe() {}
  }
  const storage = new Map();
  const localStorage = { getItem: k => storage.get(k), setItem: (k, v) => storage.set(k, v) };
  runInNewContext(readFileSync(new URL('../companion/renderer/shared/motion.js', import.meta.url), 'utf8'),
    { window, document, MutationObserver: Observer, localStorage });
  window.MVLMotion.setProfile('Playful');
  assert.equal(values.get('--mv-page-dur'), '0ms');
  assert.equal(notice.hidden, false);
  media.matches = false;
  systemChanged();
  assert.notEqual(values.get('--mv-page-dur'), '0ms');
  assert.equal(notice.hidden, true);
  root.dataset.adhdLowStimulation = 'on';
  attributesChanged();
  assert.equal(root.dataset.motion, 'off');
  delete root.dataset.adhdLowStimulation;
  root.dataset.reduceMotion = 'true';
  attributesChanged();
  assert.equal(root.dataset.motion, 'off');
  assert.equal(window.MVLMotion.get().profile, 'Playful');
  assert.equal(JSON.parse(storage.get('mvl-motion')).profile, 'Playful');
});
