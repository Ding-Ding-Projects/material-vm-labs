// Every action that loses work asks for two keys in the apps, the TUI and the command line.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';

const read = (p) => readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const app = read('companion/renderer/manager/app.js');
const tui = read('src/tui.ps1');
const cli = read('src/mvl.ps1');

test('the manager sends stop, fresh build and password change through the two-key confirmation', () => {
  assert.match(app, /superConfirm\(\{ action: `Stop \$\{name\}`/);
  assert.match(app, /if \(!noReset && !\(await superConfirm\(\{ action: `Reset \$\{name\} and build/);
  assert.match(app, /superConfirm\(\{ action: `Change the guest password on \$\{name\}`/);
  assert.match(app, /superConfirm\(\{ action: `Reset \$\{name\} to its clean baseline`/);
  assert.match(app, /superConfirm\(\{ action: `Destroy \$\{name\}`/);
});

test('the TUI asks for two keypresses and Enter, with nothing typed, before reset, up, stop, build and destroy', () => {
  assert.match(tui, /function Confirm-Destructive/);
  assert.match(tui, /want = @\('D1', 'NumPad1'\)/);
  assert.match(tui, /want = @\('D2', 'NumPad2'\)/);
  assert.match(tui, /want = @\('Enter'\)/);
  const fn = tui.slice(tui.indexOf('function Confirm-Destructive'), tui.indexOf('function Ask('));
  assert.doesNotMatch(fn, /Read-Host/, 'the two keys never ask for typed text');
  for (const w of ['reset', 'stop', 'build', 'destroy']) assert.match(tui, new RegExp(`Confirm-Destructive \\$cur '${w}'`));
  assert.equal((tui.match(/Reset-MvlMachine \$cur/g) || []).length, 2);
  assert.doesNotMatch(tui, /'R' \{ if \(\$cur\) \{ Reset-MvlMachine/);
});

test('mvl reset and mvl rm need --yes, and the apps pass it only after both keys', () => {
  assert.match(cli, /'reset' \{\s+if \(-not \(Has-Flag 'yes'\)\)/);
  assert.match(cli, /Destroying '\$name' needs --yes/);
  const require = createRequire(import.meta.url);
  const m = require('../companion/src/shared/mvl-cli.js');
  const args = (m.argsFor || m.buildArgs || m.toArgs);
  if (args) assert.deepEqual(args('reset', { name: 'proof-1' }), ['reset', 'proof-1', '--yes']);
  else assert.match(read('companion/src/shared/mvl-cli.js'), /case 'reset': return \['reset', need\(NAME, p\.name, 'name'\), '--yes'\]/);
});
