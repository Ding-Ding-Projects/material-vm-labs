// Material File Encryptor's own tests for the vendored remote Quick pack engine, run against the copy here.
import test from 'node:test';
import assert from 'node:assert/strict';
import { packWorkflow, packScript, assertBarePublicText } from '../companion/src/vendor/remote-pack/src/features/virtual-disks/remote-pack/workflow.js';

const script = packScript();

test('the runner script prints only through Say, which takes fixed text and numbers', () => {
  const lines = script.split(/\r?\n/);
  const printing = lines.map((line, index) => [line, index + 1]).filter(([line]) => /\b(Write-Host|Write-Output|Write-Information|Write-Verbose|Write-Warning|Write-Error|Out-Host|echo)\b/i.test(line) && !/^\s*#/.test(line));
  const allowed = printing.filter(([line]) => /Write-Host \(\[string\]::Format\(\$Message/.test(line) || /Write-Host \('Error type: ' \+ \(\$_\.Exception\.GetType\(\)\.Name -replace/.test(line));
  assert.deepEqual(printing.filter(item => !allowed.includes(item)).map(([line, n]) => n + ': ' + line.trim()), []);
  assert.match(script, /function Say\(\[string\]\$Message, \[long\[\]\]\$Numbers/);
  // Every Say call passes a literal message; a variable message could carry a name.
  for (const [line, n] of lines.map((line, index) => [line, index + 1])) {
    const call = /\bSay\s+(\S)/.exec(line);
    if (call && !/function Say/.test(line)) assert.ok(call[1] === "'" || call[1] === '"', `line ${n} passes a non-literal message to Say`);
    // Only the fixed internal stage name may be interpolated; it comes from Step calls with literal names below.
    const quoted = /\bSay\s+"([^"]*)"/.exec(line);
    if (quoted) assert.doesNotMatch(quoted[1].replace(/\$Name|\$Stage/g, ''), /\$[A-Za-z]/, `line ${n} interpolates a variable into a public message`);
  }
  for (const [, name] of script.matchAll(/\bStep\s+(\S+)/g)) if (name !== '([string]$Name)') assert.match(name, /^'[a-z]+'$/, 'Step names are literal');
  {
  }
  assert.match(script, /\/NFL \/NDL \/NJH \/NJS \/NP \/NS \/NC/, 'robocopy lists no file names');
  assert.doesNotMatch(script, /\$env:PACK_PASSWORD\s*\|/, 'the password is never piped anywhere');
  assert.doesNotMatch(script, /Write-Host[^\n]*PACK_PASSWORD/);
});

test('the workflow passes only tags and a size, and the password only as a secret', () => {
  const yml = packWorkflow();
  assert.deepEqual([...yml.matchAll(/^      ([a-z_]+): \{ required/mg)].map(match => match[1]), ['input_tag', 'output_tag', 'need_bytes']);
  assert.match(yml, /PACK_PASSWORD: \$\{\{ secrets\.PACK_PASSWORD \}\}/);
  assert.match(yml, /actions\/checkout@[0-9a-f]{40}/, 'actions are pinned to a commit');
  assert.match(yml, /persist-credentials: false/);
  assert.match(yml, /runs-on: windows-latest/);
});

test('public text is refused when it carries a file name, folder name or password', () => {
  assert.equal(assertBarePublicText('Checked 3 input parts.', ['Holiday photos', 'secret-password-value']), 'Checked 3 input parts.');
  assert.throws(() => assertBarePublicText('Copying holiday photos', ['Holiday photos']), /would carry/);
  assert.throws(() => assertBarePublicText('pw=secret-password-value', ['secret-password-value']), /would carry/);
});
