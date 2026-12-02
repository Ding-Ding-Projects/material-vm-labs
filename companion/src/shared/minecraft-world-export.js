'use strict';

const path = require('node:path');
const fs = require('node:fs/promises');
const { constants, createReadStream } = require('node:fs');
const { createHash, randomUUID } = require('node:crypto');
const core = require('./minecraft-core');

function safeName(name) {
  return typeof name === 'string' && name.length > 0 && name.length <= 255 &&
    !/[<>:"/\\|?*\x00-\x1f]/.test(name) && !/[. ]$/.test(name) &&
    !/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name);
}

async function digest(file) {
  const hash = createHash('sha256');
  for await (const chunk of createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}

async function inventory(root, rel, files) {
  const names = new Set();
  for (const entry of await fs.readdir(path.join(root, rel), { withFileTypes: true })) {
    const name = path.posix.join(rel, entry.name);
    if (!safeName(entry.name) || names.has(entry.name.toLowerCase())) throw new Error('World contains an ambiguous or unsupported filename.');
    names.add(entry.name.toLowerCase());
    if (entry.isDirectory()) await inventory(root, name, files);
    else if (entry.isFile()) {
      const file = path.join(root, name);
      files.set(name, { size: (await fs.stat(file)).size, hash: await digest(file) });
    } else throw new Error('World contains a link or special file.');
  }
}

async function verifyArea(root, area) {
  const invalid = core.validateArea(area);
  if (invalid) throw new Error(invalid);
  for (const name of core.regionsForArea(area)) {
    const [, rx, rz] = name.split('.').map(Number);
    const file = await fs.open(path.join(root, 'region', name), 'r');
    try {
      const header = Buffer.alloc(4096);
      const { size } = await file.stat();
      if ((await file.read(header, 0, header.length, 0)).bytesRead !== header.length) throw new Error('Incomplete region header: ' + name);
      for (let z = Math.max(area.cz, rz * 32); z < Math.min(area.cz + area.d, (rz + 1) * 32); z++) {
        for (let x = Math.max(area.cx, rx * 32); x < Math.min(area.cx + area.w, (rx + 1) * 32); x++) {
          const slot = ((x & 31) + (z & 31) * 32) * 4;
          const start = header.readUIntBE(slot, 3);
          const count = header[slot + 3];
          if (start < 2 || !count || (start + count) * 4096 > size) throw new Error('Missing or incomplete stored chunk at ' + x + ', ' + z);
        }
      }
    } finally { await file.close(); }
  }
}

async function exportWorld({worldRoot, destination, worldName, format, area}) {
  if (!safeName(worldName) || !['folder', 'zip'].includes(format)) throw new Error('Invalid world name or export format.');
  if (!(await fs.lstat(worldRoot)).isDirectory()) throw new Error('Expected a staged world directory.');
  const root = await fs.realpath(worldRoot);
  const dest = await fs.realpath(destination);
  const relative = path.relative(root, dest);
  if (!relative || (!path.isAbsolute(relative) && relative !== '..' && !relative.startsWith('..' + path.sep))) throw new Error('Choose a destination outside the staged world.');
  const files = new Map();
  await inventory(root, '', files);
  if (!files.get('level.dat')?.size) throw new Error('The staging server produced no level.dat.');
  await verifyArea(root, area);
  const output = path.join(dest, worldName + (format === 'zip' ? '.zip' : ''));
  if (format === 'folder') {
    await fs.mkdir(output);
    for (const [name, info] of files) {
      const target = path.join(output, name);
      await fs.mkdir(path.dirname(target), { recursive: true });
      await fs.copyFile(path.join(root, name), target, constants.COPYFILE_EXCL);
      if (await digest(target) !== info.hash) throw new Error('Incomplete export: ' + name);
    }
  } else {
    if (files.size >= 65535 || [...files.values()].reduce((n, f) => n + f.size, 0) > 128 * 1024 * 1024) throw new Error('This world exceeds the in-memory ZIP limit. Choose Folder output.');
    const entries = [];
    for (const name of files.keys()) entries.push({name: worldName + '/' + name, data: await fs.readFile(path.join(root, name))});
    const temp = path.join(dest, '.world-' + randomUUID() + '.partial');
    await fs.writeFile(temp, core.createZip(entries), {flag: 'wx'});
    try {
      const archive = await fs.readFile(temp);
      const directory = core.listZip(archive);
      if (directory.length !== files.size) throw new Error('Incomplete ZIP directory.');
      for (const entry of directory) {
        const name = entry.name.slice(worldName.length + 1);
        if (!entry.name.startsWith(worldName + '/') || core.digestHex(core.readZipEntry(archive, entry), 'sha256') !== files.get(name)?.hash) throw new Error('ZIP verification failed.');
      }
      await fs.link(temp, output);
    } finally { await fs.unlink(temp); }
  }
  return {path: output, files: files.size, storedChunks: area.w * area.d, missingRegions: []};
}

module.exports = { exportWorld, verifyArea };
