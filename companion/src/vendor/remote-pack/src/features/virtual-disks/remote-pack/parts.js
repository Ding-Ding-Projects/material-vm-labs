// Splitting an encrypted file into upload parts of at most PART_BYTES, with a manifest of each part's size and SHA-256,
// and rejoining them in order. Every part is checked before anything is written, so a missing, short, reordered or
// changed part stops the job before the rejoined file exists.
import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream } from 'node:fs';
import fs from 'node:fs/promises';
import path from 'node:path';

export const PART_BYTES = 1.5 * 1024 ** 3;
export const MANIFEST_NAME = 'manifest.json';
const PART_NAME = /^part-\d{4}\.bin$/;

export const partName = index => `part-${String(index + 1).padStart(4, '0')}.bin`;

export async function splitFile(source, directory, { partBytes = PART_BYTES, signal, onProgress = () => {} } = {}) {
  if (!(partBytes > 0) || partBytes > PART_BYTES) throw new Error(`A part can be at most ${PART_BYTES} bytes.`);
  await fs.mkdir(directory, { recursive: true });
  const { size } = await fs.stat(source);
  const parts = [];
  let offset = 0, index = 0;
  do {
    signal?.throwIfAborted();
    const bytes = Math.min(partBytes, size - offset);
    const name = partName(index), hash = createHash('sha256');
    await new Promise((resolve, reject) => {
      const input = createReadStream(source, { start: offset, end: offset + bytes - 1, highWaterMark: 4 * 1024 * 1024 });
      const output = createWriteStream(path.join(directory, name), { flags: 'wx' });
      input.on('data', chunk => { hash.update(chunk); onProgress(offset + chunk.length, size); });
      input.on('error', reject); output.on('error', reject); output.on('finish', resolve);
      if (bytes === 0) { input.destroy(); output.end(); } else input.pipe(output);
    });
    parts.push({ name, bytes, sha256: hash.digest('hex') });
    offset += bytes; index += 1;
  } while (offset < size);
  const manifest = { schemaVersion: 1, format: 'HUISRC1', totalBytes: size, partBytes, parts };
  assertManifest(manifest);
  await fs.writeFile(path.join(directory, MANIFEST_NAME), JSON.stringify(manifest, null, 1), { flag: 'wx' });
  return manifest;
}

/** Shapes a manifest must have, whoever wrote it. Called on the way out and on the way back. */
export function assertManifest(manifest) {
  if (manifest?.schemaVersion !== 1 || manifest.format !== 'HUISRC1' || !Array.isArray(manifest.parts) || !manifest.parts.length) throw new Error('The part manifest is not valid.');
  if (manifest.parts.length > 9999) throw new Error('The part manifest lists too many parts.');
  let total = 0;
  manifest.parts.forEach((part, index) => {
    if (part.name !== partName(index) || !PART_NAME.test(part.name)) throw new Error(`Part ${index + 1} is out of order or misnamed.`);
    if (!Number.isSafeInteger(part.bytes) || part.bytes < 0 || part.bytes > PART_BYTES) throw new Error(`${part.name} is larger than ${PART_BYTES} bytes or has no valid size.`);
    if (!/^[a-f0-9]{64}$/.test(part.sha256 ?? '')) throw new Error(`${part.name} has no valid SHA-256.`);
    if (index < manifest.parts.length - 1 && part.bytes !== manifest.partBytes) throw new Error(`${part.name} is short, so a part is missing or cut.`);
    total += part.bytes;
  });
  if (total !== manifest.totalBytes) throw new Error('The parts do not add up to the recorded size.');
  return manifest;
}

async function digest(file) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file, { highWaterMark: 4 * 1024 * 1024 })) hash.update(chunk);
  return hash.digest('hex');
}

/** Checks every part against the manifest, then rejoins them in order into `target` (never overwriting). */
export async function rejoinParts(directory, target, { signal, onProgress = () => {} } = {}) {
  const manifest = assertManifest(JSON.parse(await fs.readFile(path.join(directory, MANIFEST_NAME), 'utf8')));
  for (const part of manifest.parts) {
    signal?.throwIfAborted();
    const file = path.join(directory, part.name);
    const stat = await fs.stat(file).catch(() => null);
    if (!stat) throw new Error(`${part.name} is missing.`);
    if (stat.size !== part.bytes) throw new Error(`${part.name} has ${stat.size} bytes instead of ${part.bytes}.`);
    if (await digest(file) !== part.sha256) throw new Error(`${part.name} does not match its SHA-256, so it was changed.`);
  }
  const output = await fs.open(target, 'wx');
  let written = 0;
  try {
    for (const part of manifest.parts) {
      for await (const chunk of createReadStream(path.join(directory, part.name), { highWaterMark: 4 * 1024 * 1024 })) {
        signal?.throwIfAborted();
        await output.write(chunk); written += chunk.length; onProgress(written, manifest.totalBytes);
      }
    }
  } catch (error) { await output.close(); await fs.rm(target, { force: true }); throw error; }
  await output.close();
  return manifest;
}
