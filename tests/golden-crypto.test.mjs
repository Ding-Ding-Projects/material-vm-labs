// The golden image is built on a public runner and published as ciphertext, so these checks prove that
// only the owner's key opens it and that any change to the published parts is refused.
import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, writeFileSync, readFileSync, existsSync, renameSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { keygen, encrypt, decrypt } from '../src/MaterialVmLabs/Golden/golden-crypto.mjs';

const keys = keygen();
const other = keygen();

function fresh() {
  const dir = mkdtempSync(path.join(tmpdir(), 'mvl-golden-'));
  const image = path.join(dir, 'image.vmdk');
  const body = randomBytes(300 * 1024 + 17);   // several chunks plus a short last one
  writeFileSync(image, body);
  return { dir, image, body, out: path.join(dir, 'enc'), result: path.join(dir, 'restored.vmdk') };
}

test('round trip across several chunks restores the exact bytes', async () => {
  const t = fresh();
  try {
    const m = await encrypt(t.image, t.out, keys.publicKey, 64 * 1024);
    assert.equal(m.chunks.length, 5);
    assert.ok(!readFileSync(path.join(t.out, 'golden.part.0000')).includes(t.body.subarray(0, 64)), 'parts must not contain plaintext');
    await decrypt(path.join(t.out, 'golden.manifest.json'), t.result, keys.privateKey);
    assert.ok(readFileSync(t.result).equals(t.body));
  } finally { rmSync(t.dir, { recursive: true, force: true }); }
});

test('a changed byte is refused even when part hashes are skipped, and no output is left', async () => {
  const t = fresh();
  try {
    await encrypt(t.image, t.out, keys.publicKey, 64 * 1024);
    const part = path.join(t.out, 'golden.part.0002');
    const b = readFileSync(part); b[100] ^= 1; writeFileSync(part, b);
    const manifest = path.join(t.out, 'golden.manifest.json');
    await assert.rejects(decrypt(manifest, t.result, keys.privateKey), /does not match its published SHA-256/);
    await assert.rejects(decrypt(manifest, t.result, keys.privateKey, { skipPartHashes: true }), /failed authentication/);
    assert.ok(!existsSync(t.result) && !existsSync(t.result + '.partial'));
  } finally { rmSync(t.dir, { recursive: true, force: true }); }
});

test('swapped parts are refused', async () => {
  const t = fresh();
  try {
    await encrypt(t.image, t.out, keys.publicKey, 64 * 1024);
    const a = path.join(t.out, 'golden.part.0000'), b = path.join(t.out, 'golden.part.0001');
    renameSync(a, a + '.x'); renameSync(b, a); renameSync(a + '.x', b);
    // Swap the manifest entries too, so only the bound index can catch it.
    const mp = path.join(t.out, 'golden.manifest.json');
    const m = JSON.parse(readFileSync(mp, 'utf8'));
    for (const k of ['iv', 'tag', 'sha256']) [m.chunks[0][k], m.chunks[1][k]] = [m.chunks[1][k], m.chunks[0][k]];
    writeFileSync(mp, JSON.stringify(m));
    await assert.rejects(decrypt(mp, t.result, keys.privateKey), /failed authentication/);
  } finally { rmSync(t.dir, { recursive: true, force: true }); }
});

test('a dropped last part is refused', async () => {
  const t = fresh();
  try {
    await encrypt(t.image, t.out, keys.publicKey, 64 * 1024);
    const mp = path.join(t.out, 'golden.manifest.json');
    const m = JSON.parse(readFileSync(mp, 'utf8'));
    m.totalBytes -= m.chunks.pop().plainBytes;
    writeFileSync(mp, JSON.stringify(m));
    await assert.rejects(decrypt(mp, t.result, keys.privateKey), /failed authentication/);
  } finally { rmSync(t.dir, { recursive: true, force: true }); }
});

test('another key cannot open it', async () => {
  const t = fresh();
  try {
    await encrypt(t.image, t.out, keys.publicKey, 64 * 1024);
    await assert.rejects(decrypt(path.join(t.out, 'golden.manifest.json'), t.result, other.privateKey), /different key/);
  } finally { rmSync(t.dir, { recursive: true, force: true }); }
});

test('a gzip-compressed image is written uncompressed, hashed, and its parts removed when asked', async () => {
  const { gzipSync } = await import('node:zlib');
  const { createHash } = await import('node:crypto');
  const t = fresh();
  try {
    const gz = t.image + '.gz';
    writeFileSync(gz, gzipSync(t.body));
    await encrypt(gz, t.out, keys.publicKey, 64 * 1024);
    const r = await decrypt(path.join(t.out, 'golden.manifest.json'), t.result, keys.privateKey, { gunzip: true, removeParts: true });
    assert.ok(readFileSync(t.result).equals(t.body));
    assert.equal(r.outBytes, t.body.length);
    assert.equal(r.sha256, createHash('sha256').update(t.body).digest('hex'));
    assert.ok(!existsSync(path.join(t.out, 'golden.part.0000')), 'authenticated parts are removed');
  } finally { rmSync(t.dir, { recursive: true, force: true }); }
});

test('an image that is not gzip is refused when gunzip is asked for, and no output is left', async () => {
  const t = fresh();
  try {
    await encrypt(t.image, t.out, keys.publicKey, 64 * 1024);
    await assert.rejects(decrypt(path.join(t.out, 'golden.manifest.json'), t.result, keys.privateKey, { gunzip: true }), /not valid gzip/);
    assert.ok(!existsSync(t.result) && !existsSync(t.result + '.partial'));
  } finally { rmSync(t.dir, { recursive: true, force: true }); }
});
