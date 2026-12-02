'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { createHash, randomUUID } = require('node:crypto');

const maximumBytes = 32 * 1024 ** 3;

async function readImage(input) {
  const { arch, userData, version } = input;
  if (!['amd64', 'arm64'].includes(arch)) throw Error('Select amd64 or arm64.');
  if (!path.isAbsolute(userData) || !/^[a-zA-Z0-9][a-zA-Z0-9._-]{0,79}$/.test(version)) {
    throw Error('Invalid image directory or version.');
  }
  const directory = path.join(userData, 'minecraft-appliances', version, arch);
  const manifest = JSON.parse(await fs.readFile(path.join(directory, 'image.json'), 'utf8'));
  if (manifest.arch !== arch || manifest.version !== version || manifest.format !== 'raw'
      || !Number.isSafeInteger(manifest.bytes) || manifest.bytes < 1024 || manifest.bytes > maximumBytes
      || manifest.bytes % 512 || !/^[a-f0-9]{64}$/.test(manifest.sha256)) {
    throw Error('The image receipt does not match this version, architecture or raw disk format.');
  }
  const filename = path.join(directory, 'server.img');
  if (!(await fs.lstat(filename)).isFile()) throw Error('Expected a regular image file.');
  const file = await fs.open(filename, 'r');
  try {
    const stat = await file.stat();
    if (!stat.isFile() || stat.size !== manifest.bytes) throw Error('Image length differs from its receipt.');
    const sector = Buffer.alloc(512);
    const { bytesRead } = await file.read(sector, 0, 512, 0);
    const partition = [446, 462, 478, 494].some(offset => {
      const start = sector.readUInt32LE(offset + 8);
      const sectors = sector.readUInt32LE(offset + 12);
      return sector[offset + 4] && start && sectors && (start + sectors) * 512 <= stat.size;
    });
    if (bytesRead !== 512 || sector.readUInt16LE(510) !== 0xaa55 || !partition) {
      throw Error('No valid partition table was found on the raw image.');
    }
    return { file, manifest, arch };
  } catch (error) {
    await file.close();
    throw error;
  }
}

async function verify(file, receipt, destination) {
  const hash = createHash('sha256');
  const buffer = Buffer.alloc(1024 * 1024);
  let offset = 0;
  while (offset < receipt.bytes) {
    const { bytesRead } = await file.read(buffer, 0, Math.min(buffer.length, receipt.bytes - offset), offset);
    if (!bytesRead) throw Error('Image ended before its recorded length.');
    const data = buffer.subarray(0, bytesRead);
    hash.update(data);
    if (destination) await destination.writeFile(data);
    offset += bytesRead;
  }
  if ((await file.stat()).size !== offset || hash.digest('hex') !== receipt.sha256) {
    throw Error('Image verification failed. Check its recorded length and SHA-256.');
  }
}

async function inspectAppliance(input) {
  let image;
  try {
    image = await readImage(input);
    await verify(image.file, image.manifest);
    return { ok: true, state: 'image-verified', health: 'unverified' };
  } catch (error) {
    return { ok: false, state: 'unavailable', error: error.message };
  } finally {
    await image?.file.close();
  }
}

async function exportAppliance(input) {
  let image, staging, temporary;
  try {
    const output = input.outputPath;
    if (typeof output !== 'string' || !path.isAbsolute(output) || path.extname(output).toLowerCase() !== '.img'
        || /^(?:\\\\[?.]\\|\\\\)/.test(output) || /:/.test(output.slice(path.parse(output).root.length))) {
      throw Error('Choose a local absolute .img file path.');
    }
    image = await readImage(input);
    const tempName = path.join(path.dirname(output), '.mvl-' + randomUUID() + '.tmp');
    staging = await fs.open(tempName, 'wx+', 0o600);
    temporary = tempName;
    await verify(image.file, image.manifest, staging);
    await staging.sync();
    await verify(staging, image.manifest);
    await staging.close();
    staging = null;
    await fs.link(temporary, output);
    return { ok: true, state: 'exported', health: 'unverified', outputs: [{
      kind: 'disk-image', arch: image.arch, format: 'raw', name: path.basename(output),
      bytes: image.manifest.bytes, sha256: image.manifest.sha256
    }] };
  } catch (error) {
    return { ok: false, state: 'unavailable', error: error.message };
  } finally {
    await staging?.close();
    if (temporary) await fs.unlink(temporary);
    await image?.file.close();
  }
}

async function hostAppliance(input) {
  const inventory = await inspectAppliance(input);
  if (!inventory.ok) return inventory;
  return { ok: false, state: 'unavailable', health: 'unverified', error: 'No managed appliance host is configured.' };
}

module.exports = { inspectAppliance, exportAppliance, hostAppliance };
