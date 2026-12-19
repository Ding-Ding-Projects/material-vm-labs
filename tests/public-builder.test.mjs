// Public builder (feature public-builder): converter, step runner, IPC and wiring.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { EventEmitter } from 'node:events';

const require = createRequire(import.meta.url);
const root = path.join(path.dirname(new URL(import.meta.url).pathname), '..');
const { convert } = require('../companion/src/shared/public-builder-convert.js');
const runtime = require('../companion/src/shared/public-builder-runtime.cjs');
const YAML = require('../companion/node_modules/yaml');

const SAMPLE = `
name: secret-product build
on:
  push:
  workflow_dispatch:
    inputs:
      flavour:
        description: Secret flavour of the product
        type: choice
        options: [a, b]
env:
  PRODUCT: secret-product
jobs:
  pick:
    uses: ./.github/workflows/pick.yml
  build:
    needs: pick
    if: github.repository == 'acme/secret-product'
    runs-on: \${{ matrix.os }}
    strategy:
      matrix:
        os: [ubuntu-24.04, windows-2025]
    steps: &steps
      - uses: actions/checkout@v4
        with: { fetch-depth: 0 }
      - name: Secret step name
        if: needs.pick.result == 'success'
        run: echo skipped
      - name: Make it
        shell: bash
        env:
          KEY: \${{ secrets.SIGN_KEY }}
        run: |
          mkdir -p dist
          echo "\${{ github.repository }} \${{ matrix.os }} $PRODUCT" > dist/out.txt
      - uses: actions/upload-artifact@v4
        with:
          name: out-\${{ matrix.os }}
          path: dist/*.txt
      - uses: actions/upload-pages-artifact@v3
  hosted:
    runs-on: { group: private }
    steps: *steps
`;

const run = () => convert({ workflows: [{ name: 'build.yml', text: SAMPLE }], builderRepo: 'acme/ba-ko-mi', sourceName: 'acme/secret-product' });

test('builder files carry nothing from the source workflow', () => {
  const r = run();
  const wf = r.builderFiles['.github/workflows/build-1.yml'];
  for (const word of ['secret-product', 'Secret flavour', 'Secret step', 'PRODUCT', 'Make it', 'dist/', 'pages-artifact']) assert.ok(!wf.includes(word), word);
  const parsed = YAML.parse(wf);
  assert.deepEqual(Object.keys(parsed.jobs), ['j1']);
  assert.deepEqual(Object.keys(parsed.on), ['workflow_dispatch']);
  assert.equal(parsed.jobs.j1.if, "github.repository == 'acme/ba-ko-mi'");
  assert.equal(parsed.jobs.j1.env.EPB_M_os, '${{ matrix.os }}');
  assert.equal(parsed.jobs.j1.env.EPB_S_SIGN_KEY, '${{ secrets.SIGN_KEY }}');
  assert.deepEqual(r.secrets, ['PRIVATE_REPO', 'PRIVATE_REPO_TOKEN', 'SIGN_KEY']);
  assert.deepEqual(r.leaks, []);
  assert.ok(r.warnings.some((w) => w.includes('hosted') && w.includes('runner group')));
  assert.ok(!r.builderFiles['README.md'].includes('secret-product'));
});

test('source side rewrites contexts that composite actions lack', () => {
  const r = run();
  const action = YAML.parse(r.sourceFiles['.builder/j1/action.yml']);
  const steps = JSON.parse(r.sourceFiles['.builder/j1/steps.json']);
  const text = JSON.stringify(action) + JSON.stringify(steps);
  for (const ctx of ['secrets.', 'matrix.', 'needs.', 'github.repository']) assert.ok(!text.includes(ctx), ctx);
  assert.equal(steps.env.PRODUCT, 'secret-product');
  assert.match(steps.steps.s3.body, /@@EPB_E\d+@@ @@EPB_E\d+@@ \$PRODUCT/);
  assert.equal(action.runs.using, 'composite');
  assert.ok(r.sourceFiles['.builder/run.cjs'].includes('deliver'));
});

test('a builder name that repeats the source is reported as a leak', () => {
  const r = convert({ workflows: [{ name: 'build.yml', text: SAMPLE }], builderRepo: 'acme/secret-product-builder', sourceName: 'acme/secret-product' });
  assert.ok(r.leaks.length > 0);
});

