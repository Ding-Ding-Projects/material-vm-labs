// The API running machine: engine, runner, sandbox, mock server, command-line runner and the
// main-process handlers. Everything talks to servers started here on 127.0.0.1.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const core = require(path.join(root, 'companion/src/shared/api-core.js'));
const engine = require(path.join(root, 'companion/src/shared/api-engine.js'));

let server, base;
before(async () => {
  server = http.createServer((q, r) => {
    let b = ''; q.on('data', (c) => { b += c; });
    q.on('end', () => {
      if (q.url === '/redirect') { r.writeHead(302, { location: '/echo/after' }); return r.end(); }
      if (q.url === '/digest') {
        if (!/^Digest /.test(q.headers.authorization || '')) { r.writeHead(401, { 'www-authenticate': 'Digest realm="lab", qop="auth", nonce="abc123", opaque="xyz"' }); return r.end(); }
        r.writeHead(200, { 'content-type': 'text/plain' }); return r.end('digest ok');
      }
      if (q.url === '/token') { r.writeHead(200, { 'content-type': 'application/json' }); return r.end(JSON.stringify({ access_token: 'tok-' + (q.headers.authorization ? 'basic' : 'body'), expires_in: 60, token_type: 'Bearer' })); }
      r.writeHead(200, { 'content-type': 'application/json', 'set-cookie': 'sid=42; Path=/' });
      r.end(JSON.stringify({ method: q.method, path: q.url, headers: q.headers, body: b }));
    });
  });
  await new Promise((res) => server.listen(0, '127.0.0.1', res));
  base = `http://127.0.0.1:${server.address().port}`;
});
after(() => server.close());

test('variables follow Postman precedence and resolve nested names', () => {
  const s = core.makeScope({ local: { a: 'local' }, data: { a: 'data', b: 'data' }, environment: [{ key: 'b', value: 'env' }, { key: 'c', value: '{{d}}' }], collection: [{ key: 'd', value: 'deep' }], globals: { e: 'global' } });
  const missing = new Set();
  assert.equal(core.resolve('{{a}} {{b}} {{c}} {{e}} {{nope}}', s, missing), 'local data deep global {{nope}}');
  assert.deepEqual([...missing], ['nope']);
  assert.match(core.resolve('{{$guid}}', s), /^[0-9a-f-]{36}$/);
});

test('requests inherit authorization from folders and the collection', () => {
  const c = { info: { name: 'x' }, auth: { type: 'bearer', bearer: [{ key: 'token', value: '{{t}}' }] }, item: [{ name: 'f', auth: { type: 'apikey', apikey: [{ key: 'key', value: 'K' }, { key: 'value', value: 'V' }, { key: 'in', value: 'query' }] }, item: [{ name: 'r', request: { method: 'GET', url: 'https://a.test/x/:id', auth: { type: 'inherit' } } }] }, { name: 'top', request: { url: 'https://a.test/' } }] };
  const s = core.makeScope({ environment: { t: 'T1' } });
  const r = core.findItem(c, 'r'); r.item.request.url = { raw: 'https://a.test/x/:id', variable: [{ key: 'id', value: '7' }] };
  assert.equal(core.buildRequest(r.item, r.parents, s).url, 'https://a.test/x/7?K=V');
  const t = core.findItem(c, 'top');
  assert.equal(core.buildRequest(t.item, t.parents, s).headers.find((h) => h.key === 'Authorization').value, 'Bearer T1');
});

test('digest answers the RFC 2617 example', () => {
  const h = core.digestAnswer('Digest realm="testrealm@host.com", qop="auth,auth-int", nonce="dcd98b7102dd2f0e8b11d0f600bfb0c093", opaque="5ccc069c403ebaf9f0171e9517f40e41"', { method: 'GET', url: 'http://host.com/dir/index.html' }, { username: 'Mufasa', password: 'Circle Of Life' }, '0a4f113b');
  assert.match(h, /response="6629fae49393a05397450978507c4ef1"/);
});

