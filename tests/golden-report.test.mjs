import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { collectBuilds, renderReport, renderPage, redact, parseMarks, findProblems, applyVocabulary, minutes, human } from '../src/MaterialVmLabs/Golden/golden-report.mjs';
import { decrypt, encrypt, keygen } from '../src/MaterialVmLabs/Golden/golden-crypto.mjs';
import { maxWordBytes, parseGoldenWords } from '../src/MaterialVmLabs/Golden/golden-local-words.mjs';

const ok = { kind: 'configmgr', conclusion: 'success', runId: 1, runUrl: 'https://example.invalid/1', keyId: 'abc', commit: 'deadbeef', startedUtc: '2026-12-01T13:51:22Z', finishedUtc: '2026-12-01T15:33:46Z',
  steps: [{ name: 'Pack the image', start: '2026-12-01T15:21:08Z', end: '2026-12-01T15:26:44Z' }], image: { bytes: 19653001216, sha256: 'a'.repeat(64), parts: 15, encryptedBytes: 16099525892 } };
const log = 'GOLDEN 14:17:12 stage 0 starting\nGOLDEN 14:36:48 Windows features: success=True\nGOLDEN 14:39:34 stage 1 starting';

test('a secret never reaches the report', () => {
  assert.equal(redact('password is S3cret! here', ['S3cret!']), 'password is [removed] here');
});
test('a healthy build has no problems and shows its real figures', () => {
  assert.equal(findProblems(ok, { 'runner.log': '##[group]Run if [ -z X ]; then echo "::error::missing"; fi' }).length, 0);
  assert.equal(findProblems(ok, { 'serial.log': log }).length, 0);
  const html = renderReport(ok, { 'serial.log': log }, []);
  assert.match(html, /1 h 42 min/); assert.match(html, /19\.7 GB/); assert.match(html, /This build had no problems/);
});
test('a failed build leads with its reason and lists the failing line', () => {
  const bad = { ...ok, conclusion: 'failure', image: null, reason: 'It stopped.' };
  const logs = { 'serial.log': log + '\nGOLDEN 09:02:28 GOLDEN-FAILED A system shutdown is in progress.' };
  const p = findProblems(bad, logs);
  assert.ok(p.some((x) => /shutdown is in progress/.test(x.text)));
  const html = renderReport(bad, logs, []);
  assert.match(html, /Why it stopped/); assert.match(html, /It stopped\./); assert.match(html, /No image was published/);
});
test('marks keep their order across midnight', () => {
  const m = parseMarks('GOLDEN 23:59:00 a\nGOLDEN 00:01:00 b');
  assert.equal(m[1].t - m[0].t, 120);
});
test('log content cannot break out of the page', () => {
  const html = renderReport(ok, { 'x.log': '</script><img src=x onerror=alert(1)>' }, []);
  assert.ok(!html.includes('</script><img'));
});
test('personal wording changes the private desktop view, while logs and the public page keep original text', () => {
  const vocab = parseGoldenWords(JSON.stringify({ entries: [{ from: 'problems', to: 'gremlins' }, { from: 'Build report', to: 'Parcel story' }] }));
  const html = renderReport(ok, { 'x.log': 'problems in the log' }, vocab);
  assert.match(html, /Parcel story/); assert.match(html, /gremlins/); assert.match(html, /problems in the log/);
  assert.ok(!renderPage({ builds: [ok] }).includes('gremlins'));
  assert.equal(applyVocabulary('swap a b', [['a', 'b'], ['b', 'a']]), 'swap b a');
  const real = parseGoldenWords(JSON.stringify({ schemaVersion: 1, entries: { 'build report': 'parcel story' } }));
  assert.match(renderReport(ok, {}, real), /parcel story/);
});
test('the public page shows what can be downloaded and says so when nothing can', () => {
  const html = renderPage({ builds: [{ ...ok, files: [{ name: 'golden.part.0000', size: 1073741824, url: 'https://example.invalid/p' }], releaseUrl: 'https://example.invalid/r' }, { kind: 'exchange', conclusion: 'failure', runUrl: 'https://example.invalid/2' }] });
  assert.match(html, /golden\.part\.0000/); assert.match(html, /There is nothing to download from this build/); assert.match(html, /Last build failed/);
  assert.ok(!/logs?\//.test(html)); assert.equal(html.split('See the build run').length - 1, 2); assert.equal(html.split('Open the download').length - 1, 1);
});
test('wording validation rejects oversized, duplicate, and malformed input', () => {
  for (const json of ['bad json', '{"entries":{}}', '{"entries":{"abc":{"value":"bad"}}}', '{"entries":{"a":"\\u0000"}}',
    '{"entries":{"abc":"one","ABC":"two"}}', '{"schemaVersion":9,"entries":{"abc":"one"}}', ' '.repeat(maxWordBytes + 1)]) {
    assert.throws(() => parseGoldenWords(json));
  }
  assert.deepEqual(parseGoldenWords('{"entries":{"serial log":"local log"}}'), [['serial log', 'local log']]);
});

test('the private viewer recreates a historical report in memory and blocks network requests', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'mvl-private-viewer-'));
  try {
    const site = path.join(dir, 'site');
    mkdirSync(path.join(site, 'logs'), { recursive: true });
    writeFileSync(path.join(site, 'index.html'), 'historical downloaded page fixture');
    writeFileSync(path.join(site, 'report.json'), JSON.stringify(ok));
    writeFileSync(path.join(site, 'logs', 'machine.log'), 'Build report output fixture');
    const viewer = fileURLToPath(new URL('../src/MaterialVmLabs/Golden/local-report/main.cjs', import.meta.url));
    const stub = path.join(dir, 'electron-stub.cjs');
    writeFileSync(stub, [
      "const assert = require('node:assert/strict'), Module = require('node:module');",
      "const load = Module._load; let handle, before; const hooks = {",
      "  app: {commandLine:{appendSwitch(){}}, whenReady:()=>Promise.resolve(), exit:()=>process.exit(1), on(){}, quit(){}},",
      "  protocol: {registerSchemesAsPrivileged(){}}, Menu:{setApplicationMenu(){}},",
      "  session: {fromPartition:()=>({setPermissionRequestHandler(){}, setPermissionCheckHandler(){}, webRequest:{onBeforeRequest: f => { before=f; }}, protocol:{handle:(_scheme,f)=>{handle=f;}}})},",
      "  shell: {openExternal(){throw new Error('No external navigation expected')}},",
      "  BrowserWindow: class {webContents={setWindowOpenHandler(){}, on(){}}; async loadURL(url){",
      "    assert.equal(url, 'mvl-report://view/');",
      "    before({url:'https://example.invalid/'}, result=>assert.equal(result.cancel,true));",
      "    const answer=handle({url}); const html=await answer.text();",
      "    assert.match(answer.headers.get('Content-Security-Policy'), /default-src 'none'/);",
      "    assert.match(html,/Parcel story/); assert.match(html,/Build report output fixture/);",
      "    assert.doesNotMatch(html,/historical downloaded page fixture/);",
      "    assert.equal((await handle({url:'mvl-report://view/wording.dpapi'})).status,404);",
      "    process.stdout.write('local fixture verified');",
      "  }} }; Module._load=function(name,...args){return name==='electron'?hooks:load.call(this,name,...args);};",
    ].join('\n'));
    const input = JSON.stringify({ folder: dir, words: '{"schemaVersion":1,"entries":{"Build report":"Parcel story"}}' });
    const output = execFileSync(process.execPath, ['--require', stub, viewer], { input, encoding: 'utf8', timeout: 5000 });
    assert.equal(output, 'local fixture verified');
    assert.equal(readFileSync(path.join(site, 'index.html'), 'utf8'), 'historical downloaded page fixture');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
test('times and sizes read naturally', () => { assert.equal(minutes(45), '45 s'); assert.equal(minutes(600), '10 min'); assert.equal(human(16099525892), '16.1 GB'); });

test('public metadata and the download page exclude guest diagnostics on success and failure', async () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'mvl-golden-report-'));
  try {
    const reportCli = fileURLToPath(new URL('../src/MaterialVmLabs/Golden/golden-report.mjs', import.meta.url));
    const logs = path.join(dir, 'logs');
    const out = path.join(dir, 'out');
    const jobs = path.join(dir, 'jobs.json');
    const meta = path.join(dir, 'meta.json');
    const site = path.join(dir, 'site');
    const guestText = 'synthetic guest diagnostic';
    const simulatedSecret = 'synthetic-private-value';
    const serial = `GOLDEN 09:00:00 stage 0 starting\nGOLDEN 09:02:28 GOLDEN-FAILED ${guestText} ${simulatedSecret}\n`;
    const screen = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jR2sAAAAASUVORK5CYII=', 'base64');
    mkdirSync(logs);
    mkdirSync(out);
    writeFileSync(path.join(logs, 'machine.log'), serial);
    writeFileSync(path.join(logs, 'last-screen.png'), screen);
    writeFileSync(path.join(out, 'golden.manifest.json'), '{}');
    writeFileSync(path.join(out, 'golden.image.json'), JSON.stringify({ bytes: 42, sha256: ok.image.sha256 }));
    writeFileSync(path.join(out, 'golden.part.0000'), 'test');
    const redactPath = path.join(dir, 'redaction');
    const encodedSecret = Buffer.from(simulatedSecret + 'Password', 'utf16le').toString('base64');
    writeFileSync(redactPath, simulatedSecret + '\n' + encodedSecret);
    writeFileSync(path.join(logs, 'runner.log'), encodedSecret);
    const unusedVocabulary = Buffer.from('{"entries":{"Build report":"public-safe wording fixture"}}').toString('base64');
    const env = { ...process.env, KIND: 'configmgr', GITHUB_RUN_ID: '1', GITHUB_SERVER_URL: 'https://example.invalid', GITHUB_REPOSITORY: 'owner/builder', GITHUB_SHA: ok.commit, GOLDEN_VOCABULARY_1: unusedVocabulary };
    for (const conclusion of ['success', 'failure']) {
      writeFileSync(jobs, JSON.stringify({ jobs: [{ name: 'build', started_at: ok.startedUtc, steps: [{ name: 'Install and prepare Windows Server', started_at: ok.startedUtc, completed_at: ok.finishedUtc, conclusion }] }] }));
      const output = execFileSync(process.execPath, [reportCli, 'meta', meta, '--jobs', jobs, '--image', out, '--logs', logs], { env: { ...env, JOB_STATUS: conclusion }, encoding: 'utf8' });
      const publicData = readFileSync(meta, 'utf8');
      const build = JSON.parse(publicData);
      assert.equal(build.conclusion, conclusion);
      assert.equal(build.reason, conclusion === 'success' ? '' : 'The step "Install and prepare Windows Server" failed.');
      assert.deepEqual(build.image, conclusion === 'success' ? { bytes: 42, sha256: ok.image.sha256, parts: 1, encryptedBytes: 4 } : null);
      assert.doesNotMatch(output + publicData + renderPage({ builds: [build] }), /synthetic|machine\.log|last-screen\.png/);
    }

    const output = execFileSync(process.execPath, [reportCli, 'site', site, '--meta', meta, '--logs', logs, '--redact', redactPath], { env, encoding: 'utf8' });
    assert.doesNotMatch(output, /synthetic|last-screen\.png/);
    const details = JSON.parse(readFileSync(path.join(site, 'report.json'), 'utf8'));
    const reportLog = readFileSync(path.join(site, 'logs', 'machine.log'), 'utf8');
    const reportHtml = readFileSync(path.join(site, 'index.html'), 'utf8');
    const reportScreen = readFileSync(path.join(site, 'last-screen.png'));
    assert.equal(details.reason, `${guestText} [removed]`);
    assert.equal(reportLog, serial.replace(simulatedSecret, '[removed]'));
    assert.equal(readFileSync(path.join(site, 'logs', 'runner.log'), 'utf8'), '[removed]');
    assert.doesNotMatch(reportHtml, /public-safe wording fixture|synthetic-private-value/);
    assert.match(reportHtml, /last-screen\.png/);
    assert.deepEqual(reportScreen, screen);

    const keys = keygen();
    const bundle = path.join(dir, 'fixture-bundle');
    const encrypted = path.join(dir, 'encrypted');
    const restored = path.join(dir, 'restored');
    const contents = Buffer.from(JSON.stringify({ details, reportLog, reportScreen }));
    writeFileSync(bundle, contents);
    await encrypt(bundle, encrypted, keys.publicKey, 64 * 1024);
    assert.doesNotMatch(readFileSync(path.join(encrypted, 'golden.part.0000'), 'latin1'), /synthetic guest diagnostic/);
    await decrypt(path.join(encrypted, 'golden.manifest.json'), restored, keys.privateKey);
    assert.deepEqual(readFileSync(restored), contents);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('the workflow routes guest diagnostics only through encrypted report publication', () => {
  const workflow = readFileSync(new URL('../src/MaterialVmLabs/Golden/template/golden-image.yml', import.meta.url), 'utf8');
  const install = workflow.split('- name: Install and prepare Windows Server')[1].split('- name: Collect the last screen')[0];
  const screen = workflow.split('- name: Collect the last screen')[1].split('- name: Pack the image')[0];
  const details = workflow.split('- name: Report details')[1].split('- name: Report as a web page')[0];
  const publish = workflow.split('- name: Encrypt and publish the report')[1].split('- name: Release for manual download')[0];
  assert.match(install, /-serial file:serial\.log .* > qemu\.log 2>&1/);
  assert.match(install, /min, image file/);
  assert.match(install, /grep -q 'GOLDEN-READY' serial\.log/);
  assert.doesNotMatch(install, /\b(?:cat|head|tail)\b|grep (?!-q\b)/);
  assert.match(screen, /if: always\(\)/);
  assert.match(screen, /convert screen\.ppm screen\.png >\/dev\/null 2>&1/);
  assert.match(details, /serial\.log".*> "\$WORK\/logs\/machine\.log"/);
  assert.match(details, /screen\.png" "\$WORK\/logs\/last-screen\.png"/);
  assert.doesNotMatch(details, /golden-report\.mjs meta[^\r\n]*--logs|cat "\$WORK\/meta\.json"/);
  assert.doesNotMatch(workflow, /actions\/upload-artifact@/);
  assert.match(workflow, /golden-report\.mjs" site bundle\/site --meta meta\.json --logs logs[\s\S]*tar -cf report\.tar -C bundle \./);
  assert.match(publish, /encrypt report\.tar out-report[\s\S]*cd out-report\s+[\s\S]*oras push[^\n]* -- "\$\{files\[@\]\}"/);
  assert.match(publish, /for file in \.\/\*; do files\+=\("\$\{file#\.\/\}:application\/octet-stream"\); done/);
  assert.doesNotMatch(publish, /\$\(ls\b/);
});

test('verify-only receives read permissions and no publishing credentials or output steps', () => {
  const readTemplate = (name) => readFileSync(new URL(`../src/MaterialVmLabs/Golden/template/${name}`, import.meta.url), 'utf8');
  const dispatch = readTemplate('golden-dispatch.yml');
  const worker = readTemplate('golden-image.yml');
  const script = readTemplate('verify-image.sh');
  const verify = dispatch.split('  verify:')[1].split('  publish:')[0];
  const publish = dispatch.split('  publish:')[1].split('  page:')[0];
  const page = dispatch.split('  page:')[1];
  assert.match(verify, /if: inputs\.verify_only[\s\S]*contents: read[\s\S]*verify_only: true/);
  assert.doesNotMatch(verify, /\bwrite\b|\bsecrets\b/);
  assert.doesNotMatch(publish, /pages: write|id-token: write|secrets: inherit/);
  assert.doesNotMatch(dispatch + worker, /MVL_GOLDEN_ADMIN_PASSWORD|GOLDEN_VOCABULARY/);
  assert.doesNotMatch(worker, /permissions:|^  page:/m);
  const declared = [...worker.matchAll(/^      (MVL_GOLDEN_[A-Z_0-9]+):\s+required: false\r?$/gm)].map((m) => m[1]);
  const consumed = [...new Set([...worker.matchAll(/\$\{\{ secrets\.(MVL_GOLDEN_[A-Z_0-9]+) \}\}/g)].map((m) => m[1]))];
  const supplied = [...publish.matchAll(/^      (MVL_GOLDEN_[A-Z_0-9]+): \$\{\{ secrets\.\1 \}\}\r?$/gm)].map((m) => m[1]);
  assert.deepEqual(supplied.sort(), consumed.sort());
  assert.deepEqual(declared.sort(), consumed);
  assert.deepEqual(consumed, ['MVL_GOLDEN_PUBLIC_KEY']);
  const interpolations = worker.match(/[^\r\n]*\$\{\{ inputs\.kind \}\}[^\r\n]*/g);
  assert.equal(interpolations.length, 1);
  assert.match(interpolations[0], /^ {6}KIND: /);
  assert.match(worker, /case "\$KIND" in test\|configmgr\|exchange\)/);
  for (const name of ['Owner key', 'Install oras', 'Collect the last screen', 'Pack the image', 'Encrypt to the owner key', 'Publish the ciphertext', 'Report details', 'Report as a web page', 'Encrypt and publish the report', 'Release for manual download']) {
    assert.match(worker.split(`- name: ${name}`)[1].split('\n      - ')[0], /if:[^\r\n]*!inputs\.verify_only/, name);
  }
  const credentials = worker.split('- name: Generate a temporary guest setup credential')[1].split('- name: Build media')[0];
  assert.match(credentials, /if: inputs\.kind != 'test'[\s\S]*openssl rand -hex 24[\s\S]*> "\$WORK\/setup-password"/);
  assert.doesNotMatch(credentials, /inputs\.verify_only|secrets\.|add-mask/);
  assert.match(worker, /--redact report-redact/);
  assert.match(page, /needs: publish\s+if: always\(\) && !inputs\.verify_only[\s\S]*pages: write\s+id-token: write/);
  assert.match(worker, /Verify the generated disk\s+if: inputs\.verify_only/);
  assert.match(worker, /Remove verification files\s+if: always\(\) && inputs\.verify_only/);
  assert.match(script, /checktest image\.bin[\s\S]*qemu-img check -f vmdk[\s\S]*encrypt "\$disk"[\s\S]*decrypt verify-parts[\s\S]*restored_sha[\s\S]*GITHUB_STEP_SUMMARY/);
});

test('the public downloads track publish runs and ignore verify-only runs', () => {
  const nonce = 'f'.repeat(32);
  const runs = [
    { display_title: `Golden image exchange verify [${nonce}]`, status: 'completed', conclusion: 'failure', created_at: '2026-12-02T14:00:00Z', html_url: 'verify' },
    { display_title: `Golden image configmgr [${nonce}]`, status: 'completed', conclusion: 'failure', created_at: '2026-12-02T13:00:00Z', html_url: 'publish' },
  ];
  assert.deepEqual(collectBuilds([], runs, () => {}), { builds: [{ kind: 'configmgr', conclusion: 'failure', runUrl: 'publish' }] });
});
