#!/usr/bin/env node
// Writes collections/material-vm-labs.postman_collection.json and its environment: the master
// Postman collection of every HTTP API Material VM Labs serves or calls. The API running machine in
// the apps ships it as its read-only example collection. Run after changing an API the app uses.
// Example responses are labelled "Example (shape)": they show the documented shape, not a recording.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'collections');
const t = (...lines) => [{ listen: 'test', script: { type: 'text/javascript', exec: lines } }];
const ok200 = "pm.test('status is 200', () => pm.response.to.have.status(200));";
const json = (v) => JSON.stringify(v, null, 2);
const ex = (name, code, body, ct = 'application/json') => ({ name, code, status: code === 200 ? 'OK' : code === 201 ? 'Created' : '', header: [{ key: 'Content-Type', value: ct }], body: typeof body === 'string' ? body : json(body) });
const req = (name, method, url, o = {}) => ({ name, request: Object.assign({ method, url: { raw: url }, header: o.header || [], description: o.description || '' }, o.body ? { body: o.body } : {}, o.auth ? { auth: o.auth } : {}), event: o.event || [], response: o.examples || [] });
const raw = (v) => ({ mode: 'raw', raw: json(v), options: { raw: { language: 'json' } } });
const release = (tag, assets) => ({ tag_name: tag, name: tag, draft: false, prerelease: false, published_at: '2026-01-01T00:00:00Z', assets: assets.map((n) => ({ name: n, size: 0, browser_download_url: 'https://github.com/owner/repo/releases/download/' + tag + '/' + n, digest: 'sha256:<hex>' })) });
const releaseTests = t(ok200, "const r = pm.response.json();", "pm.test('has a tag and assets', () => { pm.expect(r).to.have.property('tag_name'); pm.expect(r.assets).to.be.an('array'); });");

