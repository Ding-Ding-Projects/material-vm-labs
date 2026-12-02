import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

const window = {};
runInNewContext(readFileSync(new URL('../companion/renderer/shared/tools/guidance-draw.js', import.meta.url), 'utf8'), { window });
const { erase, toSVG } = window.MVLDraw;
const line = { id: 'one', pen: 'pen', color: '#111111', pts: [[0, 50, 0, 0], [100, 50, 100, 1]], w: [2, 12] };

test('a crossing between sparse samples splits the exported stroke and interpolates widths', () => {
  const cut = erase([line], [[50, 20], [50, 80]], 10);
  assert.equal(cut.changed, true);
  assert.deepEqual(Array.from(cut.strokes, s => Array.from(s.pts, p => p[0])), [[0, 40], [60, 100]]);
  assert.deepEqual(Array.from(cut.strokes, s => Array.from(s.w)), [[2, 6], [8, 12]]);
  assert.equal((toSVG({ bg: '#ffffff', strokes: cut.strokes }, '', 1000, 625).match(/<path /g) || []).length, 2);
  assert.equal(line.pts.length, 2);
});

test('a stationary eraser can split a stroke or remove a single dot', () => {
  assert.equal(erase([line], [[50, 50]], 10).strokes.length, 2);
  const dot = { ...line, pts: [line.pts[0]], w: [2] };
  assert.equal(erase([dot], [[0, 50]], 10).strokes.length, 0);
  assert.equal(erase([dot], [[0, 150]], 10).strokes[0], dot);
});
