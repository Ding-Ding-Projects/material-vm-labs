// Ollama Model Store: the whole official catalogue and every tag page, exact sizes and published
// metadata per tag, conservative fit with evidence, GPU detection, and the main-process handlers.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const C = require(path.join(root, 'companion/src/shared/ollama-catalog.js'));
const core = require(path.join(root, 'companion/src/shared/ollama-core.js'));

const LIB = `<ul><li x-test-model><a href="/library/llama3.2" class="group"><h2>llama3.2</h2><p class="max-w-lg">Meta's Llama 3.2 goes small with 1B and 3B models.</p><span x-test-capability>tools</span><span x-test-size>1b</span><span x-test-size>3b</span></a></li>
<li x-test-model><a href="/library/qwen3-vl"><p>Vision &amp; language.</p><span x-test-capability>vision</span><span x-test-capability>tools</span></a></li>
<li x-test-model><a href="/library/llama3.2">duplicate link</a></li><li><a href="/library/broken">no tags</a></li></ul>`;
const man = (size) => JSON.stringify({ config: { digest: 'sha256:cfg' + size, size: 500 }, layers: [{ mediaType: 'application/vnd.ollama.image.model', size }, { mediaType: 'application/vnd.ollama.image.template', size: 100 }] });
function fakeFetcher(calls, { failBroken = true } = {}) {
  return async (url) => {
    calls.push(url);
    if (url === C.LIBRARY) return { status: 200, headers: {}, text: LIB };
    if (url.endsWith('llama3.2/tags/list?n=1000')) return { status: 200, headers: { link: '</v2/library/llama3.2/tags/list?n=1000&last=1b>; rel="next"' }, text: JSON.stringify({ tags: ['latest', '1b', 'bad tag!'] }) };
    if (url.endsWith('llama3.2/tags/list?n=1000&last=1b')) return { status: 200, headers: {}, text: JSON.stringify({ tags: ['3b', '3b-instruct-q8_0'] }) };
    if (url.endsWith('qwen3-vl/tags/list?n=1000')) return { status: 200, headers: {}, text: JSON.stringify({ tags: ['8b'] }) };
    if (url.endsWith('broken/tags/list?n=1000')) return failBroken ? { status: 503, headers: {}, text: '' } : { status: 200, headers: {}, text: JSON.stringify({ tags: ['x'] }) };
    const mm = /manifests\/(.+)$/.exec(url);
    if (mm) return mm[1] === '3b-instruct-q8_0' ? { status: 404, headers: {}, text: '' } : { status: 200, headers: { 'docker-content-digest': 'sha256:m' + mm[1] }, text: man({ latest: 2e9, '1b': 1.3e9, '3b': 2e9 }[mm[1]] || 3e9) };
    const bb = /blobs\/sha256:cfg(\d+)/.exec(url);
    if (bb) return { status: 200, headers: {}, text: JSON.stringify({ model_format: 'gguf', model_family: 'llama', model_type: bb[1] === '1300000000' ? '1.2B' : '3.2B', file_type: 'Q4_K_M' }) };
    return { status: 404, headers: {}, text: '' };
  };
}

test('the library page gives every model once, with its summary and capabilities', () => {
  const m = C.parseLibrary(LIB);
  assert.deepEqual(m.map((x) => x.name), ['llama3.2', 'qwen3-vl', 'broken']);
  assert.deepEqual(m[0].capabilities, ['tools']); assert.deepEqual(m[1].capabilities, ['vision', 'tools']);
  assert.equal(m[1].description, 'Vision & language.');
});

test('refresh reads every tag page, keeps the last tags when a model fails, and says it is incomplete', async () => {
  const calls = [];
  const a = await C.refreshCatalog({ fetcher: fakeFetcher(calls) });
  assert.equal(a.modelCount, 3); assert.equal(a.complete, false); assert.deepEqual(a.failed, ['broken']);
  assert.deepEqual(a.models[0].tags, ['latest', '1b', '3b', '3b-instruct-q8_0'], 'both pages, and the invalid tag refused');
  assert.match(a.revision, /^sha256:[0-9a-f]{64}$/); assert.equal(a.pages, 1 + 4);
  const b = await C.refreshCatalog({ fetcher: fakeFetcher([], { failBroken: false }), previous: a });
  assert.equal(b.complete, true); assert.deepEqual(b.models[2].tags, ['x']);
  // A library page with no models never replaces the catalogue.
  await assert.rejects(C.refreshCatalog({ fetcher: async () => ({ status: 200, headers: {}, text: '<html></html>' }) }), /held no models/);
});

