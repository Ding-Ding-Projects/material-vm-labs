// Material File Encryptor's own tests for the vendored remote Quick pack engine, run against the copy here.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import fs from 'node:fs/promises';
import { createWriteStream } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { encryptFile, decryptFile, encryptStream, decryptStream, HEADER_BYTES } from '../companion/src/vendor/remote-pack/src/features/virtual-disks/remote-pack/huisrc.js';
import { splitFile, rejoinParts, assertManifest, PART_BYTES, MANIFEST_NAME } from '../companion/src/vendor/remote-pack/src/features/virtual-disks/remote-pack/parts.js';
import { createPasswordSource, newJobId, JOB_ID } from '../companion/src/vendor/remote-pack/src/features/virtual-disks/remote-pack/password.js';
import { remotePackNeeds, checkRunnerLimits } from '../companion/src/vendor/remote-pack/src/features/virtual-disks/remote-pack/limits.js';
import { writeZip, zipEntryName } from '../companion/src/vendor/remote-pack/src/features/virtual-disks/remote-pack/zip.js';

const PASSWORD = 'x'.repeat(43);
const tmp = () => fs.mkdtemp(path.join(os.tmpdir(), 'mfe-rqp-'));
const sha = buffer => createHash('sha256').update(buffer).digest('hex');
// Small chunks so a few kilobytes exercise many chunks; real jobs use 1 MiB.
const small = { chunkBytes: 4096, iterations: 100_000 };

async function roundTrip(plain) {
  const dir = await tmp();
  await fs.writeFile(path.join(dir, 'in'), plain);
  await encryptFile(path.join(dir, 'in'), path.join(dir, 'enc'), PASSWORD, small);
  await decryptFile(path.join(dir, 'enc'), path.join(dir, 'out'), PASSWORD);
  return { dir, out: await fs.readFile(path.join(dir, 'out')), enc: await fs.readFile(path.join(dir, 'enc')) };
}

test('HUISRC1 round-trips empty, exact-multiple and uneven sizes', async () => {
  for (const size of [0, 1, 4095, 4096, 8192, 10_000]) {
    const plain = randomBytes(size);
    const { out } = await roundTrip(plain);
    assert.equal(sha(out), sha(plain), `size ${size}`);
  }
});

test('HUISRC1 refuses a wrong password, a changed byte, a dropped or reordered chunk and truncation', async () => {
  const plain = randomBytes(10_000);
  const { dir, enc } = await roundTrip(plain);
  const tryOpen = async (bytes, password = PASSWORD) => { const file = path.join(dir, 'try-' + randomBytes(4).toString('hex')); await fs.writeFile(file, bytes); await decryptFile(file, file + '.out', password); };
  await assert.rejects(tryOpen(enc, 'y'.repeat(43)), /password is wrong or the file was changed/);
  const flipped = Buffer.from(enc); flipped[HEADER_BYTES + 100] ^= 1;
  await assert.rejects(tryOpen(flipped), /failed authentication/);
  const chunk = 4 + 4096 + 16;
  const dropped = Buffer.concat([enc.subarray(0, HEADER_BYTES + chunk), enc.subarray(HEADER_BYTES + 2 * chunk)]);
  await assert.rejects(tryOpen(dropped), /failed authentication/);
  const swapped = Buffer.concat([enc.subarray(0, HEADER_BYTES), enc.subarray(HEADER_BYTES + chunk, HEADER_BYTES + 2 * chunk), enc.subarray(HEADER_BYTES, HEADER_BYTES + chunk), enc.subarray(HEADER_BYTES + 2 * chunk)]);
  await assert.rejects(tryOpen(swapped), /failed authentication/);
  await assert.rejects(tryOpen(enc.subarray(0, HEADER_BYTES + 2 * chunk)), /final chunk is missing/);
  await assert.rejects(tryOpen(enc.subarray(0, enc.length - 3)), /incomplete|authentication/);
  const header = Buffer.from(enc); header[30] ^= 1;
  await assert.rejects(tryOpen(header), /unsupported|authentication/);
});

test('parts are at most PART_BYTES, checked by size and SHA-256, and rejoined in order', async () => {
  const dir = await tmp();
  const plain = randomBytes(10_001);
  await fs.writeFile(path.join(dir, 'big'), plain);
  const manifest = await splitFile(path.join(dir, 'big'), path.join(dir, 'parts'), { partBytes: 4000 });
  assert.deepEqual(manifest.parts.map(part => part.bytes), [4000, 4000, 2001]);
  await rejoinParts(path.join(dir, 'parts'), path.join(dir, 'joined'));
  assert.equal(sha(await fs.readFile(path.join(dir, 'joined'))), sha(plain));
  await assert.rejects(rejoinParts(path.join(dir, 'parts'), path.join(dir, 'joined')), /EEXIST/, 'never overwrites');
  const second = path.join(dir, 'parts', 'part-0002.bin');
  const original = await fs.readFile(second);
  await fs.writeFile(second, Buffer.concat([original.subarray(0, 10), Buffer.from([original[10] ^ 1]), original.subarray(11)]));
  await assert.rejects(rejoinParts(path.join(dir, 'parts'), path.join(dir, 'j2')), /does not match its SHA-256/);
  await fs.writeFile(second, original.subarray(0, 3999));
  await assert.rejects(rejoinParts(path.join(dir, 'parts'), path.join(dir, 'j3')), /3999 bytes instead of 4000/);
  await fs.rm(second);
  await assert.rejects(rejoinParts(path.join(dir, 'parts'), path.join(dir, 'j4')), /part-0002.bin is missing/);
  await assert.rejects(fs.access(path.join(dir, 'j2')), 'nothing is left behind after a refused rejoin');
  await assert.rejects(splitFile(path.join(dir, 'big'), path.join(dir, 'p2'), { partBytes: PART_BYTES + 1 }), /at most/);
});

