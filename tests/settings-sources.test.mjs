// External settings sources for scheduled settings: the rules, the main-process reader against a
// real local HTTP server, and the panel in a browser with a mocked bridge.
// Run: node --test tests/settings-sources.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import os from 'node:os';
import fs from 'node:fs';
import http from 'node:http';
import Module, { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const core = require('../companion/src/shared/settings-sources-core.js');
// Private addresses are built from parts so no literal one sits in a public file.
const ip = (...p) => p.join('.');
let playwright;
for (const name of ['playwright', 'playwright-core']) { try { playwright = require(name); break; } catch { /* next */ } }

test('addresses: HTTPS for APIs, http only on this network for Home Assistant, no credentials in URLs', () => {
  assert.deepEqual(core.checkSource({ kind: 'api', url: 'https://cfg.example.com/focus.json' }), { ok: true, kind: 'api', url: 'https://cfg.example.com/focus.json' });
  assert.match(core.checkSource({ kind: 'api', url: 'http://cfg.example.com/focus.json' }).error, /must use HTTPS/);
  assert.match(core.checkSource({ kind: 'api', url: 'https://me:pw@cfg.example.com/' }).error, /never in the address/);
  for (const h of ['localhost', '127.0.0.1', 'homeassistant.local', 'ha.lan', ip(10, 0, 0, 4), ip(172, 20, 1, 1), ip(192, 168, 1, 50), 'ha.home.arpa']) {
    assert.equal(core.checkSource({ kind: 'homeassistant', url: `http://${h}:8123`, entity: 'input_boolean.focus' }).ok, true, h);
  }
  for (const h of ['example.com', '8.8.8.8', ip(172, 32, 0, 1), ip(192, 169, 0, 1)]) assert.match(core.checkSource({ kind: 'homeassistant', url: `http://${h}:8123`, entity: 'input_boolean.focus' }).error, /HTTPS unless/, h);
  assert.equal(core.checkSource({ kind: 'homeassistant', url: 'https://ha.example.com/', entity: 'binary_sensor.door' }).url, 'https://ha.example.com/api/states/binary_sensor.door');
  assert.match(core.checkSource({ kind: 'homeassistant', url: 'http://ha.local', entity: '../config' }).error, /entity id/);
});

test('answers: active booleans, Home Assistant on states, and exact reasons', () => {
  assert.deepEqual(core.readAnswer('api', 200, '{"active":true}'), { ok: true, active: true, detail: 'active is true' });
  assert.match(core.readAnswer('api', 200, '{"active":"yes"}').error, /no true or false "active"/);
  for (const st of ['on', 'home', 'open', 'true', 'playing', 'active', 'ON']) assert.equal(core.readAnswer('homeassistant', 200, JSON.stringify({ state: st })).active, true, st);
  for (const st of ['off', 'not_home', 'closed', 'unavailable', 'unknown']) assert.equal(core.readAnswer('homeassistant', 200, JSON.stringify({ state: st })).active, false, st);
  assert.match(core.readAnswer('homeassistant', 401, '').error, /refused the token/);
  assert.match(core.readAnswer('homeassistant', 404, '').error, /no such entity/);
  assert.match(core.readAnswer('api', 500, '').error, /HTTP 500/);
  assert.match(core.readAnswer('api', 200, '<html>').error, /not answer with JSON/);
  assert.throws(() => core.credentialKey('../x'), /Invalid rule id/);
});

test('a rule keeps its address but never a token, and validates its source fields', () => {
  const P = require('../companion/renderer/shared/tools/personal-core.js');
  const base = { id: 'rabcd12', label: 'Focus', enabled: true, every: true, days: [], start: '09:00', end: '17:00', setting: 'adhd.focus', value: true };
  assert.deepEqual(P.validateRule({ ...base, source: 'homeassistant', sourceUrl: 'http://homeassistant.local:8123', sourceEntity: 'input_boolean.focus' }), []);
  assert.match(P.validateRule({ ...base, source: 'homeassistant', sourceUrl: 'http://homeassistant.local:8123' }).join(' '), /entity id/);
  assert.match(P.validateRule({ ...base, source: 'api', sourceUrl: 'http://x.example/a' }).join(' '), /HTTPS address/);
  const seen = []; const out = P.resolve({ rules: [{ ...base, source: 'api', sourceUrl: 'https://x.example/a' }] }, new Date(2026, 11, 10, 10, 0), (src, r) => { seen.push([src, r.id]); return false; });
  assert.deepEqual(out, { values: {}, skipped: ['rabcd12'] }); assert.deepEqual(seen, [['api', 'rabcd12']]);
  const on = P.resolve({ rules: [{ ...base, source: 'api', sourceUrl: 'https://x.example/a' }] }, new Date(2026, 11, 10, 10, 0), () => true);
  assert.deepEqual(on.values['adhd.focus'], { value: true, ruleId: 'rabcd12' });
  const sched = fs.readFileSync(path.join(root, 'companion/renderer/shared/tools/personal-schedule.js'), 'utf8');
  assert.doesNotMatch(sched, /r\.token\s*=|token: t\.value\s*}\s*\)\s*;\s*r\./, 'the token is never put on the rule');
});

