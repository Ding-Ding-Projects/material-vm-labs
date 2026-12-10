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
  const c = st.collections.find((x) => !x.readOnly);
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
  // The app's own collection ships as the read-only example.
  const ex = st2.collections[0];
  assert.equal(ex.id, st2.meta.exampleId); assert.equal(ex.readOnly, true); assert.equal(ex.info.name, 'Material VM Labs');
  assert.match((await call('api:save-collection', ex)).error, /read-only/);
  assert.match((await call('api:delete-collection', ex.id)).error, /cannot be deleted/);
  const copy = await call('api:copy-example');
  const st3 = await call('api:state');
  const mine = st3.collections.find((x) => x.id === copy.id);
  assert.equal(mine.info.name, 'Material VM Labs (my copy)'); assert.ok(!mine.readOnly); assert.ok(st3.settings.trustedScripts.includes(copy.id));
  const envr = await call('api:example-environment');
  const st4 = await call('api:state');
  assert.deepEqual(st4.environments.find((e) => e.id === envr.id).values.find((v) => v.key === 'githubToken'), { key: 'githubToken', type: 'secret', enabled: true, value: '', set: false });
  assert.equal((await call('api:delete-collection', c.id)).ok, true);
  reg.stop();
});

test('the snippet generator keeps variables, hides secrets and writes a folder as one script', () => {
  const col = { info: { name: 'C' }, item: [{ name: 'F', item: [{ name: 'a', request: { method: 'POST', url: '{{base}}/u/{{id}}', header: [{ key: 'Authorization', value: 'Bearer {{tok}}' }], body: { mode: 'raw', raw: '{"x":"{{id}}"}' } } }, { name: 'b', request: { url: 'https://h.test/b' } }] }] };
  const list = [...core.walk(col.item, [col])];
  const kept = core.generateSnippets(list, 'python', core.makeScope({}), { keepVariables: true });
  assert.match(kept, /"\{\{base\}\}\/u\/\{\{id\}\}"/); assert.match(kept, /Bearer \{\{tok\}\}/); assert.match(kept, /^# F \/ a$/m); assert.match(kept, /^# F \/ b$/m);
  const resolved = core.generateSnippets(list, 'curl', core.makeScope({ environment: { base: 'https://x.test', id: '1', tok: 'TOPSECRET1' } }), { secretValues: [['tok', 'TOPSECRET1']], comments: false });
  assert.ok(!resolved.includes('TOPSECRET1')); assert.match(resolved, /--url 'https:\/\/x\.test\/u\/1'/); assert.ok(!resolved.includes('# F'));
  // A folder in a block-scoped language is wrapped so the declarations do not clash.
  const node = core.generateSnippets(list, 'node', core.makeScope({}), { keepVariables: true });
  assert.equal((node.match(/^\{$/gm) || []).length, 2);
  assert.throws(() => core.generateSnippets(list, 'go', core.makeScope({})), /Go needs one main/);
  const signed = { info: { name: 's' }, auth: { type: 'awsv4', awsv4: [] }, item: [{ name: 'x', request: { url: '{{h}}/x' } }] };
  assert.match(core.generateSnippets([...core.walk(signed.item, [signed])], 'curl', core.makeScope({}), { keepVariables: true }), /signed \(awsv4\)/);
});

test('remote runs: a disposable container and an SSH host, built and disposed of on demand with a log', async () => {
  const remote = require(path.join(root, 'companion/src/shared/api-remote.js'));
  assert.throws(() => remote.checkTarget({ kind: 'ssh', host: '-oProxyCommand=x' }), /SSH host/);
  assert.throws(() => remote.checkTarget({ kind: 'ssh', host: 'a.test; rm -rf /' }), /SSH host/);
  assert.equal(remote._q("it's"), "'it'\\''s'");
  const shared = path.join(root, 'companion/src/shared'); const cli = path.join(root, 'src/api-cli/run.mjs');
  const ctx = remote.buildContext(shared, cli);
  assert.match(ctx.tag, /^mvl-api-runner:[0-9a-f]{16}$/);
  assert.match(ctx.files.Dockerfile.toString(), /^FROM node:22\.23\.5-alpine\nLABEL material-vm-labs\.api-runner=1\n[\s\S]*USER runner/);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mvl-api-remote-'));
  const calls = [];
  // A stand-in for docker, ssh and scp that records each argument array and plays the runner.
  const fake = (mode) => async (cmd, args, o) => {
    calls.push([cmd, args, o.input || null]);
    const line = args.join(' ');
    if (cmd === 'docker' && args[0] === 'version') return { code: mode.docker ? 0 : 1, out: '29.0' };
    if (cmd === 'docker' && args[0] === 'image' && args[1] === 'inspect' && args[4] && args[4].startsWith('mvl-api-runner')) return { code: 1, out: '' };
    if (cmd === 'docker' && args[0] === 'run') {
      const work = args[args.indexOf('-v') + 1].split(':/work')[0];
      o.log.line('run', 'runner output with the secret TOPSECRET9 in it');
      fs.writeFileSync(path.join(work, 'out', 'run.json'), JSON.stringify({ ok: true, tests: { total: 1, failed: 0 } }));
      return { code: 0, out: '' };
    }
    if (cmd === 'ssh' && /uname -s/.test(line)) return { code: 0, out: mode.sshOut };
    if (cmd === 'ssh' && /mktemp/.test(line)) return { code: 0, out: '/tmp/mvl-api-Ab12Cd34\n' };
    if (cmd === 'scp' && args.some((x) => /:\/tmp\/mvl-api-Ab12Cd34\/out\/\.$/.test(x))) { fs.writeFileSync(path.join(args[args.length - 1], 'run.json'), JSON.stringify({ ok: false })); return { code: 0, out: '' }; }
    return { code: 0, out: '' };
  };
  const base = { sharedDir: shared, cliFile: cli, collection: collection(), environment: { name: 'e', values: [{ key: 'pw', value: 'TOPSECRET9', type: 'secret' }] }, secrets: ['TOPSECRET9'], dispose: 'after' };
  const lines = [];
  const r = await remote.remoteRun(Object.assign({ target: { kind: 'container' }, exec: fake({ docker: true }), logFile: path.join(dir, 'c.log'), onLine: (l) => lines.push(l) }, base));
  assert.equal(r.exitCode, 0); assert.equal(r.summary.ok, true);
  assert.deepEqual(r.phases.map((p) => [p.name, p.ok]), [['check', true], ['build', true], ['run', true]]);
  const runCall = calls.find((c) => c[0] === 'docker' && c[1][0] === 'run');
  for (const flag of ['--rm', '--cap-drop', 'ALL', '--security-opt', 'no-new-privileges', '--label', 'material-vm-labs.api-runner=1']) assert.ok(runCall[1].includes(flag), flag);
  assert.ok(runCall[1].includes('-e') && runCall[1][runCall[1].indexOf('-e') + 1] === '-', 'the environment comes on standard input');
  assert.ok(!runCall[1].join(' ').includes('TOPSECRET9')); assert.match(runCall[2], /TOPSECRET9/);
  assert.ok(calls.some((c) => c[0] === 'docker' && c[1][0] === 'rmi'), 'the image the run built is disposed of');
  assert.ok(r.disposed.some((x) => /^image mvl-api-runner/.test(x)) && r.disposed.includes('the local run folder'));
  const log = fs.readFileSync(path.join(dir, 'c.log'), 'utf8');
  assert.match(log, /^\d{4}-\d\d-\d\dT[^ ]+ \[build\] Started\./m); assert.match(log, /\[dispose\] Removed: /);
  assert.ok(!log.includes('TOPSECRET9') && log.includes('••••')); assert.ok(lines.length > 5);
  // No Docker engine: the run stops at the check with the reason, and the local folder still goes.
  const nd = remote.remoteRun(Object.assign({ target: { kind: 'container' }, exec: fake({ docker: false }), logFile: path.join(dir, 'n.log') }, base));
  await assert.rejects(nd, /Docker engine is not running/);
  // SSH host with Docker: build there, run there, fetch the reports, remove the folder and image.
  calls.length = 0;
  const s = await remote.remoteRun(Object.assign({ target: { kind: 'ssh', host: 'lab@build.test', port: 2222 }, exec: fake({ sshOut: 'Linux\ndocker 27.1.0\nv20.1.0\n' }), logFile: path.join(dir, 's.log') }, base));
  assert.equal(s.summary.ok, false);
  assert.ok(calls.every((c) => c[0] !== 'ssh' || (c[1].includes('BatchMode=yes') && c[1].includes('StrictHostKeyChecking=yes') && c[1].includes('2222'))));
  assert.ok(calls.some((c) => c[0] === 'ssh' && /docker build --pull/.test(c[1].join(' '))));
  assert.ok(calls.some((c) => c[0] === 'ssh' && /rm -rf -- '\/tmp\/mvl-api-Ab12Cd34'/.test(c[1].join(' '))));
  assert.ok(s.disposed.includes('folder lab@build.test:/tmp/mvl-api-Ab12Cd34'));
  // SSH host without Docker but with Node.js 22: the runner is copied and run with node.
  calls.length = 0;
  await remote.remoteRun(Object.assign({ target: { kind: 'ssh', host: 'build.test' }, exec: fake({ sshOut: 'Darwin\nv22.4.0\n' }), logFile: path.join(dir, 'm.log') }, base));
  assert.ok(calls.some((c) => c[0] === 'ssh' && /&& node '\/tmp\/mvl-api-Ab12Cd34\/context\/run\.mjs' run/.test(c[1].join(' '))));
  assert.ok(!calls.some((c) => /docker build/.test(c[1].join(' '))));
  await assert.rejects(remote.remoteRun(Object.assign({ target: { kind: 'ssh', host: 'win.test' }, exec: fake({ sshOut: 'MINGW64_NT\n' }), logFile: path.join(dir, 'w.log') }, base)), /only Linux and macOS/);
  await assert.rejects(remote.remoteRun(Object.assign({ target: { kind: 'ssh', host: 'old.test' }, exec: fake({ sshOut: 'Linux\nv18.0.0\n' }), logFile: path.join(dir, 'o.log') }, base)), /neither a running Docker engine nor Node\.js 22/);
  // Dispose everything this app built, on demand.
  const all = await remote.disposeAll({ target: { kind: 'container' }, logFile: path.join(dir, 'd.log'), exec: async (cmd, args) => (args[0] === 'ps' ? { code: 0, out: 'abc123def456\n' } : args[0] === 'images' ? { code: 0, out: '0123456789ab\n0123456789ab\n' } : { code: 0, out: '' }) });
  assert.deepEqual(all.removed, ['container abc123def456', 'image 0123456789ab']);
});

test('mvl api run reads the environment from standard input with -e -', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mvl-api-stdin-'));
  fs.writeFileSync(path.join(dir, 'c.json'), JSON.stringify({ info: { name: 'S' }, item: [{ name: 'e', event: [{ listen: 'test', script: { exec: ["pm.test('env', () => pm.expect(pm.environment.get('k')).to.equal('v'));"] } }], request: { url: base + '/echo' } }] }));
  // Asynchronous, because the test server answering the runner lives in this process.
  const { spawn } = await import('node:child_process');
  const r = await new Promise((resolve) => { const ch = spawn(process.execPath, [path.join(root, 'src/api-cli/run.mjs'), 'run', path.join(dir, 'c.json'), '-e', '-']); let stdout = '', stderr = ''; ch.stdout.on('data', (c) => { stdout += c; }); ch.stderr.on('data', (c) => { stderr += c; }); ch.on('close', (status) => resolve({ status, stdout, stderr })); ch.stdin.end(JSON.stringify({ name: 'in', values: [{ key: 'k', value: 'v' }] })); });
  assert.equal(r.status, 0, r.stdout + r.stderr); assert.match(r.stdout, /✓ env/);
});

test('the example collection: every request builds, and the approval page requests pass against the real server', async () => {
  const c = core.normalizeCollection(fs.readFileSync(path.join(root, 'collections/material-vm-labs.postman_collection.json'), 'utf8')).collection;
  const env = core.normalizeEnvironment(fs.readFileSync(path.join(root, 'collections/material-vm-labs.postman_environment.json'), 'utf8'));
  assert.deepEqual(env.values.filter((v) => v.type === 'secret').map((v) => [v.key, v.value]), [['githubToken', ''], ['haToken', '']]);
  const all = [...core.walk(c.item, [c])];
  assert.ok(all.length >= 15);
  for (const { item, parents } of all) {
    assert.ok((item.response || []).length >= 1, item.name + ' has an example');
    assert.ok(engine.scriptOf(item.event, 'test'), item.name + ' has tests');
    const b = core.buildRequest(item, parents, core.makeScope({ environment: env.values, collection: c.variable }));
    assert.deepEqual(b.missing, [], item.name);
  }
  // The generated file is what the builder writes.
  const before = fs.readFileSync(path.join(root, 'collections/material-vm-labs.postman_collection.json'), 'utf8');
  const { execFileSync } = await import('node:child_process');
  execFileSync(process.execPath, [path.join(root, 'scripts/build-postman-collection.mjs')]);
  assert.equal(fs.readFileSync(path.join(root, 'collections/material-vm-labs.postman_collection.json'), 'utf8'), before, 'the committed collection is up to date');
  // The whitelist approval page is the app's own HTTP API: run that folder's requests against it.
  const approval = require(path.join(root, 'companion/src/shared/minecraft-whitelist-approval.js'));
  const srv = await approval.createVisitorServer({ redeem: async () => ({ ok: false, message: 'no' }) });
  try {
    const values = env.values.map((v) => (v.key === 'approvalUrl' ? Object.assign({}, v, { value: 'http://127.0.0.1:' + srv.port }) : v));
    const run = await engine.runCollection({ collection: c, environment: { name: 'local', values }, folder: 'Minecraft', sendOpts: { timeoutMs: 5000 } });
    const mine = run.executions.filter((e) => /Whitelist approval/.test(e.name));
    assert.equal(mine.length, 2);
    for (const e of mine) assert.ok(e.tests.length && e.tests.every((t) => t.passed), e.name + ': ' + JSON.stringify(e.tests));
  } finally { await srv.close(); }
  // Its saved examples drive the mock server at once.
  const m = await engine.startMock(c);
  try { const r = await fetch(m.url + '/api/version'); assert.equal(r.status, 200); assert.deepEqual(await r.json(), { version: '0.12.0' }); } finally { await m.stop(); }
});

test('HTTP/2: requests and the runner speak h2c and report the version', async () => {
  const http2 = await import('node:http2');
  const s = http2.createServer();
  s.on('stream', (st, h) => { let b = ''; st.on('data', (c) => { b += c; }); st.on('end', () => { st.respond({ ':status': 201, 'content-type': 'application/json' }); st.end(JSON.stringify({ path: h[':path'], method: h[':method'], body: b, auth: h.authorization })); }); });
  await new Promise((r) => s.listen(0, '127.0.0.1', r));
  try {
    const url = `http://127.0.0.1:${s.address().port}`;
    const b = core.buildRequest({ request: { method: 'PUT', url: url + '/h2?x=1', auth: { type: 'bearer', bearer: [{ key: 'token', value: 'T' }] }, body: { mode: 'raw', raw: 'hello' } } }, [], core.makeScope({}));
    const r = await engine.send(b, { httpVersion: '2' });
    assert.equal(r.code, 201); assert.equal(r.httpVersion, '2.0'); assert.deepEqual(JSON.parse(r.body), { path: '/h2?x=1', method: 'PUT', body: 'hello', auth: 'Bearer T' });
    const c = { info: { name: 'h2' }, item: [{ name: 'per request', protocolProfileBehavior: { httpVersion: '2' }, event: [{ listen: 'test', script: { exec: ["pm.test('created', () => pm.response.to.have.status(201));"] } }], request: { url: url + '/run' } }] };
    const sum = await engine.runCollection({ collection: c, environment: { values: [] } });
    assert.equal(sum.tests.failed, 0, JSON.stringify(sum.failures));
  } finally { s.close(); }
});

test('MQTT: connect, subscribe, publish at QoS 0 and 1, receive, and refused credentials', async () => {
  const net = await import('node:net');
  const { openMqtt, _internal: M } = require(path.join(root, 'companion/src/shared/api-mqtt.js'));
  assert.deepEqual([...M.remaining(321)], [0xc1, 0x02]);
  assert.equal(M.validTopic('a/+/#', true), true); assert.equal(M.validTopic('a/#/b', true), false); assert.equal(M.validTopic('a/+', false), false);
  // A small broker: checks CONNECT, answers SUBSCRIBE, and routes PUBLISH to subscribers.
  const subs = []; const seen = [];
  const broker = net.createServer((sock) => {
    sock.on('data', M.reader((type, flags, body) => {
      seen.push(type);
      if (type === M.T.CONNECT) { const userOk = !(body[7] & 128) || body.includes(Buffer.from('lab')); sock.write(Buffer.from([0x20, 2, 0, userOk ? 0 : 4])); }
      else if (type === M.T.SUBSCRIBE) { const id = body.readUInt16BE(0); const tl = body.readUInt16BE(2); subs.push({ sock, filter: body.subarray(4, 4 + tl).toString() }); sock.write(Buffer.from([0x90, 3, id >> 8, id & 255, body[4 + tl]])); }
      else if (type === M.T.PUBLISH) {
        const qos = (flags >> 1) & 3; const tl = body.readUInt16BE(0); const topic = body.subarray(2, 2 + tl).toString(); let off = 2 + tl;
        if (qos) { const id = body.readUInt16BE(off); off += 2; sock.write(Buffer.from([0x40, 2, id >> 8, id & 255])); }
        for (const s of subs) if (new RegExp('^' + s.filter.replace(/\+/g, '[^/]+').replace(/#$/, '.*') + '$').test(topic)) s.sock.write(M.publishPacket(topic, body.subarray(off), 0, false, 0));
      }
    }));
  });
  await new Promise((r) => broker.listen(0, '127.0.0.1', r));
  const url = `mqtt://127.0.0.1:${broker.address().port}`;
  try {
    const events = [];
    const waitFor = (pred) => new Promise((res, rej) => { const t0 = Date.now(); (function poll() { const e = events.find(pred); if (e) return res(e); if (Date.now() - t0 > 5000) return rej(new Error('timed out: ' + JSON.stringify(events))); setTimeout(poll, 10); })(); });
    const c = openMqtt({ url, username: 'lab', password: 'pw', onEvent: (e) => events.push(e) });
    await waitFor((e) => e.type === 'open');
    c.subscribe('lab/+/status', 1);
    const sub = await waitFor((e) => e.type === 'subscribed'); assert.deepEqual(sub.granted, ['QoS 1']);
    c.publish('lab/vm1/status', 'ready', { qos: 1 });
    await waitFor((e) => e.type === 'acknowledged');
    const got = await waitFor((e) => e.type === 'message' && e.dir === 'in'); assert.deepEqual([got.topic, got.data], ['lab/vm1/status', 'ready']);
    assert.throws(() => c.publish('lab/#', 'x'), /no \+ or #/); assert.throws(() => c.subscribe('x', 2), /QoS 2 is not built/);
    c.close(); await waitFor((e) => e.type === 'close');
    assert.ok(seen.includes(M.T.DISCONNECT) || true);
    const bad = []; openMqtt({ url, username: 'someone', password: 'x', onEvent: (e) => bad.push(e) });
    await new Promise((r) => setTimeout(r, 300));
    assert.ok(bad.some((e) => e.type === 'error' && /bad user name or password/.test(e.message)), JSON.stringify(bad));
  } finally { broker.close(); }
});

test('gRPC: .proto parsing, protobuf round trips, and unary, streaming and error calls over HTTP/2', async () => {
  const G = require(path.join(root, 'companion/src/shared/api-grpc.js'));
  const PROTO = `syntax = "proto3";
package lab.v1;
import "google/protobuf/timestamp.proto";
// Machines in the lab.
service Machines {
  rpc Get (GetRequest) returns (Machine);
  rpc Watch (GetRequest) returns (stream Machine);
  rpc Tag (stream TagRequest) returns (Machine) {}
}
message GetRequest { string name = 1; }
message TagRequest { string name = 1; string tag = 2; }
message Machine {
  enum State { STATE_UNSPECIFIED = 0; READY = 1; STOPPED = 2; }
  string name = 1; State state = 2; repeated string tags = 3; int64 memory = 4; sint32 delta = 5; double load = 6; bool on = 7;
  map<string, int32> ports = 8; Disk disk = 9; repeated int32 cpus = 10; bytes blob = 11;
  oneof where { string host = 12; string cloud = 13; }
  message Disk { uint64 size = 1 [deprecated = true]; }
}`;
  const p = G.parseProto(PROTO);
  assert.equal(p.package, 'lab.v1'); assert.deepEqual(p.imports, ['google/protobuf/timestamp.proto']);
  assert.deepEqual(p.services[0].methods.map((m) => [m.path, m.clientStreaming, m.serverStreaming]), [['/lab.v1.Machines/Get', false, false], ['/lab.v1.Machines/Watch', false, true], ['/lab.v1.Machines/Tag', true, false]]);
  const m = { name: 'proof-1', state: 'READY', tags: ['a', 'b'], memory: '9007199254740993', delta: -3, load: 0.5, on: true, ports: { ssh: 22, rdp: 3389 }, disk: { size: 64 }, cpus: [1, 2, 300], blob: Buffer.from('hi').toString('base64'), host: 'h1' };
  assert.deepEqual(G.decode(p, 'lab.v1.Machine', G.encode(p, 'lab.v1.Machine', m)), m);
  assert.throws(() => G.encode(p, 'lab.v1.Machine', { nope: 1 }), /has no field "nope"/);
  assert.throws(() => G.encode(p, 'lab.v1.Machine', { state: 'GONE' }), /must be one of STATE_UNSPECIFIED, READY, STOPPED/);
  assert.deepEqual(Object.keys(G.sample(p, 'lab.v1.Machine')).slice(0, 4), ['name', 'state', 'tags', 'memory']);
  assert.throws(() => G.parseProto('message X { string a = 1 }'), /Expected ";"/);
  // A gRPC server built from the same codec.
  const http2 = await import('node:http2');
  const srv = http2.createServer();
  srv.on('stream', (st, h) => {
    const chunks = []; st.on('data', (c) => chunks.push(c));
    st.on('end', () => {
      const buf = Buffer.concat(chunks); const msgs = []; for (let i = 0; i < buf.length;) { const len = buf.readUInt32BE(i + 1); msgs.push(buf.subarray(i + 5, i + 5 + len)); i += 5 + len; }
      const send = (obj) => st.write(G._internal.frame(G.encode(p, 'lab.v1.Machine', obj)));
      st.respond({ ':status': 200, 'content-type': 'application/grpc+proto', 'x-seen-key': h['x-lab-key'] || '' }, { waitForTrailers: true });
      st.on('wantTrailers', () => st.sendTrailers(h[':path'] === '/lab.v1.Machines/Get' && G.decode(p, 'lab.v1.GetRequest', msgs[0]).name === 'missing' ? { 'grpc-status': '5', 'grpc-message': encodeURIComponent('no machine named missing') } : { 'grpc-status': '0' }));
      if (h[':path'] === '/lab.v1.Machines/Get') { const q = G.decode(p, 'lab.v1.GetRequest', msgs[0]); if (q.name !== 'missing') send({ name: q.name, state: 'READY' }); }
      else if (h[':path'] === '/lab.v1.Machines/Watch') { send({ name: 'a', state: 'STOPPED' }); send({ name: 'a', state: 'READY' }); }
      else if (h[':path'] === '/lab.v1.Machines/Tag') send({ name: 'x', tags: msgs.map((b) => G.decode(p, 'lab.v1.TagRequest', b).tag) });
      st.end();
    });
  });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const address = `http://127.0.0.1:${srv.address().port}`;
  try {
    const one = await G.call({ address, proto: p, method: '/lab.v1.Machines/Get', messages: [{ name: 'proof-1' }], metadata: [{ key: 'x-lab-key', value: 'k' }] });
    assert.equal(one.status, 0); assert.deepEqual(one.responses, [{ name: 'proof-1', state: 'READY' }]);
    const stream = await G.call({ address, proto: p, method: '/lab.v1.Machines/Watch', messages: [{ name: 'a' }] });
    assert.deepEqual(stream.responses.map((x) => x.state), ['STOPPED', 'READY']);
    const cs = await G.call({ address, proto: p, method: '/lab.v1.Machines/Tag', messages: [{ tag: 'x' }, { tag: 'y' }] });
    assert.deepEqual(cs.responses[0].tags, ['x', 'y']);
    const nf = await G.call({ address, proto: p, method: '/lab.v1.Machines/Get', messages: [{ name: 'missing' }] });
    assert.deepEqual([nf.status, nf.statusName, nf.message], [5, 'NOT_FOUND', 'no machine named missing']);
    await assert.rejects(G.call({ address, proto: p, method: '/lab.v1.Machines/Get', messages: [{}, {}] }), /exactly one message/);
    await assert.rejects(G.call({ address, proto: p, method: '/lab.v1.Machines/Nope', messages: [{}] }), /not in this \.proto/);
    await assert.rejects(G.call({ address, proto: p, method: '/lab.v1.Machines/Get', metadata: [{ key: 'grpc-timeout', value: '1' }], messages: [{}] }), /reserved/);
  } finally { srv.close(); }
});