const collection = {
  info: { name: 'Material VM Labs', description: 'Every HTTP API Material VM Labs serves or calls, in one collection. The apps include it as the example collection of the API running machine; make a copy to edit it. Secret values are {{variables}}: set them in an environment and mark them secret.', schema: 'https://schema.getpostman.com/json/collection/v2.1.0/collection.json' },
  variable: [{ key: 'githubApi', value: 'https://api.github.com' }],
  item: [
    { name: 'GitHub releases the app downloads', description: 'Public release metadata the guest setup, the dependency fetcher and the Ollama installer read. No token is needed; a token raises the rate limit.', item: [
      req('Latest Actions runner', 'GET', '{{githubApi}}/repos/actions/runner/releases/latest', { event: t(ok200, "const r = pm.response.json();", "pm.test('has a Windows x64 runner zip', () => pm.expect(r.assets.some((a) => /win-x64.*\\.zip$/.test(a.name))).to.be.true);"), examples: [ex('Example (shape)', 200, release('v2.300.0', ['actions-runner-win-x64-2.300.0.zip', 'actions-runner-linux-x64-2.300.0.tar.gz']))] }),
      req('Latest GitHub CLI', 'GET', '{{githubApi}}/repos/cli/cli/releases/latest', { event: releaseTests, examples: [ex('Example (shape)', 200, release('v2.80.0', ['gh_2.80.0_windows_amd64.msi']))] }),
      req('Latest Git for Windows', 'GET', '{{githubApi}}/repos/git-for-windows/git/releases/latest', { event: releaseTests, examples: [ex('Example (shape)', 200, release('v2.50.0.windows.1', ['Git-2.50.0-64-bit.exe']))] }),
      req('Latest Ollama', 'GET', '{{githubApi}}/repos/ollama/ollama/releases/latest', { description: 'The Ollama installer runs OllamaSetup.exe only when its SHA-256 matches this digest.', event: t(ok200, "const a = pm.response.json().assets.find((x) => x.name === 'OllamaSetup.exe');", "pm.test('OllamaSetup.exe has a sha256 digest', () => { pm.expect(a).to.exist; pm.expect(a.digest).to.match(/^sha256:[0-9a-f]{64}$/); });"), examples: [ex('Example (shape)', 200, release('v0.12.0', ['OllamaSetup.exe']))] }),
      req('Dim sum photo releases', 'GET', '{{githubApi}}/repos/Ding-Ding-Projects/dim-sum-photos/releases?per_page=100', { event: t(ok200, "pm.test('is a list', () => pm.expect(pm.response.json()).to.be.an('array'));"), examples: [ex('Example (shape)', 200, [release('photos-1', ['har-gow.webp'])])] })
    ] },
    { name: 'GitHub runners for a private repository', description: 'What `mvl runner add` and the runner conversion use. Needs a token with administration rights on the repository in {{githubToken}}.', auth: { type: 'bearer', bearer: [{ key: 'token', value: '{{githubToken}}', type: 'string' }] }, item: [
      req('List self-hosted runners', 'GET', '{{githubApi}}/repos/{{owner}}/{{repo}}/actions/runners', { header: [{ key: 'Accept', value: 'application/vnd.github+json' }, { key: 'X-GitHub-Api-Version', value: '2022-11-28' }], event: t(ok200, "pm.test('has runners', () => pm.expect(pm.response.json()).to.have.property('runners'));"), examples: [ex('Example (shape)', 200, { total_count: 1, runners: [{ id: 1, name: 'lab-runner', os: 'Windows', status: 'online', busy: false, labels: [{ name: 'self-hosted' }, { name: 'windows' }, { name: 'material-vm-labs' }] }] })] }),
      req('Create a runner registration token', 'POST', '{{githubApi}}/repos/{{owner}}/{{repo}}/actions/runners/registration-token', { header: [{ key: 'Accept', value: 'application/vnd.github+json' }], description: 'The token is kept in a local variable for this run only and is never written to an environment.', event: t("pm.test('status is 201', () => pm.response.to.have.status(201));", "pm.test('has a token that expires', () => { const r = pm.response.json(); pm.expect(r.token).to.be.a('string'); pm.expect(r.expires_at).to.be.a('string'); });", "pm.variables.set('registrationToken', pm.response.json().token);"), examples: [ex('Example (shape)', 201, { token: '<registration token>', expires_at: '2026-01-01T01:00:00Z' })] }),
      req('List repository workflows', 'GET', '{{githubApi}}/repos/{{owner}}/{{repo}}/actions/workflows', { event: t(ok200), examples: [ex('Example (shape)', 200, { total_count: 1, workflows: [{ id: 1, name: 'build', path: '.github/workflows/build.yml', state: 'active' }] })] })
    ] },
    { name: 'Ollama on this computer', description: 'The fixed loopback API the Ollama tool uses.', item: [
      req('Version', 'GET', '{{ollamaUrl}}/api/version', { event: t(ok200, "pm.test('has a version', () => pm.expect(pm.response.json().version).to.be.a('string'));"), examples: [ex('Example (shape)', 200, { version: '0.12.0' })] }),
      req('Installed models', 'GET', '{{ollamaUrl}}/api/tags', { event: t(ok200, "pm.test('has models', () => pm.expect(pm.response.json().models).to.be.an('array'));"), examples: [ex('Example (shape)', 200, { models: [{ name: 'llama3.2:3b', size: 2019393189, details: { family: 'llama', parameter_size: '3.2B', quantization_level: 'Q4_K_M' } }] })] }),
      req('Loaded models', 'GET', '{{ollamaUrl}}/api/ps', { event: t(ok200), examples: [ex('Example (shape)', 200, { models: [] })] }),
      req('Show a model', 'POST', '{{ollamaUrl}}/api/show', { body: raw({ model: '{{model}}' }), event: t(ok200), examples: [ex('Example (shape)', 200, { details: { family: 'llama', parameter_size: '3.2B' }, capabilities: ['completion'] })] }),
      req('Chat (one answer)', 'POST', '{{ollamaUrl}}/api/chat', { body: raw({ model: '{{model}}', stream: false, messages: [{ role: 'user', content: 'Say hello in one word.' }] }), event: t(ok200, "pm.test('has a message', () => pm.expect(pm.response.json().message.content).to.be.a('string'));"), examples: [ex('Example (shape)', 200, { model: 'llama3.2:3b', message: { role: 'assistant', content: 'Hello' }, done: true })] })
    ] },
    { name: 'Settings sources', description: 'The external sources a schedule rule can follow.', item: [
      req('Home Assistant entity state', 'GET', '{{haUrl}}/api/states/{{haEntity}}', { auth: { type: 'bearer', bearer: [{ key: 'token', value: '{{haToken}}', type: 'string' }] }, event: t(ok200, "pm.test('has a state', () => pm.expect(pm.response.json()).to.have.property('state'));"), examples: [ex('Example (shape)', 200, { entity_id: 'input_boolean.focus', state: 'on', attributes: {}, last_changed: '2026-01-01T00:00:00Z' })] })
    ] },
    { name: 'Minecraft', item: [
      req('Bedrock server download links', 'GET', 'https://net-secondary.web.minecraft-services.net/api/v1.0/download/links', { event: t(ok200), examples: [ex('Example (shape)', 200, { result: { links: [{ downloadType: 'serverBedrockWindows', downloadUrl: 'https://www.minecraft.net/bedrockdedicatedserver/bin-win/bedrock-server-1.21.0.zip' }] } })] }),
      req('Whitelist approval page', 'GET', '{{approvalUrl}}/join/{{joinPage}}', { description: 'Served by the app on 127.0.0.1 while self-approval is on. The page id is 16 letters and digits.', event: t(ok200, "pm.test('is the approval page', () => pm.expect(pm.response.headers.get('Content-Type')).to.include('text/html'));", "pm.test('denies framing and scripts', () => pm.expect(pm.response.headers.get('Content-Security-Policy')).to.be.a('string'));"), examples: [ex('Example (shape)', 200, '<!DOCTYPE html><title>Join</title>', 'text/html; charset=utf-8')] }),
      req('Whitelist approval: unknown page', 'GET', '{{approvalUrl}}/nothing', { event: t("pm.test('is 404', () => pm.response.to.have.status(404));"), examples: [ex('Example (shape)', 404, '<!DOCTYPE html><p>There is nothing here.</p>', 'text/html; charset=utf-8')] })
    ] }
  ]
};
const environment = { name: 'Material VM Labs (example)', values: [
  ['owner', 'your-github-owner'], ['repo', 'your-private-repository'], ['githubToken', '', 'secret'], ['ollamaUrl', 'http://127.0.0.1:11434'], ['model', 'llama3.2:3b'],
  ['haUrl', 'http://homeassistant.local:8123'], ['haEntity', 'input_boolean.focus'], ['haToken', '', 'secret'], ['approvalUrl', 'http://127.0.0.1:0'], ['joinPage', 'AAAAAAAAAAAAAAAA']
].map(([key, value, type]) => ({ key, value, type: type || 'default', enabled: true })), _postman_variable_scope: 'environment' };
fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, 'material-vm-labs.postman_collection.json'), json(collection) + '\n');
fs.writeFileSync(path.join(out, 'material-vm-labs.postman_environment.json'), json(environment) + '\n');
console.log('Wrote the collection and its environment to collections/.');