test('step runner renders values, keeps output private and collects files', { skip: process.platform === 'win32' }, () => {
  const r = run();
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pb-'));
  for (const [rel, text] of Object.entries(r.sourceFiles)) { fs.mkdirSync(path.dirname(path.join(tmp, rel)), { recursive: true }); fs.writeFileSync(path.join(tmp, rel), text); }
  const steps = JSON.parse(r.sourceFiles['.builder/j1/steps.json']);
  const [a, b] = steps.steps.s3.body.match(/EPB_E\d+/g);
  const env = { ...process.env, RUNNER_TEMP: tmp, EPB_LOGS: path.join(tmp, 'logs'), EPB_OUT: path.join(tmp, 'out'), [a]: 'acme/secret-product', [b]: 'ubuntu-24.04', PRODUCT: 'p' };
  const runner = path.join(tmp, '.builder', 'run.cjs'); const dir = path.join(tmp, '.builder', 'j1');
  const s = spawnSync('node', [runner, 'run', dir, 's3'], { cwd: tmp, env, encoding: 'utf8' });
  assert.equal(s.status, 0, s.stdout);
  assert.ok(!s.stdout.includes('acme'));
  assert.equal(fs.readFileSync(path.join(tmp, 'dist', 'out.txt'), 'utf8'), 'acme/secret-product ubuntu-24.04 p\n');
  const c = spawnSync('node', [runner, 'collect', dir, 's4'], { cwd: tmp, encoding: 'utf8', env: { ...env, EPB_ARTIFACT_NAME: 'out-x', EPB_ARTIFACT_PATHS: 'dist/*.txt', EPB_ARTIFACT_IF_NONE: 'error' } });
  assert.equal(c.status, 0, c.stdout);
  assert.ok(fs.existsSync(path.join(tmp, 'out', 'out-x', 'out.txt')));
  const bad = spawnSync('node', [runner, 'run', dir, 'missing'], { cwd: tmp, env, encoding: 'utf8' });
  assert.notEqual(bad.status, 0);
});

test('glob patterns follow upload-artifact rules', () => {
  assert.ok(runtime.globToRegex('/w/dist/**/*.exe').test('/w/dist/a/b/x.exe'));
  assert.ok(runtime.globToRegex('/w/dist/**/*.exe').test('/w/dist/x.exe'));
  assert.ok(!runtime.globToRegex('/w/dist/*.exe').test('/w/dist/a/x.exe'));
});

function fakeGh(responses, calls) {
  return (exe, args, o) => {
    const c = new EventEmitter(); c.stdout = new EventEmitter(); c.stderr = new EventEmitter();
    let input = '';
    c.stdin = { end: (s) => { input = s; } };
    c.kill = () => {};
    setImmediate(() => {
      calls.push({ args, input });
      const hit = responses.find(([re]) => re.test(args.join(' ')));
      const [, out = '', code = 0] = hit || [];
      if (out) c.stdout.emit('data', typeof out === 'function' ? out(args) : out);
      c.emit('close', code);
    });
    return c;
  };
}

test('IPC sends a token only through standard input and checks every argument', async () => {
  const mod = require('../companion/src/shared/public-builder-ipc.js');
  const h = new Map(); const calls = [];
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pbi-'));
  mod.register({ handle: (k, f) => h.set(k, f) }, { getPath: () => tmp }, {
    electron: { dialog: {}, shell: {} }, findGh: () => '/usr/bin/gh', dataDirectory: tmp,
    spawn: fakeGh([[/secret set/, ''], [/actions\/secrets/, 'PRIVATE_REPO\n']], calls),
  });
  const call = (a, p) => h.get('publicbuilder:call')({ sender: { isDestroyed: () => false, send() {} } }, a, p);
  await call('setSecret', { builder: 'acme/ba-ko-mi', name: 'PRIVATE_REPO_TOKEN', value: 'tok-123' });
  const set = calls.find((c) => c.args.includes('secret'));
  assert.ok(!set.args.join(' ').includes('tok-123'), 'never on the command line');
  assert.equal(set.input, 'tok-123');
  assert.deepEqual((await call('secrets', { builder: 'acme/ba-ko-mi' })).present, ['PRIVATE_REPO']);
  await assert.rejects(call('setSecret', { builder: 'acme/ba-ko-mi; rm -rf', name: 'X', value: 'v' }));
  await assert.rejects(call('run', { builder: 'acme/ba-ko-mi', workflow: '../evil.yml' }));
  await assert.rejects(call('openPage', { url: 'https://evil.example/' }));
  await assert.rejects(call('nope', {}));
  assert.match(mod.neutralName(), /^[a-z]{4}-[a-z]{4}-[a-z]{4}$/);
});

test('every app wires the public builder', () => {
  for (const a of ['manager', 'build', 'docs']) {
    assert.match(fs.readFileSync(path.join(root, 'companion/src', a, 'main.js'), 'utf8'), /public-builder-ipc'\)\.register\(ipcMain, app\)/, a);
    assert.match(fs.readFileSync(path.join(root, 'companion/src', a, 'preload.js'), 'utf8'), /exposeInMainWorld\('mvlPublicBuilder'/, a);
  }
  const tool = fs.readFileSync(path.join(root, 'companion/renderer/shared/tools/public-builder.js'), 'utf8');
  assert.match(tool, /id: 'public-builder'/);
  const zh = fs.readFileSync(path.join(root, 'companion/renderer/shared/tools/public-builder-zh-hk.js'), 'utf8');
  for (const phrase of ['Public builder', 'Create the builder', 'Start a build', 'Download']) assert.ok(zh.includes(`'${phrase}'`), phrase);
});
