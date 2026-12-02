'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

test('closed destinations survive upgrades and new destinations open exactly once', () => {
  const data = new Map();
  const window = {};
  const localStorage = {
    getItem: key => data.get(key),
    setItem: (key, value) => data.set(key, value)
  };
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../companion/renderer/shared/tabs.js'), 'utf8'), { window, localStorage });
  const load = pages => window.MVLTabs.store('manager', pages);
  let tabs = load(['machines', 'settings']);
  assert.deepEqual([...tabs.openPages()], ['machines', 'settings']);
  tabs.close('settings');
  tabs = load(['machines', 'settings', 'builds', 'builds']);
  assert.deepEqual([...tabs.openPages()], ['machines', 'builds']);
  tabs.close('builds');
  tabs = load(['settings', 'machines', 'builds']);
  assert.deepEqual([...tabs.closedPages()], ['settings', 'builds']);
  tabs.open('settings');
  assert.deepEqual([...load(['settings', 'machines', 'builds']).openPages()], ['settings', 'machines']);
  tabs.openAll();
  assert.deepEqual([...load(['settings', 'machines', 'builds']).closedPages()], []);
});