test('signing schemes produce well-formed headers', () => {
  const now = new Date('2026-01-02T03:04:05Z');
  const aws = core.applyAuth({ method: 'GET', url: 'https://svc.test/a?b=1' }, { type: 'awsv4', awsv4: [{ key: 'accessKey', value: 'AK' }, { key: 'secretKey', value: 'SK' }, { key: 'region', value: 'eu-west-1' }, { key: 'service', value: 's3' }] }, core.makeScope({}), { now });
  assert.match(aws.headers.Authorization, /^AWS4-HMAC-SHA256 Credential=AK\/20260102\/eu-west-1\/s3\/aws4_request, SignedHeaders=host;x-amz-content-sha256;x-amz-date, Signature=[0-9a-f]{64}$/);
  const o1 = core.applyAuth({ method: 'POST', url: 'https://a.test/r' }, { type: 'oauth1', oauth1: { consumerKey: 'ck', consumerSecret: 'cs' } }, core.makeScope({}), { now, nonce: 'n' });
  assert.match(o1.headers.Authorization, /^OAuth oauth_consumer_key="ck", oauth_nonce="n", oauth_signature="[^"]+", oauth_signature_method="HMAC-SHA1", oauth_timestamp="1767323045", oauth_version="1.0"$/);
  const jwt = core.applyAuth({ method: 'GET', url: 'https://a.test/' }, { type: 'jwt', jwt: [{ key: 'secret', value: 's' }, { key: 'payload', value: '{"sub":"1"}' }] }, core.makeScope({}), { now });
  const [h, p] = jwt.headers.Authorization.slice(7).split('.');
  assert.equal(JSON.parse(Buffer.from(h, 'base64url')).alg, 'HS256');
  assert.deepEqual(JSON.parse(Buffer.from(p, 'base64url')), { sub: '1', iat: 1767323045 });
  assert.match(core.applyAuth({ method: 'GET', url: 'https://a.test/' }, { type: 'hawk', hawk: { authId: 'i', authKey: 'k' } }, core.makeScope({}), { now, nonce: 'n' }).headers.Authorization, /^Hawk id="i", ts="1767323045", nonce="n", mac="/);
  assert.throws(() => core.applyAuth({ method: 'GET', url: 'https://a.test/' }, { type: 'ntlm' }, core.makeScope({})), /NTLM .* not built yet/);
});

test('imports cURL, OpenAPI, HAR, Insomnia and Postman v2.0', () => {
  const c = core.fromCurl(`curl 'https://a.test/u?x=1' -X PUT -H 'Content-Type: application/json' --data-raw '{"a":"b c"}' -u me:pw --compressed`);
  assert.equal(c.request.method, 'PUT'); assert.equal(c.request.body.raw, '{"a":"b c"}'); assert.equal(c.request.auth.type, 'basic');
  assert.equal(core.fromCurl('curl -G https://a.test -d q=1 -d r=2').request.url.raw, 'https://a.test/?q=1&r=2');
  assert.equal(core.sniff('curl https://a.test'), 'curl');
  const oa = core.fromOpenApi({ openapi: '3.0.0', info: { title: 'Pets' }, servers: [{ url: 'https://pets.test/v1' }], components: { schemas: { Pet: { type: 'object', required: ['name'], properties: { name: { type: 'string', example: 'Rex' }, age: { type: 'integer' } } } }, securitySchemes: { k: { type: 'apiKey', in: 'header', name: 'X-Key' } } }, paths: { '/pets/{id}': { get: { tags: ['pets'], summary: 'One pet', parameters: [{ name: 'id', in: 'path', required: true }] } }, '/pets': { post: { tags: ['pets'], requestBody: { content: { 'application/json': { schema: { $ref: '#/components/schemas/Pet' } } } } } } } });
  assert.equal(oa.info.name, 'Pets'); assert.equal(oa.variable[0].value, 'https://pets.test/v1'); assert.equal(oa.item[0].name, 'pets');
  assert.equal(oa.item[0].item[0].request.url.raw, '{{baseUrl}}/pets/:id');
  assert.deepEqual(JSON.parse(oa.item[0].item[1].request.body.raw), { name: 'Rex', age: 0 });
  assert.equal(oa.auth.type, 'apikey');
  const har = core.fromHar({ log: { entries: [{ request: { method: 'POST', url: 'https://h.test/a', headers: [{ name: 'Host', value: 'h' }, { name: 'X', value: '1' }], postData: { mimeType: 'application/json', text: '{}' } } }] } });
  assert.deepEqual(har.item[0].request.header, [{ key: 'X', value: '1' }]);
  const ins = core.fromInsomnia({ _type: 'export', __export_format: 4, resources: [{ _id: 'w', _type: 'workspace', name: 'Ins' }, { _id: 'g', _type: 'request_group', parentId: 'w', name: 'G' }, { _id: 'r', _type: 'request', parentId: 'g', name: 'R', method: 'GET', url: '{{ _.host }}/x' }] });
  assert.equal(ins.item[0].item[0].request.url.raw, '{{host}}/x');
  const v20 = core.normalizeCollection({ info: { name: 'old' }, item: [{ name: 'a', request: { url: 'https://a.test', method: 'GET', auth: { type: 'basic', basic: { username: 'u', password: 'p' } } } }] }).collection;
  assert.deepEqual(v20.item[0].request.auth.basic, [{ key: 'username', value: 'u' }, { key: 'password', value: 'p' }]);
  assert.equal(v20.info.schema, core.SCHEMA_V21);
});

test('code snippets in every listed language', () => {
  const built = core.buildRequest({ request: { method: 'POST', url: 'https://a.test/x', header: [{ key: 'X-A', value: "it's" }], body: { mode: 'raw', raw: '{"a":1}', options: { raw: { language: 'json' } } } } }, [], core.makeScope({}));
  for (const [lang] of core.SNIPPET_LANGS) assert.ok(core.snippet(lang, built).includes('https://a.test/x'), lang);
  assert.match(core.snippet('curl', built), /--header 'X-A: it'\\''s'/);
});

test('CSV and JSON data files', () => {
  assert.deepEqual(core.parseCsv('a,b\r\n1,"x, ""y"""\n\n2,3\n'), [{ a: '1', b: 'x, "y"' }, { a: '2', b: '3' }]);
  assert.deepEqual(core.parseDataFile('d.json', '[{"n":1,"o":{"p":2}}]'), [{ n: '1', o: '{"p":2}' }]);
});

const collection = () => ({
  info: { name: 'Lab API' }, variable: [{ key: 'base', value: base }],
  item: [
    { name: 'Login', event: [{ listen: 'prerequest', script: { exec: ["pm.environment.set('user', pm.iterationData.get('user') || 'anon');"] } }, { listen: 'test', script: { exec: ["pm.test('status 200', () => pm.response.to.have.status(200));", "pm.test('user sent', () => pm.expect(pm.response.json().body).to.include(pm.environment.get('user')));", "pm.collectionVariables.set('seen', 'yes');"] } }], request: { method: 'POST', url: '{{base}}/echo/login', body: { mode: 'urlencoded', urlencoded: [{ key: 'user', value: '{{user}}' }] } } },
    { name: 'Skip me', event: [{ listen: 'prerequest', script: { exec: ['pm.execution.skipRequest();'] } }], request: { url: '{{base}}/never' } },
    { name: 'Follow', event: [{ listen: 'test', script: { exec: ["pm.test('redirected with cookie', () => { pm.expect(pm.response.json().path).to.equal('/echo/after'); pm.expect(pm.response.json().headers.cookie).to.equal('sid=42'); });", "pm.test('schema', () => pm.response.to.have.jsonSchema({ type: 'object', required: ['method'] }));", "pm.test('deliberately wrong', () => pm.expect(pm.response.code).to.be.oneOf([500]));"] } }], request: { url: '{{base}}/redirect' } }
  ]
});

test('the runner runs scripts, data rows, flow control, cookies and redirects', async () => {
  const s = await engine.runCollection({ collection: collection(), environment: { name: 'local', values: [] }, data: [{ user: 'ada' }, { user: 'lin' }] });
  assert.equal(s.iterations.total, 2);
  assert.equal(s.requests.total, 4);
  assert.equal(s.executions.filter((e) => e.skipped).length, 2);
  assert.equal(s.tests.total, 10);
  assert.equal(s.tests.failed, 2);
  assert.ok(s.failures.every((f) => f.test === 'deliberately wrong'));
  assert.equal(s.variables.environment.user, 'lin');
  assert.equal(s.variables.collection.seen, 'yes');
  assert.match(engine.junitReport(s), /<testsuites name="Lab API" tests="10" failures="2">/);
  assert.match(engine.htmlReport(s), /<h1>Lab API<\/h1>/);
  assert.match(engine.cliReport(s), /tests 10 \(failed 2, skipped 0\)/);
});

test('setNextRequest(null) stops and bail stops at the first failure', async () => {
  const c = collection(); c.item[0].event[1].script.exec.push('postman.setNextRequest(null);');
  const s = await engine.runCollection({ collection: c, environment: { values: [] } });
  assert.equal(s.executions.length, 1);
  const b = await engine.runCollection({ collection: collection(), environment: { values: [] }, iterations: 3, bail: true });
  assert.match(b.stopped, /bail/);
  assert.equal(b.iterations.failed, 1);
});

test('scripts cannot read or write files or start programs', async () => {
  const sb = new engine.Sandbox();
  try {
    const r = await sb.run("const p = pm.constructor.constructor('return process')(); const out = []; for (const f of [() => p.getBuiltinModule('fs').readFileSync('/etc/hosts'), () => p.getBuiltinModule('fs').writeFileSync('x.txt', 'x'), () => p.getBuiltinModule('child_process').execSync('whoami')]) { try { f(); out.push('allowed'); } catch (e) { out.push(e.code); } } pm.test('blocked', () => pm.expect(out).to.eql(['ERR_ACCESS_DENIED', 'ERR_ACCESS_DENIED', 'ERR_ACCESS_DENIED']));", {});
    assert.equal(r.error, null);
    assert.deepEqual(r.tests.map((t) => [t.name, t.passed, t.error]), [['blocked', true, null]]);
    const r2 = await sb.run("require('fs')", {});
    assert.match(r2.error, /require\('fs'\) is not available/);
  } finally { sb.stop(); }
});

test('digest, OAuth 2.0 client credentials and the send timings', async () => {
  const built = core.buildRequest({ request: { url: base + '/digest', auth: { type: 'digest', digest: [{ key: 'username', value: 'u' }, { key: 'password', value: 'p' }] } } }, [], core.makeScope({}));
  assert.equal(built.needs, 'digest-challenge');
  const r = await engine.send(built, { digestAuth: { username: 'u', password: 'p' } });
  assert.equal(r.code, 200); assert.equal(r.body, 'digest ok'); assert.equal(r.redirects[0].digest, true);
  assert.ok(r.timings.total >= 0 && typeof r.timings.firstByte === 'number');
  const t = await engine.fetchOAuth2Token({ accessTokenUrl: base + '/token', clientId: 'c', clientSecret: 's' });
  assert.equal(t.accessToken, 'tok-basic'); assert.ok(t.expiresAt > Date.now());
});

test('the mock server answers from saved examples on 127.0.0.1', async () => {
  const c = { info: { name: 'm' }, item: [{ name: 'Pet', request: { method: 'GET', url: '{{baseUrl}}/pets/:id' }, response: [{ name: 'ok', code: 200, header: [{ key: 'Content-Type', value: 'application/json' }], body: '{"name":"Rex"}' }, { name: 'gone', code: 404, body: 'none' }] }] };
  const hits = [];
  const m = await engine.startMock(c, { onHit: (h) => hits.push(h) });
  try {
    assert.match(m.url, /^http:\/\/127\.0\.0\.1:\d+$/);
    const a = await fetch(m.url + '/pets/3'); assert.equal(a.status, 200); assert.deepEqual(await a.json(), { name: 'Rex' });
    const b = await fetch(m.url + '/pets/3', { headers: { 'x-mock-response-name': 'gone' } }); assert.equal(b.status, 404);
    const c404 = await fetch(m.url + '/nothing'); assert.equal(c404.status, 404);
    assert.equal(hits.length, 3);
  } finally { await m.stop(); }
});

test('mvl api run behaves like Newman: options, exit code and reports', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mvl-api-'));
  fs.writeFileSync(path.join(dir, 'c.json'), JSON.stringify(collection()));
  fs.writeFileSync(path.join(dir, 'd.csv'), 'user\nzed\n');
  const { main, parseArgs } = await import(path.join(root, 'src/api-cli/run.mjs'));
  assert.throws(() => parseArgs(['run']), /Name the collection/);
  assert.throws(() => parseArgs(['run', 'c.json', '-r', 'teamcity']), /Unknown reporter/);
  let out = '', err = '';
  const io = { out: { write: (s) => { out += s; } }, err: { write: (s) => { err += s; } } };
  const code = await main(['run', path.join(dir, 'c.json'), '-d', path.join(dir, 'd.csv'), '-r', 'cli,junit,json', '--reporter-junit-export', path.join(dir, 'r.xml'), '--reporter-json-export', path.join(dir, 'r.json'), '--env-var', 'x=1'], io);
  assert.equal(code, 1, err);
  assert.match(out, /✗ deliberately wrong/);
  assert.match(fs.readFileSync(path.join(dir, 'r.xml'), 'utf8'), /failures="1"/);
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'r.json'), 'utf8')).variables.environment.user, 'zed');
  assert.equal(await main(['run', path.join(dir, 'c.json'), '-r', 'json', '--reporter-json-export', path.join(dir, 'r2.json'), '--suppress-exit-code'], io), 0);
  assert.equal(await main(['run', path.join(dir, 'missing.json')], io), 1);
});