// The reader against a real HTTP server on 127.0.0.1, with Electron's safeStorage stood in for.
function loadIpc(sealed) {
  const fake = { safeStorage: { isEncryptionAvailable: () => sealed, encryptString: (s) => Buffer.from('sealed:' + s), decryptString: (b) => b.toString().replace(/^sealed:/, '') } };
  delete require.cache[require.resolve('../companion/src/shared/settings-sources-ipc.js')];
  const mod = require('../companion/src/shared/settings-sources-ipc.js');
  // register() asks for electron itself, so the stand-in is in place while it runs.
  return { register: (ipc, app) => { const orig = Module._load; Module._load = function (req, ...rest) { return req === 'electron' ? fake : orig.call(this, req, ...rest); }; try { mod.register(ipc, app); } finally { Module._load = orig; } } };
}
test('the main-process reader reads Home Assistant with the sealed token and caps what it reads', async () => {
  const seen = [];
  const server = http.createServer((req, res) => {
    seen.push([req.url, req.headers.authorization]);
    if (req.url === '/api/states/input_boolean.focus') { res.writeHead(req.headers.authorization === 'Bearer tok-123' ? 200 : 401, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ state: 'on' })); return; }
    if (req.url === '/api/states/input_boolean.huge') { res.writeHead(200); res.end('x'.repeat(100 * 1024)); return; }
    res.writeHead(404); res.end();
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const port = server.address().port;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mvl-src-'));
  const handlers = {}; const ipcMain = { removeHandler: () => {}, handle: (ch, fn) => { handlers[ch] = (a) => fn({}, a); } };
  try {
    loadIpc(true).register(ipcMain, { getPath: () => dir });
    const ask = (entity) => handlers['sources:check']({ ruleId: 'rabcd12', kind: 'homeassistant', url: `http://127.0.0.1:${port}`, entity });
    assert.match((await ask('input_boolean.focus')).error, /Store a Home Assistant long-lived access token/);
    assert.deepEqual(await handlers['sources:set-token']({ ruleId: 'rabcd12', token: 'tok-123' }), { ok: true });
    assert.doesNotMatch(fs.readFileSync(path.join(dir, 'settings-source-tokens.json'), 'utf8'), /"tok-123"/, 'the token is stored sealed');
    assert.deepEqual((await handlers['sources:has-token']('rabcd12')), { ok: true, stored: true, vault: true });
    const r = await ask('input_boolean.focus');
    assert.equal(r.ok, true); assert.equal(r.active, true); assert.equal(r.detail, 'state is "on"');
    assert.deepEqual(seen.at(-1), ['/api/states/input_boolean.focus', 'Bearer tok-123']);
    assert.match((await ask('input_boolean.huge')).error, /more than 64 KB/);
    assert.match((await ask('input_boolean.gone')).error, /no such entity/);
    await handlers['sources:forget-token']('rabcd12');
    assert.equal((await handlers['sources:has-token']('rabcd12')).stored, false);
    // No credential store: nothing is kept.
    const h2 = {}; loadIpc(false).register({ removeHandler: () => {}, handle: (ch, fn) => { h2[ch] = (a) => fn({}, a); } }, { getPath: () => dir });
    assert.match((await h2['sources:set-token']({ ruleId: 'rabcd12', token: 'x' })).error, /credential store is not available/);
  } finally { server.close(); }
});

