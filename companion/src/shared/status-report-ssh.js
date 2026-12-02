'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { createHash } = require('node:crypto');

const directory = 'C:\\Program Files\\Material VM Labs Status';
const executable = 'C:\\Windows\\System32\\OpenSSH\\ssh.exe';
const aliasPattern = /^[a-z][a-z0-9-]{0,39}$/;
function readFixed(file, limit) {
  const st = fs.lstatSync(file);
  if (!st.isFile() || st.size > limit || fs.realpathSync.native(file).toLowerCase() !== file.toLowerCase())
    throw new Error('CONFIGURATION_UNAVAILABLE');
  return fs.readFileSync(file, 'utf8');
}
function destinations() {
  if (process.platform !== 'win32') return [];
  try {
    const records = JSON.parse(readFixed(path.join(directory, 'destinations.json'), 12288));
    if (!Array.isArray(records) || records.length > 16) return [];
    const result = [];
    for (const rec of records) {
      if (
        !rec ||
        !aliasPattern.test(rec.id) ||
        typeof rec.id !== 'string' ||
        typeof rec.host !== 'string' ||
        rec.host.length > 253 ||
        !/^[A-Za-z0-9](?:[A-Za-z0-9.-]*[A-Za-z0-9])?$/.test(rec.host) ||
        typeof rec.user !== 'string' ||
        !/^[a-z_][a-z0-9_-]{0,31}$/.test(rec.user) ||
        !Number.isInteger(rec.port) ||
        rec.port < 1 ||
        rec.port > 65535 ||
        result.some((p) => p.id === rec.id)
      )
        continue;
      const alias = 'mvl-status-' + rec.id,
        knownHosts = path.join(directory, rec.id + '.known_hosts');
      const parts = readFixed(knownHosts, 2048).trim().split(/\s+/);
      if (
        parts.length !== 3 ||
        parts[0] !== alias ||
        parts[1] !== 'ssh-ed25519' ||
        !/^[A-Za-z0-9+/]{68}$/.test(parts[2])
      )
        continue;
      const key = Buffer.from(parts[2], 'base64');
      if (
        key.length !== 51 ||
        key.readUInt32BE(0) !== 11 ||
        key.toString('ascii', 4, 15) !== 'ssh-ed25519' ||
        key.readUInt32BE(15) !== 32
      )
        continue;
      result.push({
        id: rec.id,
        host: rec.host,
        user: rec.user,
        port: rec.port,
        alias,
        knownHosts,
        fingerprint: 'SHA256:' + createHash('sha256').update(key).digest('base64').replace(/=+$/, ''),
      });
    }
    return result;
  } catch {
    return [];
  }
}
function args(profile) {
  const options = [
    'BatchMode=yes',
    'StrictHostKeyChecking=yes',
    'UpdateHostKeys=no',
    'GlobalKnownHostsFile=none',
    'HostKeyAlgorithms=ssh-ed25519',
    'PubkeyAuthentication=yes',
    'PreferredAuthentications=publickey',
    'IdentityFile=none',
    'PasswordAuthentication=no',
    'KbdInteractiveAuthentication=no',
    'ForwardAgent=no',
    'ClearAllForwardings=yes',
    'PermitLocalCommand=no',
    'ProxyCommand=none',
    'ProxyJump=none',
    'ConnectTimeout=7',
    'ConnectionAttempts=1',
    'ControlMaster=no',
    'ControlPath=none',
    'LogLevel=ERROR',
    'HostKeyAlias=' + profile.alias,
    'UserKnownHostsFile="' + profile.knownHosts.replaceAll('\\', '/') + '"',
  ];
  return [
    '-F',
    'none',
    '-T',
    ...options.flatMap((o) => ['-o', o]),
    '-p',
    String(profile.port),
    '-l',
    profile.user,
    '-s',
    profile.host,
    'material-status-v1',
  ];
}
function exchange(profile, frame) {
  return new Promise((resolve, reject) => {
    if (
      process.platform !== 'win32' ||
      !fs.existsSync(executable) ||
      fs.realpathSync.native(executable).toLowerCase() !== executable.toLowerCase()
    ) {
      reject(new Error('SSH_UNAVAILABLE'));
      return;
    }
    const child = spawn(executable, args(profile), {
      windowsHide: true,
      shell: false,
      stdio: ['pipe', 'pipe', 'ignore'],
      env: {
        SystemRoot: 'C:\\Windows',
        WINDIR: 'C:\\Windows',
        PATH: 'C:\\Windows\\System32',
        SSH_ASKPASS_REQUIRE: 'never',
      },
    });
    let received = Buffer.alloc(0),
      finished = false;
    const timer = setTimeout(() => {
      child.kill();
      finish(new Error('TRANSPORT_UNAVAILABLE'));
    }, 15000);
    function finish(error, value) {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      if (error) reject(error);
      else resolve(value);
    }
    child.stdout.on('data', (part) => {
      if (received.length + part.length > 4096) {
        child.kill();
        finish(new Error('INVALID_RESPONSE'));
      } else received = Buffer.concat([received, part]);
    });
    child.on('error', () => finish(new Error('TRANSPORT_UNAVAILABLE')));
    child.stdin.on('error', () => finish(new Error('TRANSPORT_UNAVAILABLE')));
    child.on('close', (code) => {
      if (code !== 0) {
        finish(new Error('TRANSPORT_UNAVAILABLE'));
        return;
      }
      try {
        finish(null, JSON.parse(received.toString('utf8')));
      } catch {
        finish(new Error('INVALID_RESPONSE'));
      }
    });
    child.stdin.end(JSON.stringify(frame) + '\n');
  });
}
module.exports = { destinations, args, exchange };