test('variants come from manifests and config blobs, and fit never reads the name', async () => {
  const catalogData = await C.refreshCatalog({ fetcher: fakeFetcher([]) });
  const v = await C.readVariants({ fetcher: fakeFetcher([]), model: catalogData.models[0] });
  assert.equal(v['1b'].download, 1.3e9 + 100 + 500); assert.equal(v['1b'].modelBlob, 1.3e9);
  assert.deepEqual([v['1b'].parameterSize, v['1b'].quantization, v['1b'].family], ['1.2B', 'Q4_K_M', 'llama']);
  assert.match(v['3b-instruct-q8_0'].error, /404/);
  const GiB = 1024 ** 3;
  const sys = { totalRam: 16 * GiB, vram: 8 * GiB, freeDisk: 100 * GiB };
  const fit = (size, s = sys, extra = {}) => core.fitVerdict(Object.assign({ size, details: {} }, extra), s, { contextOverheadBytes: GiB });
  assert.equal(fit(2 * GiB).verdict, 'Runs well');
  assert.equal(fit(9 * GiB).verdict, 'Runs with limits');
  assert.equal(fit(14 * GiB).verdict, 'Unlikely');
  assert.equal(fit(0).verdict, 'Unknown');
  assert.equal(fit(2 * GiB, { totalRam: 16 * GiB, vram: null }).verdict, 'Runs with limits', 'without detected GPU memory never Runs well');
  assert.equal(fit(2 * GiB, Object.assign({}, sys, { freeDisk: GiB }), { download: 2 * GiB, installed: false }).verdict, 'Unlikely', 'not enough disk');
  const named = core.fitVerdict({ name: 'tiny-0.1b', size: 40 * GiB, details: {} }, sys, {});
  assert.equal(named.verdict, 'Unlikely'); assert.ok(named.evidence.length >= 2 && named.assumptions.length === 1);
});

test('GPU detection reads nvidia-smi, the Windows registry, rocm-smi and Apple silicon, and says what failed', async () => {
  const nv = await C.detectGpus({ run: async (cmd) => (cmd === 'nvidia-smi' ? { out: 'NVIDIA GeForce RTX 4070, 12282, 1024, 566.03\n' } : { error: cmd + ' is not installed' }), platform: 'linux' });
  assert.equal(nv.gpus[0].name, 'NVIDIA GeForce RTX 4070'); assert.equal(nv.vram, 12282 * 1048576); assert.equal(nv.backend, 'CUDA');
  const win = await C.detectGpus({ run: async (cmd) => (cmd === 'powershell.exe' ? { out: JSON.stringify([{ Name: 'AMD Radeon RX 7800 XT', Bytes: 17163091968, DriverVersion: '31.0', FromRegistry: true }]) } : { error: cmd + ' is not installed' }), platform: 'win32' });
  assert.equal(win.vram, 17163091968); assert.equal(win.gpus[0].source, 'Windows display registry'); assert.deepEqual(win.notes, ['NVIDIA: nvidia-smi is not installed.']);
  const mac = await C.detectGpus({ run: async (cmd) => ({ error: cmd + ' is not installed' }), platform: 'darwin', arch: 'arm64', totalRam: 24 * 1024 ** 3 });
  assert.equal(mac.vram, 16 * 1024 ** 3); assert.equal(mac.backend, 'Metal');
  const none = await C.detectGpus({ run: async (cmd) => ({ error: cmd + ' is not installed' }), platform: 'linux' });
  assert.equal(none.vram, null); assert.equal(none.notes.length, 2);
});

