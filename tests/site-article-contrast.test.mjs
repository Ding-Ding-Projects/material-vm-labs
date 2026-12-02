import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const css = read('site/assets/site.css');
const shared = read('companion/renderer/shared/workspace.css');
const palette = read('companion/renderer/shared/m3-tokens.css');

function luminance(hex) {
  const rgb = hex.match(/../g).map(channel => {
    const value = parseInt(channel, 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722;
}

test('published reading panes use the themed foreground with readable text contrast', () => {
  assert.match(shared, /\.workspace-pane\s*\{[^}]*color:\s*var\(--ink,/);
  assert.match(css, /\.published-workspace\s*\{[^}]*--ink:\s*var\(--c-on-surface\)/);
  assert.match(css, /--c-on-surface:\s*var\(--md-sys-color-on-surface\)/);
  for (const theme of ['light', 'dark']) {
    const block = palette.split(':root[data-theme="' + theme + '"]')[1].split('}')[0];
    const values = ['on-surface', 'surface'].map(role => {
      const hex = block.match(new RegExp('--md-sys-color-' + role + ':\\s*#([0-9a-f]{6})'))[1];
      return luminance(hex);
    });
    const ratio = (Math.max(...values) + 0.05) / (Math.min(...values) + 0.05);
    assert.ok(ratio >= 4.5, theme + ' text contrast: ' + ratio);
  }
});