const PAGE = `(function(){const ok=(d)=>Promise.resolve(d);
window.mvl={settings:()=>ok({stateRoot:'',theme:'light',reduceMotion:false,repo:'bundled'}),setSettings:(p)=>ok(p),recovered:()=>ok([]),dismissRecovered:()=>ok(true),cancel:()=>ok(true),receipts:()=>ok({receipts:[],dir:''}),metas:()=>ok({}),mediaInfo:()=>ok({dir:'',receipts:[],files:[]}),copy:()=>ok(true),openFolder:()=>ok(true),onLine:()=>{},ghStatus:()=>ok({ok:false}),runnerLive:()=>ok({}),ghRepos:()=>ok({ok:true,repos:[]}),run:(op)=>ok(op==='ls'?{ok:true,data:[]}:{ok:true,data:{}})};
window.mvlDocs={load:()=>ok({version:'0.1.0',docs:[]}),openExternal:()=>ok(true)};
window.mvlBuild={info:()=>ok({repo:'',running:null}),start:()=>ok({ok:true}),cancel:()=>ok(true),openFolder:()=>ok(true),onLine:()=>{},onState:()=>{}};
window.mvlDimsum={pick:()=>ok(null)};
try{localStorage.setItem('mvl.onboarding.manager','{"v":1,"done":true,"step":0,"results":{},"data":{}}')}catch{}
window.__src={tokens:{},checks:[],state:'on'};
window.mvlSources={check:(a)=>{window.__src.checks.push(a);return ok(window.__src.tokens[a.ruleId]?{ok:true,active:window.__src.state==='on',detail:'state is "'+window.__src.state+'"',at:Date.now()}:{ok:false,error:'Store a Home Assistant long-lived access token for this rule first.'})},
setToken:(a)=>{window.__src.tokens[a.ruleId]=true;return ok({ok:true})},forgetToken:(id)=>{delete window.__src.tokens[id];return ok({ok:true})},hasToken:(id)=>ok({ok:true,stored:!!window.__src.tokens[id],vault:true})};
})();`;

test('the panel tests a Home Assistant source, keeps the token out of the rule and applies the rule', { skip: !playwright, timeout: 180000 }, async () => {
  const browser = await playwright.chromium.launch();
  try {
    const p = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    const errors = []; p.on('pageerror', (e) => errors.push(String(e)));
    await p.addInitScript(PAGE);
    await p.goto(pathToFileURL(path.join(root, 'companion/renderer/manager/index.html')).href);
    await p.waitForFunction(() => !!window.MVLTools, null, { timeout: 30000 });
    errors.length = 0;
    await p.evaluate(() => window.MVLTools.open('personal-schedule'));
    const host = p.locator('dialog.tools-host');
    await host.locator('[data-psc-add]').click();
    await host.locator('[data-f="label"]').fill('Focus when HA says so');
    await host.locator('[data-f="setting"]').selectOption('adhd.focus');
    await host.locator('[data-f="value"]').selectOption('true');
    await host.locator('[data-f="start"]').fill('00:00'); await host.locator('[data-f="end"]').fill('00:00');
    await host.locator('[data-f="source"]').selectOption('homeassistant');
    await host.locator('[data-psc-entity-row]').waitFor({ state: 'visible' });
    assert.deepEqual(await host.locator('[data-f="source"] option').allTextContents(), ['This device', 'HTTPS API: applies while it says active', 'Home Assistant entity: applies while it is on']);
    await host.locator('[data-f="sourceUrl"]').fill('http://homeassistant.local:8123');
    await host.locator('[data-f="sourceEntity"]').fill('input_boolean.focus');
    await host.locator('[data-psc-test]').click();
    await host.getByText('No answer: Store a Home Assistant long-lived access token for this rule first.').waitFor();
    await host.locator('[data-psc-token]').fill('tok-123');
    await host.locator('[data-psc-test]').click();
    await host.getByText('The source answered: state is "on". The rule would apply now inside its window.').waitFor();
    assert.equal(await host.locator('[data-psc-token]').inputValue(), '', 'the token field is cleared once it is sealed');
    await host.locator('[data-psc-form] button[type="submit"]').click();
    await host.getByText(/Applying now \(source on\)/).waitFor({ timeout: 10000 });
    const saved = await p.evaluate(() => localStorage.getItem('mvl-schedule'));
    assert.match(saved, /"sourceEntity":"input_boolean.focus"/); assert.doesNotMatch(saved, /tok-123/, 'no token is saved with the rule');
    await p.evaluate(() => { window.__src.state = 'off'; window.MVLPersonal.schedule.evaluate(); });
    await p.evaluate(() => { const r = window.MVLPersonal.schedule.rules()[0]; return window.mvlSources.check({ ruleId: r.id }); });
    assert.deepEqual(errors, []);
  } finally { await browser.close(); }
});