test('main-process handlers keep secrets sealed and gate scripts behind trust', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mvl-api-ipc-'));
  const handlers = new Map();
  const ipcMain = { removeHandler: (c) => handlers.delete(c), handle: (c, fn) => handlers.set(c, fn) };
  const Module = require('node:module');
  const orig = Module._load;
  const sent = [];
  let reg;
  Module._load = function (req, ...rest) {
    if (req === 'electron') return { safeStorage: { isEncryptionAvailable: () => true, encryptString: (s) => Buffer.from('sealed:' + Buffer.from(s).toString('base64')), decryptString: (b) => Buffer.from(String(b).slice(7), 'base64').toString() } };
    return orig.call(this, req, ...rest);
  };
  try {
    delete require.cache[require.resolve(path.join(root, 'companion/src/shared/api-ipc.js'))];
    reg = require(path.join(root, 'companion/src/shared/api-ipc.js')).register(ipcMain, { getPath: () => dir });
  } finally { Module._load = orig; }
  const call = (c, a) => handlers.get(c)({ sender: { send: (ch, v) => sent.push([ch, v]) } }, a);
  const imp = await call('api:import', { text: JSON.stringify(collection()) });
  assert.equal(imp.ok, true, imp.error); assert.equal(imp.hasScripts, true); assert.equal(imp.requests, 3);
  const env = await call('api:save-environment', { name: 'Lab', values: [{ key: 'user', value: 'kim' }, { key: 'pw', value: 'hunter2-secret', type: 'secret' }] });
  await call('api:set-active-environment', env.id);
  const st = await call('api:state');
  assert.deepEqual(st.environments[0].values[1], { key: 'pw', type: 'secret', enabled: true, value: '', set: true });
  assert.ok(!fs.readFileSync(path.join(dir, 'api-workspace.json'), 'utf8').includes('hunter2-secret'));
  assert.ok(!fs.readFileSync(path.join(dir, 'api-secrets.json'), 'utf8').includes('hunter2-secret'));
  const c = st.collections[0];
  const first = await call('api:send', { collectionId: c.id, itemId: c.item[0].id });
  assert.equal(first.ok, true, first.error); assert.match(first.response.scriptsSkipped, /trust them first/);
  assert.equal(JSON.parse(first.response.body).body, 'user=kim');
  await call('api:trust-scripts', c.id);
  const second = await call('api:send', { collectionId: c.id, itemId: c.item[0].id });
  assert.deepEqual(second.response.tests.map((t) => t.passed), [true, true]);
  // The secret is swapped back to its variable name in code snippets.
  const adhoc = { name: 'a', request: { url: base + '/x', header: [{ key: 'X-Pw', value: '{{pw}}' }] } };
  const sn = await call('api:snippet', { item: adhoc, lang: 'curl' });
  assert.ok(sn.text.includes('{{pw}}') && !sn.text.includes('hunter2-secret'));
  const exp = await call('api:export-environment', env.id);
  assert.ok(!exp.text.includes('hunter2-secret')); assert.equal(exp.secretsLeftOut, 1);
  const run = await call('api:run', { collectionId: c.id, iterations: 1 });
  assert.equal(run.summary.tests.failed, 1);
  assert.ok(sent.some(([ch, v]) => ch === 'api:run-event' && v.type === 'request'));
  const pm = await call('api:export', { collectionId: c.id, format: 'postman' });
  assert.equal(JSON.parse(pm.text).info.schema, core.SCHEMA_V21);
  const st2 = await call('api:state');
  assert.equal(st2.history.length, 2);
  assert.equal((await call('api:delete-collection', c.id)).ok, true);
  reg.stop();
});
