'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { advance, quiet } = require('../companion/renderer/shared/household-reminder');
const hour = 3600000;
test('first use, a second serialized claim, restart and a long absence', () => {
  const state = { enabled: true, last: 100, hours: 3 };
  assert.equal(advance(state, 3 * hour, false), false);
  assert.equal(advance(state, 100 + 3 * hour, false), true);
  assert.equal(advance(structuredClone(state), 101 + 3 * hour, false), false);
  assert.equal(advance(state, 200 * hour, false), true);
  assert.equal(advance(state, 200 * hour, false), false);
});
test('quiet delivery advances the clock, later intervals and disabled state hold', () => {
  const state = { enabled: true, last: 0, hours: 5, quietStart: '23:00', quietEnd: '06:00' };
  assert.equal(quiet(state, new Date(2025, 6, 1, 1)), true);
  assert.equal(quiet(state, new Date(2025, 6, 1, 6)), false);
  assert.equal(advance(state, 5 * hour, true), false);
  assert.equal(advance(state, 6 * hour, false), false);
  assert.equal(advance(state, 10 * hour, false), true);
  state.enabled = false;
  assert.equal(advance(state, 20 * hour, false), false);
});
