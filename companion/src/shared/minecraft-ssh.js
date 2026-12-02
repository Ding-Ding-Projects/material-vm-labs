'use strict';
const fs = require('node:fs/promises');
const path = require('node:path');
const { spawn } = require('node:child_process');

const profileId = /^[a-z][a-z0-9-]{0,39}$/;
const targets = new Set(['ssh', 'ssh-docker']);
const actions = new Set(['inspect', 'start', 'stop']);

async function profiles(userData) {
  const directory = path.join(userData, 'minecraft', 'ssh');
  let file;
  try { file = await fs.open(path.join(directory, 'hosts.json')); }
  catch (error) { if (error.code === 'ENOENT') return []; throw error; }
  let rows;
  try {
    if ((await file.stat()).size > 16384) throw new Error('The approved host list is too large.');
    rows = JSON.parse(await file.readFile('utf8'));
  } finally { await file.close(); }
  if (!Array.isArray(rows) || rows.length > 32) throw new Error('Invalid approved host list.');
  const ids = new Set();
  for (const row of rows) {
    if (!row || !profileId.test(row.id) || ids.has(row.id) || !/^[a-z_][a-z0-9_-]{0,31}$/.test(row.user) ||
        !/^[a-zA-Z0-9][a-zA-Z0-9.-]{0,252}$/.test(row.host) || !Number.isInteger(row.port) || row.port < 1 || row.port > 65535) {
      throw new Error('The approved host list contains an invalid or duplicate entry.');
    }
    ids.add(row.id);
  }
  return rows.map(({ id, host, user, port }) => ({ id, host, user, port, knownHosts: path.join(directory, id + '.known_hosts') }));
}

function request(profile, frame) {
  if (!actions.has(frame.action) || !targets.has(frame.target) || !/^[a-z0-9][a-z0-9-]{0,39}$/.test(frame.id)) {
    throw new Error('Unknown managed server request.');
  }
  const options = ['BatchMode=yes', 'StrictHostKeyChecking=yes', 'UpdateHostKeys=no',
    'GlobalKnownHostsFile=none', 'UserKnownHostsFile="' + profile.knownHosts.replaceAll('\\', '/') + '"',
    'HostKeyAlias=mvl-minecraft-' + profile.id, 'PasswordAuthentication=no', 'KbdInteractiveAuthentication=no',
    'IdentityFile=none', 'PreferredAuthentications=publickey', 'ForwardAgent=no', 'ClearAllForwardings=yes',
    'PermitLocalCommand=no', 'ProxyCommand=none', 'ProxyJump=none', 'ConnectTimeout=8'];
  const args = ['-F', 'none', '-T', ...options.flatMap(option => ['-o', option]), '-p', String(profile.port),
    '-l', profile.user, '-s', profile.host, 'material-minecraft-v1'];
  return new Promise((resolve, reject) => {
    const child = spawn('ssh', args, { windowsHide: true, shell: false, stdio: ['pipe', 'pipe', 'ignore'] });
    let data = Buffer.alloc(0);
    const timer = setTimeout(() => child.kill(), 25000);
    child.on('error', error => { clearTimeout(timer); reject(error); });
    child.stdin.on('error', () => {});
    child.stdout.on('data', buffer => {
      if (buffer.length + data.length > 4096) { child.kill(); reject(new Error('Remote reply exceeded its bound.')); return; }
      data = Buffer.concat([data, buffer]);
    });
    child.on('close', code => {
      clearTimeout(timer);
      if (code !== 0) { reject(new Error('The pinned host or its server-management subsystem did not answer.')); return; }
      try {
        const result = JSON.parse(data.toString('utf8'));
        if (result.ok === true && ['active','inactive','activating','deactivating','failed'].includes(result.state)) {
          resolve({ ok: true, state: result.state });
        } else reject(new Error('The managed service could not perform that action.'));
      } catch { reject(new Error('Invalid reply from the managed service.')); }
    });
    child.stdin.end(JSON.stringify({ action: frame.action, id: frame.id, target: frame.target }) + '\n');
  });
}
module.exports = { profiles, request };
