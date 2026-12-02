import test from 'node:test';
import assert from 'node:assert/strict';
import core from '../companion/renderer/shared/tools/personal-core.js';

test('contrast composites the selected opacity onto each background', () => {
  const white = core.parse('white').color;
  for (const [opacity, ratio] of [[0, 1], [0.5, 3.976653], [1, 21]]) {
    const foreground = core.parse('rgb(0 0 0 / ' + opacity + ')').color;
    assert.ok(Math.abs(core.contrast(core.composite(foreground, white), white) - ratio) < 0.00001);
  }
});

test('transparent black has a reversible name and invalid entries do not alter a palette', () => {
  assert.equal(core.format(core.parse('#00000000').color, 'named'), 'transparent');
  assert.equal(core.format(core.parse('#ff000000').color, 'named'), '');
  for (const v of ['constructor', '__proto__', 'rgb(1.1.2 0 0)', 'hsl(20 50% 50% 1 2)']) {
    assert.equal(core.parse(v), null);
    assert.deepEqual(core.addToPalette(['#12345680'], v), ['#12345680']);
  }
});
