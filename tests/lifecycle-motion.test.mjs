// Machine lifecycle moments (design/canvases/10-soft-glass/LifecycleMotion.dc.html): the files exist,
// the manager loads them, every moment has its keyframes, motion off and reduced motion stop them,
// and the manager plays them from the job completion path for create, start, stop, reset and destroy.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const JS = 'companion/renderer/shared/lifecycle.js';
const CSS = 'companion/renderer/shared/lifecycle.css';

test('lifecycle.js and lifecycle.css exist and the manager loads them after the shared files', () => {
  assert.ok(fs.existsSync(path.join(root, JS)), JS);
  assert.ok(fs.existsSync(path.join(root, CSS)), CSS);
  assert.ok(fs.existsSync(path.join(root, 'design/canvases/10-soft-glass/LifecycleMotion.dc.html')), 'the design board is checked in');
  const html = read('companion/renderer/manager/index.html');
  const css = html.indexOf('href="../shared/lifecycle.css"');
  assert.ok(css > 0, 'manager/index.html links lifecycle.css');
  for (const shared of ['glass.css', 'glass-screens.css', 'motion.css']) assert.ok(css > html.indexOf(`href="../shared/${shared}"`), `lifecycle.css loads after ${shared}`);
  const js = html.indexOf('src="../shared/lifecycle.js"');
  assert.ok(js > 0, 'manager/index.html loads lifecycle.js');
  assert.ok(js < html.indexOf('src="app.js"'), 'lifecycle.js loads before app.js');
});

test('the stylesheet has keyframes for all six moments', () => {
  const css = read(CSS), js = read(JS);
  const frames = new Set([...css.matchAll(/@keyframes\s+([\w-]+)/g)].map((m) => m[1]));
  const need = {
    create: ['lc-assemble', 'lc-sweep', 'lc-spin-up'],
    start: ['lc-ripple', 'lc-light', 'lc-glow'],
    stop: ['lc-drain', 'lc-settle'],
    reset: ['lc-rewind', 'lc-sweep-back'],
    snapshot: ['lc-flash', 'lc-shutter'],
    destroy: ['lc-crack', 'lc-fall']
  };
  for (const [kind, names] of Object.entries(need)) {
    for (const n of names) assert.ok(frames.has(n), `${kind}: @keyframes ${n}`);
    assert.ok(new RegExp('\\.lc-' + kind + '\\b').test(css) || js.includes(`kind === '${kind}'`), `${kind}: a .lc-${kind} rule or its own elements in lifecycle.js`);
  }
  // Every keyframe that is defined is used.
  for (const n of frames) assert.ok(css.split(n).length > 2, `@keyframes ${n} is used`);
});

test('motion off, the app reduce-motion switch and the system setting stop every moment', () => {
  const css = read(CSS);
  assert.match(css, /:root\[data-motion="off"\][^{]*\.lc-/, 'CSS guard for data-motion="off"');
  assert.match(css, /:root\[data-reduce-motion="true"\][^{]*\.lc-/, 'CSS guard for the Reduce motion switch');
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)\s*\{[^}]*\.lc-/, 'CSS guard for the system setting');
  const js = read(JS);
  assert.match(js, /dataset\.motion === 'off'/);
  assert.match(js, /dataset\.reduceMotion === 'true'/);
  assert.match(js, /prefers-reduced-motion: reduce/);
  assert.match(js, /aria-hidden/, 'decorative elements are hidden from screen readers');
  assert.match(js, /animationend/, 'nodes are removed when their animation ends');
  assert.match(js, /setTimeout\(finish/, 'with a timer as the fallback');
});

test('play() resolves at once with motion off, and the job operations map to the six moments', async () => {
  const doc = { documentElement: { dataset: { motion: 'off' } }, querySelectorAll: () => [], getElementById: () => null };
  const ctx = { window: {}, document: doc, setTimeout, clearTimeout, WeakMap, Map, Promise, Element: function () {} };
  vm.runInNewContext(read(JS), ctx);
  const L = ctx.window.MVLLifecycle;
  assert.ok(L, 'window.MVLLifecycle is defined');
  assert.deepEqual([...L.kinds].sort(), ['create', 'destroy', 'reset', 'snapshot', 'start', 'stop']);
  assert.deepEqual({ new: L.ops.new, start: L.ops.start, stop: L.ops.stop, reset: L.ops.reset, rm: L.ops.rm }, { new: 'create', start: 'start', stop: 'stop', reset: 'reset', rm: 'destroy' });
  let touched = false;
  const el = { isConnected: true, getClientRects: () => [1], classList: { add: () => { touched = true; } }, querySelector: () => null, append: () => { touched = true; } };
  assert.equal(await L.play(el, 'destroy'), false, 'motion off: nothing plays');
  assert.equal(touched, false, 'motion off: the element is left alone');
  await L.beforeRefresh('rm', { name: 'x' });
  await L.afterRefresh('start', { name: 'x' });
});

test('the manager plays the moments from the job completion path, only after a success', () => {
  const app = read('companion/renderer/manager/app.js');
  const start = app.indexOf('function startJob(');
  assert.ok(start > 0);
  const body = app.slice(start, app.indexOf('\n  }\n', start));
  assert.match(body, /r\.ok && window\.MVLLifecycle/, 'only a successful job plays a moment');
  const before = body.indexOf('beforeRefresh(op, params)'), refresh = body.indexOf('await refreshMachines()'), after = body.indexOf('afterRefresh(op, params)');
  assert.ok(before > 0 && before < refresh, 'destroy plays before the refreshed list removes the card');
  assert.ok(after > refresh, 'the other moments play on the refreshed card');
  // create, start, stop, reset and destroy all run through startJob.
  for (const op of ['new', 'start', 'stop', 'reset', 'rm']) assert.match(app, new RegExp(`startJob\\([^;]*?, '${op}', `), `the ${op} operation runs through startJob`);
  // The failure shake on the running operations card is unchanged.
  assert.match(body, /card\.classList\.add\(r\.ok \? 'gl-ok' : 'gl-fail'\)/);
});
