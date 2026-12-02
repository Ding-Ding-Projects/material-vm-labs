'use strict';
const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const { listZip } = require('./minecraft-core');
const maxBytes = 64 * 1024 * 1024;
const pluginName = /^[A-Za-z0-9][A-Za-z0-9._ -]{0,100}\.jar$/i;

async function pluginsDirectory(serverDirectory) {
  const root = await fs.realpath(serverDirectory);
  const directory = path.join(root, 'plugins');
  await fs.mkdir(directory, { recursive: true });
  if (await fs.realpath(directory) !== directory) throw new Error('The plugins folder must belong to this server.');
  return directory;
}

async function listPlugins(serverDirectory) {
  const directory = await pluginsDirectory(serverDirectory);
  const entries = await fs.readdir(directory, { withFileTypes: true });
  return entries.filter(entry => entry.isFile() && pluginName.test(entry.name)).map(entry => entry.name).sort();
}

async function installPlugin(serverDirectory, sourceFile) {
  const name = path.basename(sourceFile);
  if (!pluginName.test(name)) throw new Error('Pick a plugin JAR with a simple filename.');
  const file = await fs.open(sourceFile, 'r');
  let data;
  try {
    const stat = await file.stat();
    if (!stat.isFile() || stat.size < 22 || stat.size > maxBytes) throw new Error('Choose a plugin JAR of at most 64 MiB.');
    data = Buffer.alloc(stat.size);
    let read = 0;
    while (read < data.length) {
      const chunk = await file.read(data, read, data.length - read, read);
      if (!chunk.bytesRead) throw new Error('The selected plugin changed while reading.');
      read += chunk.bytesRead;
    }
  } finally { await file.close(); }
  if (!listZip(data).some(entry => ['plugin.yml', 'paper-plugin.yml'].includes(entry.name))) {
    throw new Error('The archive contains no Paper or Bukkit plugin descriptor.');
  }
  const directory = await pluginsDirectory(serverDirectory);
  const destination = path.join(directory, name);
  const staging = path.join(directory, '.import-' + crypto.randomUUID());
  await fs.writeFile(staging, data, { flag: 'wx' });
  try {
    await fs.link(staging, destination);
  } catch (error) {
    if (error.code === 'EEXIST') throw new Error('A plugin already uses that filename. Nothing was replaced.');
    throw error;
  } finally { await fs.unlink(staging); }
  return { name, bytes: data.length, sha256: crypto.createHash('sha256').update(data).digest('hex') };
}
module.exports = { listPlugins, installPlugin };
