import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const script = fs.readFileSync(new URL('../companion/renderer/shared/dimsum.js', import.meta.url), 'utf8');
function launch({ done = true, roll = 0, duringPick = () => {} } = {}) {
  const clock = [], cards = [];
  let picks = 0, school = false;
  const node = () => ({ setAttribute() {}, querySelector: () => ({ addEventListener() {} }), classList: { add() {}, remove() {} } });
  const document = { readyState: 'complete', querySelector: () => null, createElement: node,
    getElementById: () => null, body: { append: element => cards.push(element) } };
  const window = { MVLSchool: { active: () => school }, mvlDimsum: { pick: async () => {
    picks++;
    duringPick(() => { school = true; });
    return { en: 'Rice roll', zhHant: '腸粉', dataUrl: '', altEn: 'Rice roll' };
  } } };
  vm.runInNewContext(script, { window, document, location: { pathname: '/manager/index.html' },
    localStorage: { getItem: key => key === 'mvl.onboarding.manager' && done ? '{"done":true}' : null },
    Math: { random: () => roll }, setTimeout: fn => clock.push(fn), requestAnimationFrame() {} });
  return { cards, clock, picks: () => picks };
}

test('startup probability excludes 0.1 and suppresses missing onboarding', async () => {
  assert.equal(launch({ roll: 0.1 }).clock.length, 0);
  const first = launch({ done: false });
  await first.clock.shift()();
  assert.equal(first.picks(), 0);
});

test('school mode becoming active while the catalogue is loading prevents display', async () => {
  const app = launch({ duringPick: activate => activate() });
  await app.clock.shift()();
  assert.equal(app.picks(), 1);
  assert.equal(app.cards.length, 0);
});

test('an eligible launch presents both names, attribution and a dismiss control', async () => {
  const app = launch({ roll: 0.099 });
  await app.clock.shift()();
  assert.equal(app.picks(), 1);
  assert.match(app.cards[0].innerHTML, /Rice roll · 腸粉/);
  assert.match(app.cards[0].innerHTML, /Ding-Ding-Projects\/dim-sum-photos/);
  assert.match(app.cards[0].innerHTML, /Dismiss dim sum surprise/);
});
