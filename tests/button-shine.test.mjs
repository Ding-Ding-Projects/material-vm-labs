import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const count = (s, re) => (s.match(re) || []).length;

test('only the important buttons carry the shine', () => {
  assert.equal(count(read('companion/renderer/manager/app.js'), /mvl-shine/g), 2, 'Create machine and the Create sheet submit');
  assert.equal(count(read('companion/renderer/shared/build-panel.js'), /mvl-shine/g), 2, 'the two build panel Start buttons');
  assert.equal(count(read('companion/renderer/build/app.js'), /mvl-shine/g), 1, 'Start the build in first-run setup');
  for (const f of ['manager/app.js', 'shared/build-panel.js', 'build/app.js']) {
    const src = read('companion/renderer/' + f);
    for (const m of src.matchAll(/class="([^"]*mvl-shine[^"]*)"/g)) {
      assert.match(m[1], /\bprimary\b/, `${f}: a shining button is a primary button`);
      assert.doesNotMatch(m[1], /\bdanger\b/, `${f}: a destructive button never shines`);
    }
  }
});

test('every desktop app loads the shine stylesheet', () => {
  for (const app of ['manager', 'build', 'docs']) assert.match(read(`companion/renderer/${app}/index.html`), /href="\.\.\/shared\/shine\.css"/, app);
});

test('the shine stops for reduced motion, low stimulation, motion off and its own switch, and keeps a still ring', () => {
  const css = read('companion/renderer/shared/shine.css');
  const animated = css.split('\n').filter((l) => /animation: mvl-shine/.test(l) || /^:root\[data-motion-shine="on"\]/.test(l)).join('\n');
  for (const guard of ['[data-motion-shine="on"]', ':not([data-motion="off"])', ':not([data-reduce-motion="true"])', ':not([data-adhd-low-stimulation="on"])']) assert.ok(animated.includes(guard), `animation guarded by ${guard}`);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{ \.mvl-shine, \.mvl-shine::after \{ animation: none !important; \} \}/);
  assert.match(css, /:root:is\(\[data-motion-shine="off"\], \[data-motion="off"\], \[data-reduce-motion="true"\], \[data-adhd-low-stimulation="on"\]\) \.mvl-shine:not\(:disabled\) \{\s*box-shadow: 0 0 0 3px/);
  assert.doesNotMatch(css, /\.mvl-shine:disabled[^{]*\{[^}]*animation/);
});

test('Button shine is its own kind in the animation editor and sets data-motion-shine', () => {
  const root = { style: { setProperty() {} }, dataset: {} };
  const store = new Map();
  const ctx = {
    window: { matchMedia: () => ({ matches: false, addEventListener() {} }) },
    document: { documentElement: root, addEventListener() {}, readyState: 'complete' },
    localStorage: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) },
    MutationObserver: class { observe() {} }
  };
  ctx.window.document = ctx.document;
  vm.runInNewContext(read('companion/renderer/shared/motion.js'), ctx);
  const M = ctx.window.MVLMotion;
  assert.ok(M.kinds.some((k) => k.id === 'shine' && k.label === 'Button shine'));
  M.apply();
  assert.equal(root.dataset.motionShine, 'on');
  root.dataset.reduceMotion = 'true'; M.apply();
  assert.equal(root.dataset.motionShine, 'off');
  assert.ok(read('companion/renderer/shared/i18n-zh-hk.js').includes("'Button shine': '按鈕閃光'"));
});
