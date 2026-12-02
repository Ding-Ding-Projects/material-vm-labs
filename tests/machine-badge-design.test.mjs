import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const read = path => readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const manager = read('companion/renderer/manager/app.js');
const styles = read('companion/renderer/manager/manager.css');
const board = read('design/canvases/04-manager-calm/MachineCardStates.dc.html');
const tokens = read('companion/renderer/shared/m3-tokens.css');
const cardPlan = vm.runInNewContext(
  '(' + manager.slice(manager.indexOf('function plan(m)'), manager.indexOf('  const ownerOf')).trim() + ')',
  { state: { metas: {} }, key: name => name.toLowerCase() }
);

test('machine planning selects distinct states for the overview and detail badge', () => {
  for (const [Power, Status, Runners, label, role] of [
    ['off', 'ready', 0, 'Idle', 'idle'],
    ['running', 'ready', 0, 'Running', 'cyan'],
    ['off', 'creating', 0, 'Creating', 'pending'],
    ['off', 'failed', 0, 'Failed', 'red'],
    ['running', 'ready', 1, 'Runner on duty', 'amber'],
    ['unknown', 'ready', 0, 'Unavailable', 'amber']
  ]) {
    const result = cardPlan({ Name: 'example', Power, Status, Runners });
    assert.deepEqual([...result.pill], [label, role]);
  }
});

test('idle and provisioning badges consume the board foreground and surface roles in both themes', () => {
  for (const [runtime, reference, bg, fg, boardBg, boardFg] of [
    ['idle', 'idle', 'surface-container-high', 'on-surface-variant', 'sf3', 'on-sfv'],
    ['pending', 'busy', 'tertiary-container', 'on-tertiary-container', 'tc', 'on-tc']
  ]) {
    const rule = text => text.slice(text.indexOf('{') + 1, text.indexOf('}')).replace(/\s/g, '');
    const runtimeRule = rule(styles.slice(styles.indexOf('.pill.' + runtime + ' {')));
    const boardRule = rule(board.slice(board.indexOf('.pill.' + reference + '{')));
    for (const [prop, name, boardName] of [['background', bg, boardBg], ['color', fg, boardFg]]) {
      assert.ok(runtimeRule.includes(prop + ':var(--md-sys-color-' + name + ')'));
      assert.ok(boardRule.includes(prop + ':var(--' + boardName + ')'));
      for (const [boardStart, theme] of [['.app{--seed:', 'light'], ['.app.dark{--p:', 'dark']]) {
        const hex = rule(board.slice(board.indexOf(boardStart))).match(new RegExp('--' + boardName + ':(#[a-f0-9]{6})'))[1];
        const css = rule(tokens.slice(tokens.indexOf(':root[data-theme="' + theme + '"]')));
        assert.ok(css.includes('--md-sys-color-' + name + ':' + hex));
      }
    }
  }
});