test('a manifest with a part over 1.5 GB, a short middle part or a reordered name is refused', () => {
  const good = { schemaVersion: 1, format: 'HUISRC1', totalBytes: 10, partBytes: 5, parts: [{ name: 'part-0001.bin', bytes: 5, sha256: 'a'.repeat(64) }, { name: 'part-0002.bin', bytes: 5, sha256: 'b'.repeat(64) }] };
  assertManifest(good);
  assert.throws(() => assertManifest({ ...good, partBytes: PART_BYTES + 1, totalBytes: PART_BYTES + 1, parts: [{ ...good.parts[0], bytes: PART_BYTES + 1 }] }), /larger than/);
  assert.throws(() => assertManifest({ ...good, totalBytes: 9, parts: [{ ...good.parts[0], bytes: 4 }, good.parts[1]] }), /short/);
  assert.throws(() => assertManifest({ ...good, parts: [good.parts[1], good.parts[0]] }), /out of order/);
});

test('each job gets its own password from the protected seed', async () => {
  const dir = await tmp();
  const store = { isEncryptionAvailable: () => true, encryptString: text => Buffer.from('E:' + text), decryptString: buffer => buffer.toString().slice(2) };
  const source = createPasswordSource({ directory: dir, safeStorage: store });
  const a = newJobId(), b = newJobId();
  assert.match(a, JOB_ID);
  assert.notEqual(await source.passwordFor(a), await source.passwordFor(b));
  assert.equal(await source.passwordFor(a), await createPasswordSource({ directory: dir, safeStorage: store }).passwordFor(a), 'the seed persists');
  assert.ok((await source.passwordFor(a)).length >= 43);
  await assert.rejects(source.passwordFor('../x'), /Unknown job/);
  await assert.rejects(createPasswordSource({ directory: dir, safeStorage: { isEncryptionAvailable: () => false } }).passwordFor(a), /protected storage is unavailable/);
});

test('runner limits are checked before starting, with the exact reason', () => {
  const small = checkRunnerLimits(remotePackNeeds({ inputBytes: 2 * 1024 ** 3, vhdxBytes: Math.round(2.2 * 1024 ** 3) }), { localFreeBytes: 100 * 1024 ** 3 });
  assert.equal(small.ok, true);
  const big = checkRunnerLimits(remotePackNeeds({ inputBytes: 6 * 1024 ** 3, vhdxBytes: 7 * 1024 ** 3 }), { localFreeBytes: 100 * 1024 ** 3 });
  assert.equal(big.ok, false);
  assert.equal(big.checks.find(check => !check.ok).id, 'work-drive');
  const tight = checkRunnerLimits(remotePackNeeds({ inputBytes: 1024 ** 3, vhdxBytes: Math.round(1.2 * 1024 ** 3) }), { localFreeBytes: 1024 ** 3 });
  assert.equal(tight.checks.find(check => !check.ok).id, 'this-pc');
});

test('the zip is readable by an independent reader and refuses unsafe names', async () => {
  const dir = await tmp();
  await fs.mkdir(path.join(dir, 'src', 'sub'), { recursive: true });
  const a = randomBytes(5000), b = Buffer.from('hello');
  await fs.writeFile(path.join(dir, 'src', 'a.bin'), a); await fs.writeFile(path.join(dir, 'src', 'sub', 'b 名.txt'), b);
  const out = createWriteStream(path.join(dir, 'pack.zip'));
  const files = await writeZip([{ name: 'a.bin', file: path.join(dir, 'src', 'a.bin') }, { name: 'sub', directory: true }, { name: 'sub/b 名.txt', file: path.join(dir, 'src', 'sub', 'b 名.txt') }], buffer => new Promise(resolve => out.write(buffer, resolve)));
  await new Promise(resolve => out.end(resolve));
  assert.deepEqual(files.map(file => file.bytes), [5000, 5]);
  const listing = execFileSync('python3', ['-c', 'import zipfile,sys,hashlib\nz=zipfile.ZipFile(sys.argv[1])\nassert z.testzip() is None\nfor i in z.infolist(): print(i.filename, i.file_size, hashlib.sha256(z.read(i)).hexdigest())', path.join(dir, 'pack.zip')], { encoding: 'utf8' });
  assert.match(listing, new RegExp(`a.bin 5000 ${sha(a)}`));
  assert.match(listing, new RegExp(`sub/b 名.txt 5 ${sha(b)}`));
  for (const bad of ['../x', '/abs', 'C:/x', 'a//b', '']) assert.throws(() => zipEntryName(bad), /unsafe/);
});
