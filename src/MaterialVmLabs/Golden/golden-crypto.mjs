#!/usr/bin/env node
// Encrypts a golden image on a public build runner so that only the PC that owns the key can open it,
// and decrypts it again on that PC. Node's built-in crypto only; no packages.
//
// Format (manifest version 1):
//   - A fresh 256-bit data key per build, wrapped with RSA-OAEP (SHA-256) to the owner's public key.
//   - The image is split into chunks (1 GiB by default), each sealed with AES-256-GCM under that key with
//     a random 96-bit IV. Each chunk's additional authenticated data binds the build id, its index, the
//     chunk count and the total size, so a chunk cannot be swapped, reordered, dropped or added unnoticed.
//   - golden.manifest.json holds the wrapped key, sizes, IVs, tags and the SHA-256 of each ciphertext
//     part. Nothing in it reveals the image; sizes and timing are visible on a public runner anyway.
//
// Commands:
//   keygen                                  prints {"publicKey","privateKey"} PEM JSON on stdout
//   encrypt <image> <outdir> <public.pem> [chunkBytes]
//   decrypt <manifest> <output> [--skip-part-hashes]   private key PEM on stdin
//
// Decryption always checks every GCM tag before the output is kept; --skip-part-hashes only skips the
// SHA-256 of the downloaded parts (the tags still prove the content).
import { createReadStream, createWriteStream, readFileSync, writeFileSync, mkdirSync, renameSync, rmSync, statSync, openSync, readSync, closeSync } from 'node:fs';
import { createCipheriv, createDecipheriv, createHash, generateKeyPairSync, privateDecrypt, publicEncrypt, randomBytes, constants } from 'node:crypto';
import path from 'node:path';
import { createGunzip } from 'node:zlib';
import { PassThrough } from 'node:stream';
import { fileURLToPath } from 'node:url';

const DEFAULT_CHUNK = 1024 * 1024 * 1024;
const BUFFER = 8 * 1024 * 1024;

function aad(buildId, index, count, totalBytes) {
  return Buffer.from(JSON.stringify({ v: 1, buildId, index, count, totalBytes }), 'utf8');
}

export function keygen() {
  const { publicKey, privateKey } = generateKeyPairSync('rsa', {
    modulusLength: 3072,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });
  return { publicKey, privateKey };
}

export function keyId(publicKeyPem) {
  return createHash('sha256').update(publicKeyPem.trim()).digest('hex').slice(0, 16);
}

async function sha256File(file) {
  const h = createHash('sha256');
  for await (const b of createReadStream(file, { highWaterMark: BUFFER })) h.update(b);
  return h.digest('hex');
}

