'use strict';
const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const core = require('./minecraft-core');

const links = 'https://net-secondary.web.minecraft-services.net/api/v1.0/download/links';
const page = 'https://www.minecraft.net/en-us/download/server/bedrock';
const archiveLimit = 512 * 1024 * 1024;
const fileLimit = 512 * 1024 * 1024;
const expandedLimit = 2 * 1024 * 1024 * 1024;

function parseCatalogue(raw, platform = process.platform, arch = process.arch) {
  if (arch !== 'x64' || !['win32', 'linux'].includes(platform)) return [];
  const label = platform === 'win32' ? 'Windows' : 'Linux';
  const part = platform === 'win32' ? 'win' : 'linux';
  const rows = JSON.parse(raw).result?.links;
  if (!Array.isArray(rows)) throw new Error('Invalid vendor download catalogue.');
  return rows.flatMap(row => {
    const channel = row.downloadType === 'serverBedrock' + label ? 'stable'
      : row.downloadType === 'serverBedrockPreview' + label ? 'preview' : null;
    if (!channel || typeof row.downloadUrl !== 'string') return [];
    const url = new URL(row.downloadUrl);
    const match = /^bedrock-server-([0-9]+(?:\.[0-9]+){2,4})\.zip$/.exec(path.posix.basename(url.pathname));
    const prefix = '/bedrockdedicatedserver/bin-' + part + (channel === 'preview' ? '-preview' : '') + '/';
    if (!match || url.origin !== 'https://www.minecraft.net' || url.username || url.password || url.search || url.hash ||
        url.pathname !== prefix + match[0]) return [];
    return [{ channel, version: match[1], source: url.href, platform }];
  });
}

async function unpack(buffer, directory, platform = process.platform) {
  if (buffer.length > archiveLimit) throw new Error('The Bedrock archive exceeds the download size limit.');
  const entries = core.listZip(buffer), seen = new Set();
  let total = 0;
  const binary = platform === 'win32' ? 'bedrock_server.exe' : 'bedrock_server';
  for (const entry of entries) {
    const key = entry.name.replace(/\/$/, '');
    const parts = key.split('/');
    if (!key || key.length > 1000 || parts.some(part => !part || /^\.{1,2}$/.test(part) || /[. ]$|[\\:*?"<>|\u0000-\u001f]/.test(part) ||
        /^(?:con|prn|aux|nul|com[0-9]|lpt[0-9])(?:\.|$)/i.test(part)) || seen.has(key.toLowerCase()) || key.toLowerCase() === 'mvl-server.json') {
      throw new Error('The Bedrock archive contains an unsupported path.');
    }
    seen.add(key.toLowerCase());
    total += entry.size;
    if (entry.size > fileLimit || total > expandedLimit || entries.length > 40000) throw new Error('The archive exceeds its extraction limits.');
  }
  if (![binary, 'server.properties'].every(name => entries.some(entry => entry.name === name && entry.size > 0))) {
    throw new Error('The distribution is missing its executable or properties file.');
  }
  for (const entry of entries) {
    const dest = path.join(directory, ...entry.name.split('/'));
    if (entry.name.endsWith('/')) await fs.mkdir(dest, { recursive: true });
    else {
      await fs.mkdir(path.dirname(dest), { recursive: true });
      await fs.writeFile(dest, core.readZipEntry(buffer, entry, fileLimit), { flag: 'wx', mode: entry.name === binary ? 0o700 : 0o600 });
    }
  }
  return { binary, bytes: buffer.length, sha256: crypto.createHash('sha256').update(buffer).digest('hex') };
}
const settings = [
  { key: 'server-name', type: 'text', def: 'Dedicated Server', max: 128, help: 'Shown in the server list.' },
  { key: 'gamemode', type: 'enum', def: 'survival', choices: ['survival','creative','adventure'], help: 'Default game mode.' },
  { key: 'difficulty', type: 'enum', def: 'easy', choices: ['peaceful','easy','normal','hard'], help: 'World difficulty.' },
  { key: 'server-port', type: 'int', def: 19132, min: 1, max: 65535, help: 'IPv4 UDP port. Restart to apply.' },
  { key: 'server-portv6', type: 'int', def: 19133, min: 1, max: 65535, help: 'IPv6 UDP port. Restart to apply.' },
  { key: 'enable-lan-visibility', type: 'bool', def: true, help: 'Announce to LAN clients. The default discovery ports can also be bound.' },
  { key: 'allow-list', type: 'bool', def: false, help: 'Require membership in the Bedrock allowlist.' }
];
module.exports = { links, page, archiveLimit, parseCatalogue, unpack, settings };
