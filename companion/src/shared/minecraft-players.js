'use strict';
const fs = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const files = Object.freeze({ allowlist: 'whitelist.json', operators: 'ops.json', bans: 'banned-players.json' });
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function read(directory, group) {
  if (!Object.hasOwn(files, group)) throw new Error('Unknown player list.');
  const dest = path.join(directory, files[group]);
  let bytes = Buffer.from('[]');
  try {
    const stat = await fs.lstat(dest);
    if (!stat.isFile() || stat.size > 4 * 1024 * 1024) throw new Error('The player list must be a regular file of at most 4 MiB.');
    bytes = await fs.readFile(dest);
  } catch (error) { if (error.code !== 'ENOENT') throw error; }
  const rows = JSON.parse(bytes.toString('utf8'));
  if (!Array.isArray(rows)) throw new Error('The selected file contains no player list.');
  return { rows, revision: crypto.createHash('sha256').update(bytes).digest('hex') };
}

function validatePlayerChange(a) {
  if (!a || !Object.hasOwn(files, a.group) || !['save','remove'].includes(a.operation) ||
      !uuid.test(a.uuid) || !/^[0-9a-f]{64}$/.test(a.revision)) throw new Error('Invalid player change.');
  if (a.operation === 'remove') return;
  if (typeof a.name !== 'string' || !/^[A-Za-z0-9_]{1,16}$/.test(a.name)) throw new Error('Use a Java player name of 1 to 16 letters, digits or underscores.');
  if (a.group === 'operators' && (!Number.isInteger(a.level) || a.level < 1 || a.level > 4)) throw new Error('Choose an operator level from 1 to 4.');
  if (a.group === 'bans' && (typeof a.reason !== 'string' || a.reason.length > 256 || /[\u0000-\u001f]/.test(a.reason))) throw new Error('Enter a one-line ban reason of at most 256 characters.');
}

const locks = new Set();
async function change(directory, a) {
  validatePlayerChange(a);
  const dest = path.join(directory, files[a.group]);
  if (locks.has(dest)) throw new Error('Another edit is being saved.');
  locks.add(dest);
  const temp = dest + '.edit-' + crypto.randomUUID();
  try {
    const { rows, revision } = await read(directory, a.group);
    if (revision !== a.revision) throw new Error('This list changed. Read it again before saving.');
    const id = a.uuid.toLowerCase();
    const index = rows.findIndex(row => typeof row?.uuid === 'string' && row.uuid.toLowerCase() === id);
    if (a.operation === 'remove') {
      if (index < 0) throw new Error('That player is no longer in the list.');
      rows.splice(index, 1);
    } else {
      const row = index >= 0 ? rows[index] : {};
      Object.assign(row, { uuid: id, name: a.name });
      if (a.group === 'operators') Object.assign(row, { level: a.level, bypassesPlayerLimit: row.bypassesPlayerLimit === true });
      if (a.group === 'bans') {
        const stamp = new Date().toISOString().replace('T', ' ').slice(0, 19) + ' +0000';
        Object.assign(row, { created: row.created || stamp, source: row.source || 'Server studio', expires: row.expires || 'forever', reason: a.reason });
      }
      if (index < 0) rows.push(row);
    }
    await fs.writeFile(temp, JSON.stringify(rows, null, 2) + '\n', { flag: 'wx' });
    await fs.rename(temp, dest);
    return read(directory, a.group);
  } finally { locks.delete(dest); await fs.rm(temp, { force: true }); }
}
function operatorCommand(edition, action, player) {
  if (action === 'list') return 'list';
  if (action === 'listAllowed') return edition === 'bedrock' ? 'allowlist list' : 'whitelist list';
  if (!['allow','disallow','grantOperator','removeOperator'].includes(action)) throw new Error('Unknown operator action.');
  const name = String(player || '');
  if (edition === 'bedrock') {
    if (!/^[\p{L}\p{N}][\p{L}\p{N} #_]{0,31}$/u.test(name) || name !== name.trim()) throw new Error('Enter one literal player gamertag.');
  } else if (!/^[A-Za-z0-9_]{1,16}$/.test(name)) throw new Error('Enter one Java player name.');
  const subject = edition === 'bedrock' ? '"' + name + '"' : name;
  if (action === 'grantOperator' || action === 'removeOperator') return (action === 'grantOperator' ? 'op ' : 'deop ') + subject;
  return (edition === 'bedrock' ? 'allowlist ' : 'whitelist ') + (action === 'allow' ? 'add ' : 'remove ') + subject;
}
module.exports = { files, read, change, validatePlayerChange, operatorCommand };
