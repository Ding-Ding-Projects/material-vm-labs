// HUISRC1: the encrypted container Remote Quick pack uses in both directions.
//
// Layout (all integers big-endian):
//   header  "HUISRC1\n" (8) | salt (16) | PBKDF2 iterations u32 | chunk size u32 | nonce prefix (4)   = 36 bytes
//   chunks  plaintext length u32 | ciphertext (same length) | GCM tag (16)
//
// Key: PBKDF2-HMAC-SHA256(password, salt, iterations) -> 32 bytes, AES-256-GCM.
// Chunk i uses nonce = prefix || u64(i) and authenticates header || u64(i) || final flag (1 byte). The last chunk, and only
// the last, has the final flag, so truncation, reordering, a dropped chunk or a changed header all fail authentication.
// The same layout is read and written by the runner's PowerShell (System.Security.Cryptography.AesGcm), so both sides agree.
import { createCipheriv, createDecipheriv, pbkdf2Sync, randomBytes } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import { pipeline } from 'node:stream/promises';
import { Transform } from 'node:stream';

export const MAGIC = Buffer.from('HUISRC1\n', 'ascii');
export const HEADER_BYTES = 36;
export const CHUNK_BYTES = 1024 * 1024;
export const TAG_BYTES = 16;
export const ITERATIONS = 600_000;

export function deriveKey(password, salt, iterations = ITERATIONS) {
  if (typeof password !== 'string' || password.length < 32) throw new Error('The job password is missing or too short.');
  return pbkdf2Sync(Buffer.from(password, 'utf8'), salt, iterations, 32, 'sha256');
}

export function buildHeader({ salt = randomBytes(16), iterations = ITERATIONS, chunkBytes = CHUNK_BYTES, prefix = randomBytes(4) } = {}) {
  const header = Buffer.alloc(HEADER_BYTES);
  MAGIC.copy(header, 0); salt.copy(header, 8);
  header.writeUInt32BE(iterations, 24); header.writeUInt32BE(chunkBytes, 28); prefix.copy(header, 32);
  return header;
}

export function parseHeader(header) {
  if (header.length < HEADER_BYTES || !header.subarray(0, 8).equals(MAGIC)) throw new Error('This is not a HUISRC1 file.');
  const iterations = header.readUInt32BE(24), chunkBytes = header.readUInt32BE(28);
  if (iterations < 100_000 || iterations > 10_000_000) throw new Error('The HUISRC1 header has an unsupported key setting.');
  if (chunkBytes < 4096 || chunkBytes > 64 * 1024 * 1024) throw new Error('The HUISRC1 header has an unsupported chunk size.');
  return { salt: header.subarray(8, 24), iterations, chunkBytes, prefix: header.subarray(32, 36) };
}

const nonceFor = (prefix, index) => { const nonce = Buffer.alloc(12); prefix.copy(nonce, 0); nonce.writeBigUInt64BE(BigInt(index), 4); return nonce; };
const aadFor = (header, index, final) => { const tail = Buffer.alloc(9); tail.writeBigUInt64BE(BigInt(index), 0); tail[8] = final ? 1 : 0; return Buffer.concat([header, tail]); };

/** A stream that encrypts everything written to it into HUISRC1. */
export function encryptStream(password, options = {}) {
  const header = buildHeader(options);
  const { salt, iterations, chunkBytes, prefix } = parseHeader(header);
  const key = deriveKey(password, salt, iterations);
  let pending = Buffer.alloc(0), index = 0, started = false;
  const seal = (plain, final) => {
    const cipher = createCipheriv('aes-256-gcm', key, nonceFor(prefix, index));
    cipher.setAAD(aadFor(header, index, final));
    const body = Buffer.concat([cipher.update(plain), cipher.final()]);
    const length = Buffer.alloc(4); length.writeUInt32BE(plain.length);
    index += 1;
    return Buffer.concat([length, body, cipher.getAuthTag()]);
  };
  return new Transform({
    transform(chunk, _encoding, done) {
      const out = [];
      if (!started) { out.push(header); started = true; }
      pending = Buffer.concat([pending, chunk]);
      // Keep at least one byte back so the final chunk is always sealed with the final flag.
      while (pending.length > chunkBytes) { out.push(seal(pending.subarray(0, chunkBytes), false)); pending = pending.subarray(chunkBytes); }
      done(null, Buffer.concat(out));
    },
    flush(done) {
      const out = started ? [] : [header];
      out.push(seal(pending, true));
      done(null, Buffer.concat(out));
    }
  });
}

/** A stream that decrypts HUISRC1 and fails on any change, truncation or reordering. */
export function decryptStream(password) {
  let buffered = Buffer.alloc(0), header = null, parsed = null, key = null, index = 0, finished = false;
  return new Transform({
    transform(chunk, _encoding, done) {
      try {
        buffered = Buffer.concat([buffered, chunk]);
        const out = [];
        if (!header) {
          if (buffered.length < HEADER_BYTES) return done();
          header = Buffer.from(buffered.subarray(0, HEADER_BYTES)); parsed = parseHeader(header);
          key = deriveKey(password, parsed.salt, parsed.iterations);
          buffered = buffered.subarray(HEADER_BYTES);
        }
        while (buffered.length >= 4) {
          if (finished) throw new Error('There is data after the final chunk, so the file was changed.');
          const length = buffered.readUInt32BE(0);
          if (length > parsed.chunkBytes) throw new Error('A chunk is larger than the header allows, so the file was changed.');
          const total = 4 + length + TAG_BYTES;
          if (buffered.length < total) break;
          const body = buffered.subarray(4, 4 + length), tag = buffered.subarray(4 + length, total);
          // A chunk shorter than the chunk size can only be the last one.
          const final = length < parsed.chunkBytes || buffered.length === total;
          out.push(open(body, tag, final));
          buffered = buffered.subarray(total);
        }
        done(null, Buffer.concat(out));
      } catch (error) { done(error); }
    },
    flush(done) {
      if (!header) return done(new Error('The file ends before its header.'));
      if (buffered.length) return done(new Error('The file ends in the middle of a chunk, so it is incomplete.'));
      if (!finished) return done(new Error('The final chunk is missing, so the file is incomplete.'));
      done();
    }
  });
  function open(body, tag, guessFinal) {
    // Try the expected flag first; a full-size last chunk is followed by nothing, which the caller cannot always see yet.
    for (const final of guessFinal ? [true, false] : [false, true]) {
      try {
        const decipher = createDecipheriv('aes-256-gcm', key, nonceFor(parsed.prefix, index));
        decipher.setAAD(aadFor(header, index, final)); decipher.setAuthTag(tag);
        const plain = Buffer.concat([decipher.update(body), decipher.final()]);
        index += 1; if (final) finished = true;
        return plain;
      } catch { /* try the other flag */ }
    }
    throw new Error('A chunk failed authentication: the password is wrong or the file was changed.');
  }
}

export async function encryptFile(source, target, password, options) {
  await pipeline(createReadStream(source), encryptStream(password, options), createWriteStream(target, { flags: 'wx' }));
}
export async function decryptFile(source, target, password) {
  await pipeline(createReadStream(source), decryptStream(password), createWriteStream(target, { flags: 'wx' }));
}
