import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const tour = require('../companion/renderer/shared/tour.js');

function memoryStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  return { getItem: (k) => (data.has(k) ? data.get(k) : null), setItem: (k, v) => data.set(k, String(v)), data };
}
function zhTable() {
  const ctx = { window: {} };
  vm.runInNewContext(readFileSync(new URL('../companion/renderer/shared/i18n-zh-hk.js', import.meta.url), 'utf8'), ctx);
  return ctx.window.MVLI18nZhHK;
}

test('every app has its tours, and the manager has the workspace tour first, then one per page in tab order', () => {
  assert.deepEqual(Object.keys(tour.TOURS).sort(), ['build', 'docs', 'manager']);
  const ids = tour.tours('manager').map((t) => t.id);
  assert.deepEqual(ids, ['overview', 'machines', 'runners', 'receipts', 'media', 'build', 'docs', 'settings']);
  assert.deepEqual(tour.tours('manager').slice(1).map((t) => t.page), tour.PAGES.map((p) => p[1]));
  for (const app of ['build', 'docs']) assert.equal(tour.tours(app)[0].id, 'main');
  assert.equal(tour.find('manager', 'nope'), null);
});

test('steps keep their declared order, have unique ids and real selectors', () => {
  for (const app of Object.keys(tour.TOURS)) {
    for (const t of tour.tours(app)) {
      assert.ok(t.steps.length >= 2, `${app}/${t.id} has at least two steps`);
      const ids = t.steps.map((s) => s.id);
      assert.equal(new Set(ids).size, ids.length, `${app}/${t.id} step ids are unique`);
      for (const s of t.steps) {
        assert.ok(Array.isArray(s.target) && s.target.length, `${app}/${t.id}/${s.id} names a target`);
        for (const sel of s.target) assert.match(sel, /^[#.[a-z]/i);
        assert.ok(s.title && s.text, `${app}/${t.id}/${s.id} has a title and text`);
      }
    }
  }
  assert.deepEqual(tour.find('manager', 'overview').steps.map((s) => s.id), ['create', 'tabs', 'newtab', 'arrange', 'palette', 'hv', 'pagetours']);
});

test('a missing step is skipped and reported, a revealable one stops the walk', () => {
  const states = ['ok', 'missing', 'missing', 'reveal', 'ok'];
  const st = (i) => states[i];
  assert.deepEqual(tour.resolve(5, 1, 1, st), { index: 3, state: 'reveal', skipped: [1, 2] });
  assert.deepEqual(tour.resolve(5, 0, 1, st), { index: 0, state: 'ok', skipped: [] });
  assert.deepEqual(tour.resolve(5, 2, -1, st), { index: 0, state: 'ok', skipped: [2, 1] });
});

test('running past the end finishes the tour and still reports the skipped steps', () => {
  const st = (i) => (i === 0 ? 'ok' : 'missing');
  assert.deepEqual(tour.resolve(3, 1, 1, st), { index: -1, state: null, skipped: [1, 2] });
  assert.deepEqual(tour.resolve(3, -1, -1, st), { index: -1, state: null, skipped: [] });
  assert.equal(tour.resolve(3, 2, -1, () => 'missing').index, -1, 'Back with nothing earlier stays put');
});

test('keyboard map: Esc closes, arrows move, Enter moves only when it is not on a control', () => {
  assert.equal(tour.keyAction('Escape', false), 'close');
  assert.equal(tour.keyAction('Escape', true), 'close');
  assert.equal(tour.keyAction('ArrowRight', true), 'next');
  assert.equal(tour.keyAction('ArrowLeft', false), 'back');
  assert.equal(tour.keyAction('Enter', false), 'next');
  assert.equal(tour.keyAction('Enter', true), null);
  assert.equal(tour.keyAction(' ', false), null);
  assert.equal(tour.keyAction('Tab', false), null);
});

test('progress is remembered per tour, resumes where it stopped and restarts once finished', () => {
  const store = memoryStorage();
  const p = tour.progress(store, 'manager');
  assert.equal(p.key, 'mvl.tour.manager');
  assert.deepEqual(p.get('machines'), { step: 0, done: false, skipped: [] });
  p.set('machines', { step: 3 });
  p.skip('machines', 'filter'); p.skip('machines', 'filter');
  p.set('runners', { step: 1 });
  const again = tour.progress(store, 'manager');
  assert.equal(again.resumeAt('machines', 5), 3);
  assert.deepEqual(again.get('machines').skipped, ['filter']);
  assert.equal(again.resumeAt('runners', 4), 1);
  again.set('machines', { step: 0, done: true });
  assert.equal(tour.progress(store, 'manager').resumeAt('machines', 5), 0);
  assert.equal(again.resumeAt('receipts', 4), 0);
  assert.equal(again.resumeAt('runners', 1), 0, 'a saved step beyond a shortened tour starts over');
  assert.equal(tour.progress(store, 'build').get('machines').step, 0, 'apps keep separate progress');
});

test('the offer is answered once and survives a reload; unreadable progress starts fresh', () => {
  const store = memoryStorage({ 'mvl.tour.docs': '{not json' });
  const p = tour.progress(store, 'docs');
  assert.equal(p.offered(), false);
  p.markOffered();
  assert.equal(tour.progress(store, 'docs').offered(), true);
  const broken = memoryStorage({ 'mvl.tour.docs': JSON.stringify({ v: 9, tours: [] }) });
  assert.deepEqual(tour.progress(broken, 'docs').get('main'), { step: 0, done: false, skipped: [] });
  const full = { getItem: () => null, setItem: () => { throw new Error('quota'); } };
  assert.doesNotThrow(() => tour.progress(full, 'docs').set('main', { step: 2 }));
});

test('the card sits beside the target, docks full width on a phone and never leaves the window', () => {
  const card = { w: 380, h: 220 };
  const right = tour.place({ left: 20, top: 30, right: 90, bottom: 100 }, card, 1440, 900);
  assert.deepEqual(right, { x: 106, y: 30, side: 'right' });
  const below = tour.place({ left: 1200, top: 100, right: 1400, bottom: 150 }, card, 1440, 900);
  assert.equal(below.side, 'below'); assert.ok(below.x + card.w <= 1440 - 12);
  const above = tour.place({ left: 1200, top: 700, right: 1400, bottom: 880 }, card, 1440, 900);
  assert.equal(above.side, 'above');
  const phone = tour.place({ left: 10, top: 700, right: 380, bottom: 760 }, { w: 366, h: 240 }, 390, 844);
  assert.deepEqual(phone, { x: 12, y: 444, side: 'above' });
  const centre = tour.place(null, card, 1440, 900);
  assert.equal(centre.side, 'centre'); assert.equal(centre.x, 530);
});

test('every tour string has a Hong Kong Cantonese translation', () => {
  const { phrases, rules } = zhTable();
  const missing = [];
  for (const app of Object.keys(tour.TOURS)) for (const t of tour.tours(app)) {
    for (const s of [t.name, ...t.steps.flatMap((x) => [x.title, x.text])]) if (!(s in phrases)) missing.push(s);
  }
  assert.deepEqual(missing, []);
  const rule = (s) => { for (const [re, fn] of rules) { const m = re.exec(s); if (m) return fn(m, (x) => phrases[x] || x); } return null; };
  assert.equal(rule('Step 2 of 6'), '第 2 步，共 6 步');
  assert.equal(rule('Machines page tour'), '「機器」頁導覽');
  assert.equal(rule('Take a tour: Receipts'), '睇下導覽：收據');
  assert.equal(rule('Skipped Hypervisor, Filters: they are not on screen right now.'), '跳咗 Hypervisor（虛擬化平台）、篩選：而家唔喺畫面度。');
});