test('main-process handlers: refresh, variants with fit, offline keeps the last catalogue, and the cart', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mvl-ollama-store-'));
  const handlers = new Map(); const ipcMain = { removeHandler: (c) => handlers.delete(c), handle: (c, fn) => handlers.set(c, fn) };
  let online = true;
  const f = fakeFetcher([]);
  delete require.cache[require.resolve(path.join(root, 'companion/src/shared/ollama-ipc.js'))];
  require(path.join(root, 'companion/src/shared/ollama-ipc.js')).register(ipcMain, { getPath: () => dir }, { fetcher: async (u, o) => { if (!online) throw new Error('getaddrinfo ENOTFOUND ollama.com'); return f(u, o); }, detectGpus: async () => ({ gpus: [{ name: 'Test GPU', vram: 8 * 1024 ** 3 }], vram: 8 * 1024 ** 3, notes: [] }) });
  const sent = []; const call = (c, a) => handlers.get(c)({ sender: { send: (ch, v) => sent.push(v), isDestroyed: () => false } }, a);
  assert.equal((await call('ollama:catalog')).catalog, null);
  const r = await call('ollama:catalogRefresh');
  assert.equal(r.ok, true); assert.equal(r.modelCount, 3); assert.equal(r.complete, false);
  assert.ok(sent.some((x) => x.kind === 'catalog' && x.type === 'progress'));
  await call('ollama:gpu', true);
  assert.equal((await call('ollama:variants', 'llama3.2')).count, 4);
  const c = await call('ollama:catalog');
  const v = c.catalog.models[0].variants;
  assert.equal(v['1b'].fit.verdict, 'Runs well'); assert.equal(v['3b-instruct-q8_0'].fit.verdict, 'Unknown');
  assert.match(c.ollamaOffline || '', /not running|ECONN|connect/i);
  online = false;
  const off = await call('ollama:catalogRefresh');
  assert.equal(off.ok, false); assert.match(off.error, /could not be reached/); assert.equal(off.kept, true);
  assert.equal((await call('ollama:catalog')).catalog.modelCount, 3, 'the last verified catalogue stays');
  assert.match((await call('ollama:cartSave', { items: [{ ref: 'bad name' }] })).error, /valid model name/);
  await call('ollama:cartSave', { items: [{ ref: 'llama3.2:1b', download: 1, state: 'queued' }], parallel: 9 });
  assert.deepEqual((await call('ollama:cartLoad')).cart.parallel, 3);
});

