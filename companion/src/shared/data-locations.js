'use strict';

const fs = require('node:fs');
const crypto = require('node:crypto');
const path = require('node:path');
const records = require('./location-records');

const roles = new Set(['manager', 'build', 'docs']);
const active = new WeakMap();
const sessions = new WeakMap();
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

function requireSwitchable(profile) {
  // Existence checks only. Changing locations never opens protected state.
  for (const name of ['safety-vault.json', 'safety-lockouts.json']) {
    try { fs.lstatSync(path.join(profile, name)); }
    catch (error) { if (error.code === 'ENOENT') continue; throw error; }
    throw new Error('This profile contains protected state. Keep using its current location.');
  }
}

function readSelection(session) {
  const controlPath = path.join(session.parent, session.controlName);
  if (fs.existsSync(controlPath)) {
    const control = ownedDirectory(session.parent, session.controlName);
    const file = path.join(control, 'selection.json');
    if (fs.existsSync(file)) {
      const stat = fs.lstatSync(file);
      if (!stat.isFile() || stat.nlink !== 1 || stat.size > 16384) throw new Error('Invalid location selection.');
      const choice = JSON.parse(fs.readFileSync(file, 'utf8'));
      for (const kind of ['profile', 'save']) {
        if (!Object.hasOwn(choice, kind)) continue;
        if (typeof choice[kind] !== 'string' || !path.isAbsolute(choice[kind])) throw new Error('Invalid selected location.');
        const name = childName(session, kind);
        if (!fs.existsSync(path.join(choice[kind], name))) throw new Error('Selected folder is unavailable.');
        session.current[kind] = ownedDirectory(choice[kind], name);
        session.choice[kind] = choice[kind];
      }
    }
  }
}

function configure(app, role, argv) {
  if (!roles.has(role)) throw new Error('Unknown companion.');
  const selected = workspaceArgument(argv);
  let parent = app.getPath('appData');
  let profile = app.getPath('userData');
  let save = app.getPath('downloads');
  if (role !== 'manager') profile = path.join(parent, 'Material VM Labs ' + (role === 'docs' ? 'Docs' : 'Build'));
  if (selected) {
    requireSwitchable(profile);
    const ordinary = { role, parent, controlName: 'Material VM Labs Locations-' + role, current: { profile, save }, choice: {} };
    readSelection(ordinary);
    if (ordinary.choice.profile) requireSwitchable(ordinary.current.profile);
    parent = ownedDirectory(selected, 'Material VM Labs Workspace');
    profile = ownedDirectory(parent, role);
    save = ownedDirectory(parent, role + '-exports');
    active.set(app, ownedDirectory(parent, 'shared'));
  }
  const controlName = 'Material VM Labs Locations-' + role;
  const session = { role, parent, controlName, defaults: { profile, save }, choice: {}, current: { profile, save } };
  sessions.set(app, session);
  readSelection(session);
  if (session.choice.profile && session.current.profile !== profile) requireSwitchable(profile);
  if (selected || role !== 'manager' || session.choice.profile) app.setPath('userData', session.current.profile);
  if (selected || session.choice.profile) app.setPath('sessionData', session.current.profile);
  if (selected || session.choice.save) app.setPath('downloads', session.current.save);
}

function sharedDirectory(app) {
  return active.get(app) || path.join(app.getPath('appData'), sharedName);
}

function childName(session, kind) {
  const scope = crypto.createHash('sha256').update(session.parent).digest('hex').slice(0, 20);
  return 'Material VM Labs-' + session.role + '-' + kind + '-' + scope;
}

function state(app) {
  const { current, defaults, choice } = sessions.get(app);
  const next = { ...defaults };
  for (const kind of Object.keys(choice)) next[kind] = path.join(choice[kind], childName(sessions.get(app), kind));
  return { current: { ...current }, defaults: { ...defaults }, next, historyError: sessions.get(app).historyError || '' };
}

function contains(base, target) {
  const relative = path.relative(base, target);
  return relative === '' || (!relative.startsWith('..' + path.sep) && relative !== '..' && !path.isAbsolute(relative));
}

// Persist only the selection. All current writers keep their old handles until a normal restart.
function select(app, kind, parent) {
  if (!['profile', 'save'].includes(kind)) throw new Error('Invalid location type.');
  const session = sessions.get(app);
  if (kind === 'profile') requireSwitchable(session.current.profile);
  const next = { ...session.choice };
  if (parent === null) delete next[kind];
  else {
    const dir = checkedDirectory(parent);
    if (dir === path.parse(dir).root) throw new Error('Choose a user-owned folder.');
    const reserved = [session.parent, session.current.profile, session.current.save,
      path.dirname(process.execPath), process.env.SystemRoot, process.env.ProgramFiles];
    const target = path.join(dir, childName(session, kind));
    for (const other of reserved.filter(Boolean)) {
      if (contains(other, target) || contains(target, other)) throw new Error('Choose a separate folder outside application and system locations.');
    }
    ownedDirectory(dir, childName(session, kind));
    next[kind] = dir;
  }
  const control = ownedDirectory(session.parent, session.controlName);
  const temp = path.join(control, 'selection-' + crypto.randomUUID() + '.tmp');
  fs.writeFileSync(temp, JSON.stringify(next), { flag: 'wx', mode: 0o600 });
  try { fs.renameSync(temp, path.join(control, 'selection.json')); }
  finally { fs.rmSync(temp, { force: true }); }
  session.choice = next;
  return state(app);
}

function recordDirectory(app, kind, target) {
  const session = sessions.get(app);
  const root = target || session.current[kind];
  fs.mkdirSync(root, { recursive: true });
  return ownedDirectory(root, 'Material VM Labs Records-' + session.role);
}

function saveAppearance(app, kind, value) {
  const session = sessions.get(app);
  const directory = recordDirectory(app, kind);
  const file = records.write(directory, kind, value, true);
  const control = ownedDirectory(session.parent, session.controlName);
  const history = ownedDirectory(control, 'history-' + kind);
  session.histories ||= {};
  session.histories[kind] = require('./location-history').enqueue(history, directory, records.filenames[kind])
    .then(() => { delete session.historyError; }, () => { session.historyError = 'The file was saved but local history could not be recorded.'; });
  return file;
}

function readAppearance(app) {
  const directory = recordDirectory(app, 'profile');
  const bytes = records.read(directory, 'profile');
  return bytes === null ? null : JSON.parse(bytes);
}

function register(ipcMain, app) {
  const { BrowserWindow, dialog } = require('electron');
  ipcMain.handle('locations:read', () => state(app));
  ipcMain.handle('locations:appearance-read', () => readAppearance(app));
  ipcMain.handle('locations:appearance-save', (_event, value) => saveAppearance(app, 'profile', value));
  ipcMain.handle('locations:appearance-export', (_event, value) => saveAppearance(app, 'save', value));
  ipcMain.handle('locations:choose', async (event, kind) => {
    if (!['profile', 'save'].includes(kind)) throw new Error('Invalid location type.');
    const result = await dialog.showOpenDialog(BrowserWindow.fromWebContents(event.sender), { properties: ['openDirectory'] });
    if (result.canceled || result.filePaths.length !== 1) return { canceled: true };
    return { selection: select(app, kind, result.filePaths[0]) };
  });
  ipcMain.handle('locations:reset', (_event, kind) => select(app, kind, null));
}

module.exports = { configure, register, select, state, readAppearance, saveAppearance, sharedDirectory, workspaceArgument };
