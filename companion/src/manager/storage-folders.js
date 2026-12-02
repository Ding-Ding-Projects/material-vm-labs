'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { pipeline } = require('node:stream/promises');
const { Writable } = require('node:stream');
const io = fs.promises;

function inside(parent, child) {
  const relative = path.relative(parent, child);
  return !relative || (relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative));
}

async function resolved(folder) {
  if (!path.isAbsolute(folder)) throw new Error('Select an absolute folder.');
  try { return await io.realpath(folder); }
  catch (err) {
    if (err.code !== 'ENOENT') throw err;
    return path.join(await resolved(path.dirname(folder)), path.basename(folder));
  }
}

async function checkTarget(target, source, other, protectedRoots) {
  const [to, from, sibling] = await Promise.all([target, source, other].map(resolved));
  if (to === path.parse(to).root || protectedRoots.filter(Boolean).some(p => inside(p, to)))
    throw new Error('The destination is a system or installation folder.');
  if (inside(sibling, to) || inside(to, sibling)) throw new Error('The profile and save folders cannot overlap.');
  if (path.relative(to, from) && (inside(to, from) || inside(from, to)))
    throw new Error('Source and destination folders cannot contain one another.');
  return { to, from };
}

async function checksum(file) {
  const hash = crypto.createHash('sha256');
  await pipeline(fs.createReadStream(file), new Writable({ write(chunk, enc, next) { hash.update(chunk); next(); } }));
  return hash.digest('hex');
}

const transient = new Set(['SingletonLock', 'SingletonSocket', 'SingletonCookie', 'GPUCache', 'Code Cache', 'Cache', 'Crashpad']);
async function inventory(folder, profile, relative = '') {
  const rows = [];
  for (const entry of await io.readdir(path.join(folder, relative), { withFileTypes: true })) {
    if (!relative && profile && transient.has(entry.name)) continue;
    const name = path.join(relative, entry.name);
    if (entry.isDirectory()) rows.push([name, null], ...await inventory(folder, profile, name));
    else if (entry.isFile()) rows.push([name, (await io.stat(path.join(folder, name))).size]);
    else throw new Error('Links and special files require manual relocation: ' + name);
  }
  return rows;
}

// Activate the new location only after this operation returns. Never overwrite or remove source data.
async function prepareFolder({ target, source, other, protectedRoots = [], copy, profile }) {
  const { to, from } = await checkTarget(target, source, other, protectedRoots);
  await io.mkdir(to, { recursive: true, mode: 0o700 });
  const probe = await io.mkdtemp(path.join(to, '.write-check-'));
  await io.rmdir(probe);
  if (!copy || !path.relative(to, from)) return to;
  let rows;
  try { await io.access(from); } catch (err) { if (err.code === 'ENOENT' && !profile) return to; throw err; }
  rows = await inventory(from, profile);
  if ((await io.readdir(to)).length) throw new Error('Copy needs an empty destination. Use the existing contents or select another folder.');
  const space = await io.statfs(to, { bigint: true });
  if (rows.reduce((n, [, size]) => n + BigInt(size || 0), 0n) > space.bavail * space.bsize)
    throw new Error('The destination has insufficient free space.');
  for (const [name, size] of rows) {
    const dest = path.join(to, name);
    if (size === null) { await io.mkdir(dest, { mode: 0o700 }); continue; }
    const src = path.join(from, name);
    await io.copyFile(src, dest, fs.constants.COPYFILE_EXCL);
    if (await checksum(src) !== await checksum(dest)) throw new Error('Copy verification failed for ' + name);
  }
  return to;
}

module.exports = { prepareFolder, checkTarget };
