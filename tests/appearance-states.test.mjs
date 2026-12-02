import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import test from 'node:test';

const source = readFileSync(new URL('../companion/renderer/shared/tools/personal-appearance.js', import.meta.url), 'utf8');
function restore(saved) {
  const sheet = {};
  const window = { MVLPersonalCore: { store: { get: () => saved }, isRainbow: () => false } };
  const document = { head: { append() {} }, createElement: () => sheet, querySelector() {}, addEventListener() {} };
  runInNewContext(source, { window, document });
  return { css: sheet.textContent, saved: window.MVLPersonal.appearance.edits() };
}
test('restore legacy base properties alongside independent state and typography overrides', () => {
  const result = restore({ '#alpha': { radius: 4, size: 20, states: { hover: { radius: 8 }, focus: { spacing: 2 } } }, '#beta': { lineHeight: 150 } });
  assert.match(result.css, /#alpha\{font-size:20px !important;border-radius:4px !important\}/);
  assert.match(result.css, /#alpha:hover\{border-radius:8px !important\}/);
  assert.match(result.css, /#alpha:focus-visible\{letter-spacing:2px !important\}/);
  assert.match(result.css, /#beta\{line-height:150% !important\}/);
  assert.equal(restore(result.saved).css, result.css);
});
test('out-of-range stored values and unknown interaction states leave no rule', () => {
  const result = restore({ '#bad': { size: -4, elevation: 6, states: { fake: { radius: 2 }, hover: { spacing: 400 } } } });
  assert.equal(result.css, '');
  assert.deepEqual(Object.keys(result.saved), []);
});
