// The API running machine on the documentation site: the Buffer and crypto stand-in against Node's
// own, and the tool in a browser served over HTTP, sending to a local server that allows CORS,
// running pm scripts in the sandboxed frame, generating code and saying what a browser cannot do.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import crypto from 'node:crypto';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let playwright;
for (const name of ['playwright', 'playwright-core']) { try { playwright = require(name); break; } catch { /* next */ } }

test('the browser Buffer and crypto stand-in matches Node', () => {
  const ctx = { self: {}, TextEncoder, TextDecoder, atob, btoa, crypto: { getRandomValues: (b) => crypto.randomFillSync(b), randomUUID: () => crypto.randomUUID() } };
  ctx.self = ctx; vm.createContext(ctx);
  vm.runInContext(fs.readFileSync(path.join(root, 'companion/renderer/shared/tools/api-web-shim.js'), 'utf8'), ctx);
  const W = ctx.MVLWebCrypto, B = ctx.MVLBuffer;
  for (const msg of ['', 'abc', 'x'.repeat(55), 'y'.repeat(64), 'ünïcödé ✓ '.repeat(40)]) {
    for (const alg of ['md5', 'sha1', 'sha256', 'sha384', 'sha512']) {
      assert.equal(W.createHash(alg).update(msg).digest('hex'), crypto.createHash(alg).update(msg).digest('hex'), alg + ' of ' + msg.length);
      assert.equal(W.createHmac(alg, 'key-' + msg.slice(0, 200)).update(msg).digest('base64'), crypto.createHmac(alg, 'key-' + msg.slice(0, 200)).update(msg).digest('base64'), 'hmac ' + alg);
    }
  }
  assert.equal(W.createHmac('sha256', 'k'.repeat(100)).update('m').digest('hex'), crypto.createHmac('sha256', 'k'.repeat(100)).update('m').digest('hex'), 'long keys are hashed first');
  assert.equal(B.from('hello ✓').toString('base64'), Buffer.from('hello ✓').toString('base64'));
  assert.equal(B.from(Buffer.from('hi there').toString('base64'), 'base64').toString(), 'hi there');
  assert.equal(B.from('6869', 'hex').toString(), 'hi');
});

test('the site\'s API running machine sends, scripts and generates code in a browser', { skip: !playwright || !fs.existsSync(path.join(root, 'site/dist/tools.html')), timeout: 180000 }, async () => {
  const dist = path.join(root, 'site/dist');
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml' };
  const site = http.createServer((q, r) => { const f = path.join(dist, decodeURIComponent(q.url.split('?')[0])); if (!f.startsWith(dist) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': types[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r); });
  const apiSrv = http.createServer((q, r) => { let b = ''; q.on('data', (c) => { b += c; }); q.on('end', () => { if (q.method === 'OPTIONS') { r.writeHead(204, { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }); return r.end(); } r.writeHead(q.url === '/nocors' ? 200 : 201, q.url === '/nocors' ? {} : { 'content-type': 'application/json', 'access-control-allow-origin': '*' }); r.end(JSON.stringify({ path: q.url, method: q.method, auth: q.headers.authorization || null, body: b })); }); });
  await new Promise((res) => site.listen(0, '127.0.0.1', res)); await new Promise((res) => apiSrv.listen(0, '127.0.0.1', res));
  const api = `http://127.0.0.1:${apiSrv.address().port}`;
  const browser = await playwright.chromium.launch();
  try {
    const p = await browser.newPage({ viewport: { width: 1280, height: 1000 } });
    const errors = []; p.on('pageerror', (e) => errors.push(String(e)));
    await p.goto(`http://127.0.0.1:${site.address().port}/tools.html`);
    await p.waitForFunction(() => window.MVLTools && window.MVLTools.list().some((t) => t.id === 'api-running-machine') && window.mvlApi && window.mvlApi.web, null, { timeout: 30000 });
    await p.evaluate(() => window.MVLTools.open('api-running-machine'));
    const t = p.locator('.ar-root');
    await t.locator('text=Material VM Labs (example)').first().waitFor();
    // Import a collection with a test script, trust it, send through fetch and see the tests.
    const coll = { info: { name: 'Web' }, auth: { type: 'bearer', bearer: [{ key: 'token', value: 'T' }] }, item: [{ name: 'Create', event: [{ listen: 'test', script: { exec: ["pm.test('created', () => pm.response.to.have.status(201));", "pm.test('json path', () => pm.expect(pm.response.json().path).to.equal('/things'));", "try { await fetch('https://example.com'); console.log('escaped'); } catch (e) { console.log('blocked'); }"] } }], request: { method: 'POST', url: api + '/things', body: { mode: 'raw', raw: '{"a":1}', options: { raw: { language: 'json' } } } } }, { name: 'No CORS', request: { url: api + '/nocors' } }] };
    await t.locator('[data-a="import"]').click();
    await t.locator('[data-f="imptext"]').fill(JSON.stringify(coll));
    await t.locator('[data-a="imp-go"]').click();
    await t.locator('[data-x="impres"]').getByText('Imported Web').waitFor();
    await t.locator('[data-a="trust"]').first().click();
    await t.locator('.ar-node', { hasText: 'Create' }).click();
    await t.locator('[data-a="send"]').click();
    await t.locator('.ar-chip.ok', { hasText: '2 of 2 tests passed' }).waitFor();
    await t.locator('[data-rtab="console"]').click();
    assert.match(await t.locator('[data-x="rbody"]').textContent(), /blocked/, 'scripts cannot reach the network from the sandboxed frame');
    await t.locator('.ar-node', { hasText: 'No CORS' }).click();
    await t.locator('[data-a="send"]').click();
    await t.getByText(/could not send this request or read its answer/).waitFor();
    // Code and the honest limits.
    await t.locator('[data-a="snip"]').click();
    await p.waitForFunction(() => /\/nocors/.test(document.querySelector('[data-x="snippets"] pre').textContent));
    assert.match(await t.locator('[data-x="remote"]').textContent(), /need the desktop app/);
    assert.match(await t.locator('[data-x="mock"]').textContent(), /cannot do/);
    assert.deepEqual(errors, []);
  } finally { await browser.close(); site.close(); apiSrv.close(); }
});
