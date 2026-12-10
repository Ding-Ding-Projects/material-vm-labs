// A streaming ZIP writer with stored (uncompressed) entries and ZIP64 records, so any number and size of files can be packed
// without holding them in memory. Packed files on the runner are already the payload; compressing them first would only cost
// time. Expand-Archive and System.IO.Compression on the runner read this format.
import { createReadStream } from 'node:fs';
import zlib from 'node:zlib';

const TABLE = (() => { const table = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; table[n] = c >>> 0; } return table; })();
export function crc32(buffer, previous = 0) {
  if (typeof zlib.crc32 === 'function') return zlib.crc32(buffer, previous);
  let crc = (previous ^ 0xFFFFFFFF) >>> 0;
  for (const byte of buffer) crc = TABLE[(crc ^ byte) & 0xFF] ^ (crc >>> 8);
  return (crc ^ 0xFFFFFFFF) >>> 0;
}

/** Entry names inside the zip: forward slashes, relative, no drive, no "..", no empty segment. */
export function zipEntryName(relative) {
  const name = String(relative).replace(/\\/g, '/');
  if (!name || name.startsWith('/') || /^[A-Za-z]:/.test(name) || name.split('/').some(part => part === '' || part === '.' || part === '..')) throw new Error('A file has an unsafe path for packing.');
  return name;
}

const u16 = n => { const b = Buffer.alloc(2); b.writeUInt16LE(n); return b; };
const u32 = n => { const b = Buffer.alloc(4); b.writeUInt32LE(n >>> 0); return b; };
const u64 = n => { const b = Buffer.alloc(8); b.writeBigUInt64LE(BigInt(n)); return b; };
const DOS_TIME = 0, DOS_DATE = (1 << 5) | 1; // 1980-01-01: no local time stamps leave this PC.

/**
 * Writes `entries` ({name, file?, directory?}) as a ZIP into `write(buffer)` (which may return a promise).
 * Returns per-file {name, bytes, crc32}.
 */
export async function writeZip(entries, write, { signal } = {}) {
  let offset = 0;
  const central = [], results = [];
  const emit = async buffer => { await write(buffer); offset += buffer.length; };
  for (const entry of entries) {
    signal?.throwIfAborted();
    const name = Buffer.from(zipEntryName(entry.name) + (entry.directory ? '/' : ''), 'utf8');
    const start = offset;
    const local = Buffer.concat([u32(0x04034b50), u16(45), u16(0x0808), u16(0), u16(DOS_TIME), u16(DOS_DATE), u32(0), u32(0xFFFFFFFF), u32(0xFFFFFFFF), u16(name.length), u16(20), name,
      u16(0x0001), u16(16), u64(0), u64(0)]);
    await emit(local);
    let crc = 0, size = 0;
    if (!entry.directory) {
      for await (const chunk of createReadStream(entry.file, { highWaterMark: 4 * 1024 * 1024 })) {
        signal?.throwIfAborted();
        crc = crc32(chunk, crc); size += chunk.length; entry.onChunk?.(chunk); await emit(chunk);
      }
    }
    await emit(Buffer.concat([u32(0x08074b50), u32(crc), u64(size), u64(size)]));
    central.push(Buffer.concat([u32(0x02014b50), u16(45), u16(45), u16(0x0808), u16(0), u16(DOS_TIME), u16(DOS_DATE), u32(crc), u32(0xFFFFFFFF), u32(0xFFFFFFFF), u16(name.length), u16(28), u16(0), u16(0), u16(0),
      u32(entry.directory ? 0x10 : 0), u32(0xFFFFFFFF), name, u16(0x0001), u16(24), u64(size), u64(size), u64(start)]));
    if (!entry.directory) results.push({ name: entry.name, bytes: size, crc32: crc });
  }
  const centralStart = offset;
  for (const record of central) await emit(record);
  const centralSize = offset - centralStart, zip64End = offset;
  await emit(Buffer.concat([u32(0x06064b50), u64(44), u16(45), u16(45), u32(0), u32(0), u64(central.length), u64(central.length), u64(centralSize), u64(centralStart)]));
  await emit(Buffer.concat([u32(0x07064b50), u32(0), u64(zip64End), u32(1)]));
  await emit(Buffer.concat([u32(0x06054b50), u16(0), u16(0), u16(0xFFFF), u16(0xFFFF), u32(0xFFFFFFFF), u32(0xFFFFFFFF), u16(0)]));
  return results;
}
