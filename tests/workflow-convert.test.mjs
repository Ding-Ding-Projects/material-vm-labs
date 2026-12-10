// Lab machine runner copies of workflows: the original is untouched and only Windows jobs move.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, mkdirSync, copyFileSync, existsSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { convertWorkflow, copyPathFor } from '../src/workflow-convert/convert.mjs';

const fx = (f) => readFileSync(new URL('./fixtures/workflow-convert/' + f, import.meta.url), 'utf8');
const build = fx('build.yml');
const r = convertWorkflow(build, { source: '.github/workflows/build.yml', labels: ['mvl-proof'] });
const job = (n) => r.jobs.find((j) => j.job === n);

test('Windows jobs move to the lab machine runner labels', () => {
  assert.ok(r.changed);
  assert.equal(job('windows').converted, true);
  assert.equal(job('installer').converted, true, 'a block-list runs-on is converted too');
  assert.equal((r.text.match(/runs-on: \[self-hosted, windows, material-vm-labs, mvl-proof\]/g) || []).length, 2);
});

test('Linux and reusable-workflow jobs keep their runner with a reason', () => {
  assert.match(job('docs').reason, /Linux/);
  assert.match(job('reuse').reason, /reusable/);
  assert.match(r.text, /runs-on: ubuntu-24\.04/);
});

test('Windows entries of a matrix move to the runner; other entries and runs-on stay', () => {
  assert.equal(job('matrix').converted, true);
  assert.match(r.text, /os: \[\[self-hosted, windows, material-vm-labs, mvl-proof\], ubuntu-latest\]/);
  assert.match(r.text, /runs-on: \$\{\{ matrix\.os \}\}/);
  assert.match(r.text, /if: runner\.os == 'Windows'\n\s+uses: actions\/setup-python@v5/);
  const block = convertWorkflow('on: push\njobs:\n  t:\n    strategy:\n      matrix:\n        os:\n          - windows-2025\n          - ubuntu-latest\n    runs-on: ${{ matrix.os }}\n    steps:\n      - run: echo\n');
  assert.match(block.text, /- \[self-hosted, windows, material-vm-labs\]\n\s+- ubuntu-latest/);
  const none = convertWorkflow('on: push\njobs:\n  t:\n    runs-on: ${{ inputs.runner }}\n    steps:\n      - run: echo\n');
  assert.equal(none.changed, false);
});

test('the copy runs only by hand and keeps the original workflow_dispatch inputs', () => {
  assert.doesNotMatch(r.text, /^\s+push:/m);
  assert.doesNotMatch(r.text, /pull_request/);
  assert.match(r.text, /^on:\n {2}workflow_dispatch:\n {4}inputs:\n {6}channel:/m);
  const keep = convertWorkflow(build, { triggers: 'keep' });
  assert.match(keep.text, /pull_request/);
});

test('missing setup actions are added and existing ones are not duplicated', () => {
  assert.deepEqual(job('windows').setup, ['actions/setup-dotnet']);
  assert.deepEqual(job('installer').setup, ['actions/setup-python']);
  assert.equal((r.text.match(/actions\/setup-node/g) || []).length, 1);
  assert.match(r.text, /uses: actions\/setup-python@v5/);
});

test('tools with no setup action are named as guest requirements', () => {
  assert.ok(r.guest.includes('Visual Studio Build Tools'));
  assert.ok(r.guestIds.includes('vsbuildtools') && r.guestIds.includes('pwsh'));
  assert.ok(r.guest.includes('PowerShell 7 (pwsh)'), 'defaults: shell: pwsh needs PowerShell 7 in the guest');
});

test('the name says it is a copy and the header names the original', () => {
  assert.match(r.text, /^name: "Build \(lab machine runner\)"$/m);
  assert.match(r.text, /^# Copy of \.github\/workflows\/build\.yml made by Material VM Labs/);
});

test('a workflow_call-only workflow and a Linux-only workflow are not copied', () => {
  assert.equal(convertWorkflow(fx('shared.yml')).changed, false);
  assert.equal(convertWorkflow('on: push\njobs:\n  a:\n    runs-on: ubuntu-latest\n    steps:\n      - run: echo\n').changed, false);
});

test('CRLF files stay CRLF and labels are validated', () => {
  const crlf = convertWorkflow(build.replace(/\n/g, '\r\n'));
  assert.ok(crlf.text.includes('\r\n') && !/[^\r]\n/.test(crlf.text));
  assert.throws(() => convertWorkflow(build, { labels: ['bad label'] }), /runner label/);
});

test('copyPathFor names the copy beside the original', () => {
  assert.equal(copyPathFor('/r/.github/workflows/ci.yaml'), '/r/.github/workflows/ci.lab-runner.yml');
});

test('the command line writes copies, leaves originals alone and is idempotent', () => {
  const dir = mkdtempSync(join(tmpdir(), 'mvl-wf-'));
  const wf = join(dir, '.github', 'workflows');
  mkdirSync(wf, { recursive: true });
  for (const f of ['build.yml', 'shared.yml']) copyFileSync(new URL('./fixtures/workflow-convert/' + f, import.meta.url), join(wf, f));
  const cli = new URL('../src/workflow-convert/cli.mjs', import.meta.url).pathname;
  const run = () => JSON.parse(spawnSync(process.execPath, [cli, '--checkout', dir, '--json'], { encoding: 'utf8' }).stdout);
  const first = run();
  assert.equal(first.results.find((x) => x.file.endsWith('build.yml')).state, 'created');
  assert.ok(existsSync(join(wf, 'build.lab-runner.yml')));
  assert.equal(readFileSync(join(wf, 'build.yml'), 'utf8'), build);
  assert.equal(run().results.find((x) => x.file.endsWith('build.yml')).state, 'unchanged');
  assert.deepEqual(readdirSync(wf).sort(), ['build.lab-runner.yml', 'build.yml', 'shared.yml']);
  assert.equal(spawnSync(process.execPath, [cli], { encoding: 'utf8' }).status, 2);
});

test('mvl runner convert is wired and never forces a push', () => {
  const ps = readFileSync(new URL('../src/MaterialVmLabs/Private/RunnerConvert.ps1', import.meta.url), 'utf8');
  const cli = readFileSync(new URL('../src/mvl.ps1', import.meta.url), 'utf8');
  assert.match(cli, /\$sub -eq 'convert'/);
  assert.match(cli, /mvl runner convert <name> --repo owner\/name/);
  assert.match(ps, /Assert-MvlPrivateRepo \$Repo/);
  assert.doesNotMatch(ps, /--force|-f'/);
  assert.match(ps, /ls-remote/);
  assert.match(ps, /--run needs --push main/);
});

test('every guest tool id has an entry in the in-guest installer', async () => {
  const { GUEST_TOOLS } = await import('../src/workflow-convert/convert.mjs');
  const ps = readFileSync(new URL('../src/MaterialVmLabs/Guest/install-runner-tools.ps1', import.meta.url), 'utf8');
  for (const id of Object.keys(GUEST_TOOLS)) assert.match(ps, new RegExp('^\\s+' + id + '\\s+= @\\{', 'm'), id);
  assert.match(ps, /winget[\s\S]*Chocolatey/);
  assert.match(ps, /runner-tools\.json/);
});