test('harness profiles: allowlisted programs, no shell, preflight, launch, snapshots and rollback', async () => {
  const H = require(path.join(root, 'companion/src/shared/ollama-harness.js'));
  const ok = { name: 'x', exe: '/usr/bin/tool', custom: true, args: ['--model', '{model}', '--host={host}'], env: [{ key: 'TOOL_HOST', value: '{host}' }] };
  assert.equal(H.validateProfile(ok).args[2], '--host={host}');
  for (const [bad, re] of [[{ exe: 'C:\\x\\run.bat' }, /run through a shell/], [{ exe: 'relative/tool' }, /full path/], [{ args: ['$(whoami)'] }, /never expanded/], [{ args: ['{cwd}'] }, /Only \{model\} and \{host\}/], [{ args: ['%USERPROFILE%'] }, /never expanded/], [{ env: [{ key: 'PATH', value: 'x' }] }, /cannot be set/], [{ env: [{ key: 'lower', value: 'x' }] }, /not an environment variable name/], [{ cwd: 'rel' }, /Browse/]]) assert.throws(() => H.validateProfile(Object.assign({}, ok, bad)), re);
  const p = H.validateProfile(Object.assign({}, ok, { env: [{ key: 'TOOL_KEY', secret: true }] }));
  const pf = H.preflight(p, { model: 'llama3.2:1b', installed: ['qwen3:8b'], fit: { verdict: 'Unlikely' }, exists: () => true, dirExists: () => true });
  assert.equal(pf.ok, false); assert.match(pf.blockers.join(' '), /not installed/); assert.match(pf.blockers.join(' '), /TOOL_KEY/); assert.match(pf.notes.join(' '), /unlikely/);
  const pf2 = H.preflight(p, { model: 'llama3.2:1b', installed: ['llama3.2:1b'], secrets: { TOOL_KEY: 'hunter22' }, exists: () => true });
  assert.equal(pf2.ok, true); assert.deepEqual(pf2.preview.args, ['--model', 'llama3.2:1b', '--host=http://127.0.0.1:11434']); assert.ok(!JSON.stringify(pf2.preview).includes('hunter22'));
  // Launch: an argument array with shell off and a constructed environment.
  const calls = [];
  const fakeSpawn = (exe, args, o) => { calls.push({ exe, args, o }); const { EventEmitter } = require('node:events'); const c = new EventEmitter(); c.pid = 4242; c.unref = () => {}; setTimeout(() => c.emit('spawn'), 5); if (args.includes('--crash')) setTimeout(() => c.emit('exit', 3, null), 20); return c; };
  const r = await H.launch(Object.assign({}, p, { readyAfterMs: 1000 }), { model: 'm:1', exe: '/usr/bin/tool', secrets: { TOOL_KEY: 'k' }, spawnImpl: fakeSpawn });
  assert.equal(r.ok, true); assert.equal(calls[0].o.shell, false); assert.equal(calls[0].o.env.TOOL_KEY, 'k'); assert.ok(!('NODE_OPTIONS' in calls[0].o.env));
  const bad = await H.launch(Object.assign({}, p, { args: ['--crash'], readyAfterMs: 1000 }), { model: 'm:1', exe: '/usr/bin/tool', spawnImpl: fakeSpawn });
  assert.equal(bad.ok, false); assert.match(bad.error, /exit code 3, before it was ready/);
  // Through the handlers: save takes a snapshot, a failed launch rolls back, restore works.
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mvl-harness-'));
  const handlers = new Map(); const ipcMain = { removeHandler: (c) => handlers.delete(c), handle: (c, fn) => handlers.set(c, fn) };
  const http = await import('node:http');
  const fakeOllama = http.createServer((q, res) => { res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify({ models: [{ name: 'llama3.2:1b', size: 1e9, details: {} }] })); });
  await new Promise((resolve, reject) => { fakeOllama.once('error', reject); fakeOllama.listen(11434, '127.0.0.1', resolve); }).catch(() => null);
  const listening = fakeOllama.listening;
  try {
    delete require.cache[require.resolve(path.join(root, 'companion/src/shared/ollama-ipc.js'))];
    require(path.join(root, 'companion/src/shared/ollama-ipc.js')).register(ipcMain, { getPath: () => dir }, { which: () => path.join(dir, 'aider'), spawn: fakeSpawn });
    fs.writeFileSync(path.join(dir, 'aider'), '');
    const call = (c, a) => handlers.get(c)({ sender: { send: () => {}, isDestroyed: () => false } }, a);
    assert.match((await call('ollama:profileSave', { builtin: 'nope' })).error, /does not exist/);
    const saved = await call('ollama:profileSave', { builtin: 'aider', cwd: dir });
    assert.equal(saved.ok, true);
    let st = await call('ollama:profiles');
    assert.equal(st.profiles[0].exe, 'aider'); assert.equal(st.snapshots.length, 1);
    if (listening) {
      const pre = await call('ollama:preflight', { id: saved.id, model: 'llama3.2:1b' });
      assert.equal(pre.result.ok, true, JSON.stringify(pre));
      const l = await call('ollama:launch', { id: saved.id, model: 'llama3.2:1b' });
      assert.equal(l.launched, true, JSON.stringify(l));
      st = await call('ollama:profiles'); assert.equal(st.profiles[0].lastModel, 'llama3.2:1b');
      // Make the next launch crash: the profile is rolled back to the snapshot before it.
      const custom = await call('ollama:profileSave', { name: 'crash', exe: path.join(dir, 'tool'), args: ['--crash'], env: [] });
      fs.writeFileSync(path.join(dir, 'tool'), '');
      const crashed = await call('ollama:launch', { id: custom.id, model: 'llama3.2:1b' });
      assert.equal(crashed.launched, false); assert.ok(crashed.rolledBack);
      st = await call('ollama:profiles'); assert.equal(st.profiles.find((x) => x.id === custom.id).lastModel, undefined);
    }
    await call('ollama:profileDelete', saved.id);
    st = await call('ollama:profiles');
    const snap = st.snapshots.find((x) => /^Deleted/.test(x.reason));
    assert.ok(snap.count >= 1);
    await call('ollama:profileRestore', snap.id);
    assert.ok((await call('ollama:profiles')).profiles.some((x) => x.id === saved.id), 'restore brings the deleted profile back');
  } finally { if (listening) fakeOllama.close(); }
});
