'use strict';

const fs = require('node:fs');
const path = require('node:path');

const roles = new Set(['manager', 'build', 'docs']);
const active = new WeakMap();
const sharedName = 'Material VM Labs Shared';

function workspaceArgument(argv) {
  let selected;
  for (let index = 0; index < argv.length; index++) {
    const arg = argv[index];
    if (arg !== '--workspace-folder' && !arg.startsWith('--workspace-folder=')) continue;
    if (selected !== undefined) throw new Error('Choose only one workspace folder.');
    selected = arg === '--workspace-folder' ? argv[++index] : arg.slice('--workspace-folder='.length);
    if (!selected || !path.isAbsolute(selected)) throw new Error('Choose an existing absolute workspace folder.');
  }
  return selected;
}

function checkedDirectory(dir) {
  const full = path.resolve(dir);
  const real = fs.realpathSync.native(full);
  if (path.relative(full, real) !== '' || !fs.lstatSync(full).isDirectory()) {
    throw new Error('The workspace must use a directory without links.');
  }
  return real;
}

// Claim only a newly created child. Never adopt pre-existing, unmarked content.
function ownedDirectory(parent, name) {
  const dir = path.join(checkedDirectory(parent), name);
  let created = false;
  try { fs.mkdirSync(dir, { mode: 0o700 }); created = true; }
  catch (error) { if (error.code !== 'EEXIST') throw error; }
  const real = checkedDirectory(dir);
  const stat = fs.statSync(real, { bigint: true });
  const identity = JSON.stringify({ version: 1, product: 'material-vm-labs', path: real, device: String(stat.dev), inode: String(stat.ino) });
  const marker = path.join(real, '.material-vm-labs-owner.json');
  if (created) fs.writeFileSync(marker, identity, { flag: 'wx', mode: 0o600 });
  const info = fs.lstatSync(marker);
  if (!info.isFile() || info.nlink !== 1 || info.size !== Buffer.byteLength(identity) || fs.readFileSync(marker, 'utf8') !== identity) {
    throw new Error('The selected directory belongs to a different workspace.');
  }
  return real;
}

function configure(app, role, argv) {
  if (!roles.has(role)) throw new Error('Unknown companion.');
  const selected = workspaceArgument(argv);
  if (!selected) {
    if (role !== 'manager') app.setPath('userData', path.join(app.getPath('appData'), 'Material VM Labs ' + (role === 'docs' ? 'Docs' : 'Build')));
    return;
  }
  const root = ownedDirectory(selected, 'Material VM Labs Workspace');
  const profile = ownedDirectory(root, role);
  const shared = ownedDirectory(root, 'shared');
  app.setPath('userData', profile);
  app.setPath('sessionData', profile);
  active.set(app, shared);
}

function sharedDirectory(app) {
  return active.get(app) || path.join(app.getPath('appData'), sharedName);
}

module.exports = { configure, sharedDirectory, workspaceArgument };
