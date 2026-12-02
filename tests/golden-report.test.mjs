import test from 'node:test';
import assert from 'node:assert/strict';
import { gzipSync } from 'node:zlib';
import { joinVocabulary, renderReport, renderPage, redact, parseMarks, findProblems, loadVocabulary, applyVocabulary, minutes, human } from '../src/MaterialVmLabs/Golden/golden-report.mjs';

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
test('personal wording changes the report, not its logs, and never the public page', () => {
  const packed = gzipSync(Buffer.from(JSON.stringify({ entries: [{ from: 'problems', to: 'gremlins' }, { from: 'Build report', to: 'Parcel story' }] }))).toString('base64');
  const vocab = loadVocabulary(packed);
  const html = renderReport(ok, { 'x.log': 'problems in the log' }, vocab);
  assert.match(html, /Parcel story/); assert.match(html, /gremlins/); assert.match(html, /problems in the log/);
  assert.ok(!renderPage({ builds: [ok] }).includes('gremlins'));
  assert.equal(applyVocabulary('swap a b', [['a', 'b'], ['b', 'a']]), 'swap b a');
  const real = loadVocabulary(gzipSync(Buffer.from(JSON.stringify({ schemaVersion: 1, entries: { 'build report': 'parcel story' } }))).toString('base64'));
  assert.match(renderReport(ok, {}, real), /parcel story/);
  assert.deepEqual(loadVocabulary('not base64 gzip'), []);
});
test('the public page shows what can be downloaded and says so when nothing can', () => {
  const html = renderPage({ builds: [{ ...ok, files: [{ name: 'golden.part.0000', size: 1073741824, url: 'https://example.invalid/p' }], releaseUrl: 'https://example.invalid/r' }, { kind: 'exchange', conclusion: 'failure', runUrl: 'https://example.invalid/2' }] });
  assert.match(html, /golden\.part\.0000/); assert.match(html, /There is nothing to download from this build/); assert.match(html, /Last build failed/);
  assert.ok(!/logs?\//.test(html)); assert.equal(html.split('See the build run').length - 1, 2); assert.equal(html.split('Open the download').length - 1, 1);
});
test('a vocabulary split over several secrets is joined back in order', () => {
  const packed = gzipSync(Buffer.from(JSON.stringify({ entries: { 'build report': 'parcel story' } }))).toString('base64');
  const env = { GOLDEN_VOCABULARY_1: packed.slice(0, 10), GOLDEN_VOCABULARY_2: packed.slice(10, 20), GOLDEN_VOCABULARY_3: packed.slice(20), GOLDEN_VOCABULARY_5: 'ignored after a gap' };
  assert.equal(joinVocabulary(env), packed);
  assert.match(renderReport(ok, {}, loadVocabulary(joinVocabulary(env))), /parcel story/);
});
test('times and sizes read naturally', () => { assert.equal(minutes(45), '45 s'); assert.equal(minutes(600), '10 min'); assert.equal(human(16099525892), '16.1 GB'); });