export async function encrypt(image, outdir, publicKeyPem, chunkBytes = DEFAULT_CHUNK) {
  mkdirSync(outdir, { recursive: true });
  const totalBytes = statSync(image).size;
  const count = Math.max(1, Math.ceil(totalBytes / chunkBytes));
  const buildId = randomBytes(16).toString('hex');
  const dataKey = randomBytes(32);
  const wrappedKey = publicEncrypt({ key: publicKeyPem, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' }, dataKey);
  const chunks = [];
  const fd = openSync(image, 'r');
  try {
    for (let index = 0; index < count; index++) {
      const start = index * chunkBytes;
      const size = Math.min(chunkBytes, totalBytes - start);
      const iv = randomBytes(12);
      const cipher = createCipheriv('aes-256-gcm', dataKey, iv);
      cipher.setAAD(aad(buildId, index, count, totalBytes));
      const name = `golden.part.${String(index).padStart(4, '0')}`;
      const out = createWriteStream(path.join(outdir, name));
      const hash = createHash('sha256');
      const buf = Buffer.alloc(BUFFER);
      for (let done = 0; done < size;) {
        const n = readSync(fd, buf, 0, Math.min(BUFFER, size - done), start + done);
        const enc = cipher.update(buf.subarray(0, n));
        hash.update(enc);
        if (!out.write(enc)) await new Promise((r) => out.once('drain', r));
        done += n;
      }
      const tail = cipher.final();
      hash.update(tail);
      out.end(tail);
      await new Promise((r, j) => { out.on('finish', r); out.on('error', j); });
      chunks.push({ index, file: name, plainBytes: size, iv: iv.toString('base64'), tag: cipher.getAuthTag().toString('base64'), sha256: hash.digest('hex') });
    }
  } finally { closeSync(fd); dataKey.fill(0); }
  const manifest = {
    version: 1, algorithm: 'RSA-OAEP-256+AES-256-GCM', buildId, keyId: keyId(publicKeyPem),
    wrappedKey: wrappedKey.toString('base64'), totalBytes, chunkBytes, chunks,
  };
  writeFileSync(path.join(outdir, 'golden.manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
  return manifest;
}

// gunzip: the image was gzip-compressed before it was encrypted; write the uncompressed bytes.
// removeParts: delete each part once it has been authenticated, so a large image never needs room
// for the parts and the result together. The SHA-256 of what was written is returned.
export async function decrypt(manifestPath, output, privateKeyPem, { skipPartHashes = false, gunzip = false, removeParts = false } = {}) {
  const m = JSON.parse(readFileSync(manifestPath, 'utf8'));
  if (m.version !== 1 || m.algorithm !== 'RSA-OAEP-256+AES-256-GCM') throw new Error('Unknown golden image format.');
  const count = m.chunks.length;
  if (!Number.isSafeInteger(m.totalBytes) || count < 1 || m.chunks.some((c, i) => c.index !== i)) throw new Error('The golden image manifest is malformed.');
  if (m.chunks.reduce((s, c) => s + c.plainBytes, 0) !== m.totalBytes) throw new Error('The golden image manifest sizes do not add up.');
  let dataKey;
  try { dataKey = privateDecrypt({ key: privateKeyPem, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: 'sha256' }, Buffer.from(m.wrappedKey, 'base64')); }
  catch { throw new Error('This PC\'s key cannot open this golden image; it was built for a different key.'); }
  const dir = path.dirname(manifestPath);
  const partial = output + '.partial';
  const out = createWriteStream(partial);
  const head = gunzip ? createGunzip() : new PassThrough();
  const outHash = createHash('sha256');
  let outBytes = 0, pipeError = null;
  head.on('data', (b) => { outHash.update(b); outBytes += b.length; if (!out.write(b)) { head.pause(); out.once('drain', () => head.resume()); } });
  head.on('error', (e) => { pipeError = new Error('The decrypted image is not valid gzip data: ' + e.message); });
  const headDone = new Promise((r) => { head.on('end', r); head.on('error', r); });
  try {
    for (const c of m.chunks) {
      const file = path.join(dir, path.basename(c.file));
      if (!skipPartHashes && (await sha256File(file)) !== c.sha256) throw new Error(`${c.file} does not match its published SHA-256.`);
      const d = createDecipheriv('aes-256-gcm', dataKey, Buffer.from(c.iv, 'base64'));
      d.setAAD(aad(m.buildId, c.index, count, m.totalBytes));
      d.setAuthTag(Buffer.from(c.tag, 'base64'));
      let written = 0;
      for await (const b of createReadStream(file, { highWaterMark: BUFFER })) {
        const p = d.update(b);
        written += p.length;
        if (pipeError) throw pipeError;
        // A stream that has failed never drains, so wait for whichever comes first.
        if (!head.write(p)) await new Promise((r) => { head.once('drain', r); head.once('error', r); head.once('close', r); });
        if (pipeError) throw pipeError;
      }
      try { d.final(); } catch { throw new Error(`${c.file} failed authentication: it was changed, damaged or swapped.`); }
      if (written !== c.plainBytes) throw new Error(`${c.file} decrypted to the wrong size.`);
      if (removeParts) rmSync(file, { force: true });
    }
    head.end();
    await headDone;
    if (pipeError) throw pipeError;
    out.end();
    await new Promise((r, j) => { out.on('finish', r); out.on('error', j); });
    renameSync(partial, output);
    return { totalBytes: m.totalBytes, chunks: count, buildId: m.buildId, outBytes, sha256: outHash.digest('hex') };
  } catch (e) {
    out.destroy();
    rmSync(partial, { force: true });
    throw e;
  } finally { dataKey.fill(0); }
}

// A test image is AES-256-CTR output under a key derived from a seed, so a build can publish a large,
// incompressible stand-in and the owner can regenerate the exact expected bytes to compare against.
function testStream(seedHex) {
  const key = createHash('sha256').update('mvl-golden-test:' + seedHex).digest();
  return createCipheriv('aes-256-ctr', key, Buffer.alloc(16));
}

export async function makeTestImage(file, bytes, seedHex = randomBytes(16).toString('hex')) {
  const c = testStream(seedHex);
  const out = createWriteStream(file);
  const zero = Buffer.alloc(BUFFER);
  for (let done = 0; done < bytes;) {
    const n = Math.min(BUFFER, bytes - done);
    if (!out.write(c.update(zero.subarray(0, n)))) await new Promise((r) => out.once('drain', r));
    done += n;
  }
  out.end();
  await new Promise((r, j) => { out.on('finish', r); out.on('error', j); });
  return seedHex;
}

export async function checkTestImage(file, bytes, seedHex) {
  // True when the file holds exactly the bytes makeTestImage writes for this seed and size.
  if (statSync(file).size !== bytes) return false;
  const c = testStream(seedHex);
  for await (const b of createReadStream(file, { highWaterMark: BUFFER })) {
    if (!c.update(Buffer.alloc(b.length)).equals(b)) return false;
  }
  return true;
}

async function readStdin() {
  const parts = [];
  for await (const b of process.stdin) parts.push(b);
  return Buffer.concat(parts).toString('utf8');
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const [cmd, ...a] = process.argv.slice(2);
  try {
    if (cmd === 'keygen') process.stdout.write(JSON.stringify(keygen()));
    else if (cmd === 'encrypt') {
      const m = await encrypt(a[0], a[1], readFileSync(a[2], 'utf8'), a[3] ? Number(a[3]) : DEFAULT_CHUNK);
      console.log(`encrypted ${m.totalBytes} bytes into ${m.chunks.length} parts for key ${m.keyId}`);
    } else if (cmd === 'decrypt') {
      const r = await decrypt(a[0], a[1], await readStdin(), { skipPartHashes: a.includes('--skip-part-hashes'), gunzip: a.includes('--gunzip'), removeParts: a.includes('--remove-parts') });
      console.log(`decrypted ${r.totalBytes} bytes from ${r.chunks} parts`);
      console.log(`wrote ${r.outBytes} bytes sha256 ${r.sha256}`);
    } else if (cmd === 'testimage') {
      process.stdout.write(await makeTestImage(a[0], Number(a[1]), a[2]));
    } else if (cmd === 'checktest') {
      const ok = await checkTestImage(a[0], Number(a[1]), a[2]);
      console.log(ok ? 'the decrypted test image matches its seed byte for byte' : 'the decrypted test image does NOT match its seed');
      if (!ok) process.exit(1);
    } else { console.error('usage: golden-crypto.mjs keygen | encrypt <image> <outdir> <public.pem> [chunkBytes] | decrypt <manifest> <output> [--skip-part-hashes] [--gunzip] [--remove-parts]'); process.exit(2); }
  } catch (e) { console.error(e.message); process.exit(1); }
}
