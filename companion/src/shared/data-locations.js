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

function requireLocalParent(dir) {
  if (typeof dir !== 'string' || !path.isAbsolute(dir)) throw new Error('Choose an absolute local folder.');
  if (process.platform !== 'win32') return;
  // Reject UNC and device namespaces before even probing the candidate. Mapped network
  // volumes can have a drive letter, so ask the platform about that root as well.
  if (!/^[A-Za-z]:[\\/]/.test(dir) || dir.slice(2).includes(':')) throw new Error('Choose a local drive folder.');
  const drive = dir[0].toUpperCase();
  const command = "[IO.DriveInfo]::new('" + drive + ":').DriveType.ToString()";
  const powershell = path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  const result = require('node:child_process').spawnSync(powershell, ['-NoProfile', '-NonInteractive', '-Command', command],
    { encoding: 'utf8', windowsHide: true, timeout: 5000, maxBuffer: 4096 });
  if (result.status !== 0 || !['Fixed', 'Removable', 'Ram'].includes(String(result.stdout).trim())) {
    throw new Error('The folder must be on a verified local drive.');
  }
}

function exists(file) {
  try { fs.lstatSync(file); return true; }
  catch (error) { if (error.code === 'ENOENT') return false; throw error; }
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
function ownedDirectory(parent, name, create = true) {
  const dir = path.join(checkedDirectory(parent), name);
  let created = false;
  if (create) {
    try { fs.mkdirSync(dir, { mode: 0o700 }); created = true; }
    catch (error) { if (error.code !== 'EEXIST') throw error; }
  }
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

function writeSelection(session, choice, transfer) {
  const control = ownedDirectory(session.parent, session.controlName);
  const temporary = path.join(control, 'selection-' + crypto.randomUUID() + '.tmp');
  const data = transfer ? { ...choice, transfer } : choice;
  fs.writeFileSync(temporary, JSON.stringify(data), { flag: 'wx', mode: 0o600 });
  try { fs.renameSync(temporary, path.join(control, 'selection.json')); }
  finally { fs.rmSync(temporary, { force: true }); }
}

function resolveChoice(session, kind, choice) {
  if (!Object.hasOwn(choice, kind)) return session.defaults[kind];
  if (typeof choice[kind] !== 'string' || !path.isAbsolute(choice[kind])) throw new Error('Invalid selected location.');
  requireLocalParent(choice[kind]);
  const name = childName(session, kind);
  if (!exists(path.join(choice[kind], name))) throw new Error('Selected folder is unavailable.');
  return ownedDirectory(choice[kind], name, false);
}

function nativeRecovery({ kind, folder, reason }) {
  const { dialog } = require('electron');
  const save = kind === 'save';
  const buttons = save ? ['Retry the original folder', 'Use default save folder', 'Quit'] : ['Retry the original folder', 'Quit'];
  const choice = dialog.showMessageBoxSync({ type: 'warning', title: 'Data location unavailable',
    message: save ? 'The selected save folder could not be opened.' : 'The selected profile could not be opened.',
    detail: folder + '\n' + reason + '\nReconnect the original location, then choose Retry.',
    buttons, defaultId: buttons.length - 1, cancelId: buttons.length - 1 });
  if (choice === 0) return 'retry';
  return save && choice === 1 ? 'default' : 'quit';
}

function readSelection(session, verify = true, recover) {
  const controlPath = path.join(session.parent, session.controlName);
  if (exists(controlPath)) {
    const control = ownedDirectory(session.parent, session.controlName);
    const file = path.join(control, 'selection.json');
    if (exists(file)) {
      const stat = fs.lstatSync(file);
      if (!stat.isFile() || stat.nlink !== 1 || stat.size > 16384) throw new Error('Invalid location selection.');
      const choice = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (choice.transfer) {
        const transfer = choice.transfer;
        if (!['profile', 'save'].includes(transfer.kind) || !['copy', 'move'].includes(transfer.mode)
          || !transfer.previous || typeof transfer.previous !== 'object') throw new Error('Invalid pending transfer.');
        if (verify) {
          try {
            const before = resolveChoice(session, transfer.kind, transfer.previous);
            const after = resolveChoice(session, transfer.kind, choice);
            if (transfer.kind === 'profile') requireSwitchable(before);
            const source = portableData(session, before, transfer.kind);
            const target = portableData(session, after, transfer.kind);
            if (digest(source) !== transfer.digest || source !== target) throw new Error('The source or destination changed.');
            session.verifiedTransfer = transfer;
          } catch (error) {
            writeSelection(session, transfer.previous, null);
            Object.assign(session, { notice: 'Previous locations restored: ' + error.message });
            for (const kind of ['profile', 'save']) {
              session.current[kind] = resolveChoice(session, kind, transfer.previous);
              if (Object.hasOwn(transfer.previous, kind)) session.choice[kind] = transfer.previous[kind];
            }
            return;
          }
        }
      }
      for (const kind of ['profile', 'save']) {
        if (!Object.hasOwn(choice, kind)) continue;
        try {
          session.current[kind] = resolveChoice(session, kind, choice);
          session.choice[kind] = choice[kind];
        } catch (error) {
          if (!verify || !recover) throw error;
          const action = recover({ kind, folder: choice[kind], reason: error.message });
          if (action === 'retry') {
            session.current[kind] = resolveChoice(session, kind, choice);
            session.choice[kind] = choice[kind];
          } else if (action === 'default' && kind === 'save') {
            const next = { ...choice };
            delete next.save;
            delete next.transfer;
            writeSelection(session, next, null);
            session.notice = 'Using the default save folder as requested. The previous files are retained.';
          } else if (action === 'quit') {
            return false;
          } else {
            throw error;
          }
        }
      }
      if (session.verifiedTransfer) writeSelection(session, session.choice, null);
    }
  }
}

function configure(app, role, argv, recover) {
  if (!roles.has(role)) throw new Error('Unknown companion.');
  const selected = workspaceArgument(argv);
  let parent = app.getPath('appData');
  let profile = app.getPath('userData');
  let save = app.getPath('downloads');
  if (role !== 'manager') profile = path.join(parent, 'Material VM Labs ' + (role === 'docs' ? 'Docs' : 'Build'));
  if (selected) {
    requireLocalParent(selected);
    const workspace = checkedDirectory(selected);
    const protectedRoots = [...systemFolders(), profile, path.join(parent, sharedName)];
    if (workspace === path.parse(workspace).root || protectedRoots.some(folder => contains(folder, workspace))) {
      throw new Error('Choose a workspace outside system, installation and profile folders.');
    }
    requireSwitchable(profile);
    const ordinary = { role, parent, controlName: 'Material VM Labs Locations-' + role, defaults: { profile, save }, current: { profile, save }, choice: {} };
    readSelection(ordinary, false);
    if (ordinary.choice.profile) requireSwitchable(ordinary.current.profile);
    parent = ownedDirectory(selected, 'Material VM Labs Workspace');
    profile = ownedDirectory(parent, role);
    save = ownedDirectory(parent, role + '-exports');
    active.set(app, ownedDirectory(parent, 'shared'));
  }
  const controlName = 'Material VM Labs Locations-' + role;
  const session = { role, parent, controlName, isolated: Boolean(selected), defaults: { profile, save }, choice: {}, current: { profile, save } };
  sessions.set(app, session);
  // The single-instance identity must remain stable while the chosen profile changes. A second
  // launch during a pending move requests the already-open window instead of becoming a writer.
  if (selected || role !== 'manager') app.setPath('userData', profile);
  if (typeof app.requestSingleInstanceLock === 'function') {
    session.primary = app.requestSingleInstanceLock();
    if (!session.primary) return false;
  }
  if (readSelection(session, true, recover) === false) return false;
  session.activeChoice = { ...session.choice };
  if (session.choice.profile && session.current.profile !== profile) requireSwitchable(profile);
  if (selected || role !== 'manager' || session.choice.profile) app.setPath('userData', session.current.profile);
  if (selected || session.choice.profile) app.setPath('sessionData', session.current.profile);
  if (selected || session.choice.save) app.setPath('downloads', session.current.save);
  return true;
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
  const info = sessions.get(app);
  const symbolic = info.isolated ? { profile: '<workspace>/' + info.role, save: '<workspace>/' + info.role + '-exports' }
    : { profile: process.platform === 'win32' ? '%APPDATA%/' + path.basename(defaults.profile) : '<application data>/' + path.basename(defaults.profile), save: '<Downloads>' };
  return { current: { ...current }, defaults: { ...defaults }, symbolic, next, historyError: sessions.get(app).historyError || '', notice: sessions.get(app).notice || '', pending: Boolean(sessions.get(app).pending), canRemovePrevious: sessions.get(app).verifiedTransfer?.mode === 'move' && sessions.get(app).verifiedTransfer.digest !== null };
}

function contains(base, target) {
  const relative = path.relative(base, target);
  return relative === '' || (!relative.startsWith('..' + path.sep) && relative !== '..' && !path.isAbsolute(relative));
}

// Persist only the selection. All current writers keep their old handles until a normal restart.
function digest(bytes) {
  return bytes === null ? null : crypto.createHash('sha256').update(bytes).digest('hex');
}

function portableData(session, root, kind) {
  const name = 'Material VM Labs Records-' + session.role;
  if (!exists(path.join(root, name))) return null;
  return records.read(ownedDirectory(root, name, false), kind);
}

function systemFolders() {
  return [path.dirname(process.execPath), process.env.SystemRoot, process.env.ProgramFiles,
    process.env['ProgramFiles(x86)'], process.env.ProgramData].filter(Boolean);
}

function validateDestination(session, kind, dir) {
  if (dir === path.parse(dir).root) throw new Error('Choose a user-owned folder.');
  const reserved = [session.parent, session.current.profile, session.current.save,
    ...systemFolders()];
  const target = path.join(dir, childName(session, kind));
  for (const other of reserved.filter(Boolean)) {
    if (contains(other, target) || contains(target, other)) throw new Error('Choose a separate folder outside application and system locations.');
  }
  fs.accessSync(dir, fs.constants.W_OK);
  return target;
}

function select(app, kind, parent, mode = 'fresh') {
  if (!['profile', 'save'].includes(kind)) throw new Error('Invalid location type.');
  const session = sessions.get(app);
  if (kind === 'profile') requireSwitchable(session.current.profile);
  if (!['fresh', 'copy', 'move'].includes(mode)) throw new Error('Invalid transfer mode.');
  if (session.pending) throw new Error('Restart or cancel the current transfer first.');
  const next = { ...session.choice };
  if (parent === null) delete next[kind];
  else {
    requireLocalParent(parent);
    const dir = checkedDirectory(parent);
    validateDestination(session, kind, dir);
    ownedDirectory(dir, childName(session, kind));
    next[kind] = dir;
  }
  let transfer = null;
  if (mode !== 'fresh') {
    if (Object.keys(session.choice).some(key => resolveChoice(session, key, session.choice) !== session.current[key])) {
      throw new Error('Apply existing location changes before starting a transfer.');
    }
    const source = portableData(session, session.current[kind], kind);
    const target = resolveChoice(session, kind, next);
    const existing = portableData(session, target, kind);
    if (existing !== null && existing !== source) throw new Error('The destination contains a different appearance record.');
    if (source !== null) {
      const directory = recordDirectory(app, kind, target);
      const space = fs.statfsSync(directory, { bigint: true });
      if (space.bavail * space.bsize < BigInt(Buffer.byteLength(source) + 8192)) throw new Error('Insufficient space to verify the copy.');
      const control = ownedDirectory(session.parent, session.controlName);
      const history = ownedDirectory(control, 'history-' + kind);
      const database = checkedDirectory(path.join(history, 'objects.git'));
      const historyHead = path.join(database, 'refs', 'heads', 'main');
      if (!exists(historyHead)) throw new Error('Wait for the saved appearance history before moving its record.');
      records.write(directory, kind, JSON.parse(source), false);
      require('./location-history').attach(directory, database);
    }
    transfer = { kind, mode, previous: { ...session.choice }, digest: digest(source) };
  }
  writeSelection(session, next, transfer);
  session.pending = transfer;
  session.choice = next;
  return state(app);
}

function removePrevious(app) {
  const session = sessions.get(app);
  const transfer = session.verifiedTransfer;
  if (transfer?.mode !== 'move' || transfer.digest === null) throw new Error('There is no verified record to remove.');
  const kind = transfer.kind;
  const old = resolveChoice(session, kind, transfer.previous);
  const current = session.current[kind];
  if (old === current || digest(portableData(session, old, kind)) !== transfer.digest ||
      digest(portableData(session, current, kind)) !== transfer.digest) throw new Error('The verified data has changed.');
  const dir = recordDirectory(app, kind, old);
  fs.unlinkSync(path.join(dir, records.filenames[kind]));
  session.verifiedTransfer = null;
  return state(app);
}

function cancelPending(app) {
  const session = sessions.get(app);
  if (!session.pending) return state(app);
  writeSelection(session, session.pending.previous, null);
  session.choice = session.pending.previous;
  session.pending = null;
  return state(app);
}

function recordDirectory(app, kind, target) {
  const session = sessions.get(app);
  const root = target || session.current[kind];
  if (!target && (session.isolated || session.activeChoice?.[kind])) {
    ownedDirectory(path.dirname(root), path.basename(root), false);
  } else {
    fs.mkdirSync(root, { recursive: true });
  }
  return ownedDirectory(root, 'Material VM Labs Records-' + session.role);
}

function saveAppearance(app, kind, value, replacePreferences = false) {
  const session = sessions.get(app);
  const directory = recordDirectory(app, kind);
  if (kind === 'profile' && !replacePreferences) {
    const old = records.read(directory, kind);
    const previous = old ? JSON.parse(old).preferences : undefined;
    if (previous) value = { ...value, preferences: { ...previous, ...value.preferences } };
  }
  const file = records.write(directory, kind, value, true);
  const bytes = records.canonicalAppearance(value);
  const control = ownedDirectory(session.parent, session.controlName);
  const history = ownedDirectory(control, 'history-' + kind);
  session.histories ||= {};
  session.histories[kind] = require('./location-history').enqueue(history, directory, kind, bytes)
    .then(() => { delete session.historyError; }, () => { session.historyError = 'The file was saved but local history could not be recorded.'; });
  return file;
}

function readAppearance(app) {
  const session = sessions.get(app);
  const bytes = portableData(session, session.current.profile, 'profile');
  return bytes === null ? null : JSON.parse(bytes);
}

function readPreferences(app) {
  const prefs = { ...readAppearance(app)?.preferences };
  if (Object.hasOwn(prefs,'language') && exists(path.join(app.getPath('appData'), sharedName, 'school-mode.json'))) delete prefs.language;
  return prefs;
}

function savePreferences(app, update) {
  const prefs = require('./portable-preferences').validate(update);
  if (prefs.workspace && prefs.workspace.role !== sessions.get(app).role) throw new Error('Different workspace owner.');
  if (prefs.language && exists(path.join(app.getPath('appData'), sharedName, 'school-mode.json'))) delete prefs.language;
  if (!Object.keys(prefs).length) return;
  const previous = readAppearance(app) || {version:1, theme:'system', reduceMotion:false};
  if (Object.entries(prefs).every(([key, value]) => JSON.stringify(previous.preferences?.[key]) === JSON.stringify(value))) return;
  saveAppearance(app,'profile',{...previous,preferences:{...previous.preferences,...prefs}});
}

async function settled(app, kind) {
  const session = sessions.get(app);
  await session.histories?.[kind];
  if (session.historyError) throw new Error(session.historyError);
}

function historyDirectory(app, kind) {
  if (!['profile','save'].includes(kind)) throw new Error('Unknown history kind.');
  const session = sessions.get(app);
  const control = path.join(session.parent,session.controlName);
  if (!exists(path.join(control,'history-' + kind))) return null;
  return ownedDirectory(ownedDirectory(session.parent,session.controlName,false),'history-' + kind,false);
}

async function localHistory(app,kind) {
  await settled(app, kind);
  const root = historyDirectory(app,kind);
  return root ? require('./location-history').list(root) : [];
}

async function restoreRevision(app,kind,id) {
  await settled(app,kind);
  const session = sessions.get(app);
  if (session.pending) throw new Error('Finish the pending transfer first.');
  const root = historyDirectory(app,kind);
  if (!root) throw new Error('No local history.');
  const original = portableData(session,session.current[kind],kind);
  const value = await require('./location-history').revision(root,kind,id);
  if (session.pending || portableData(session,session.current[kind],kind) !== original) throw new Error('The record changed while reviewing history.');
  if (kind === 'save' && value.preferences) throw new Error('Invalid export history.');
  if (value.preferences?.workspace && value.preferences.workspace.role !== session.role) throw new Error('Different workspace owner.');
  if (value.preferences?.language && exists(path.join(app.getPath('appData'), sharedName, 'school-mode.json'))) delete value.preferences.language;
  saveAppearance(app,kind,value,true);
  await settled(app,kind);
  return {version:1,theme:value.theme,reduceMotion:value.reduceMotion,preferences:kind==='profile'?readPreferences(app):{}};
}

function applyDownloads(app, browserSession) {
  const session = sessions.get(app);
  if (!active.has(app) && !session.choice.save) return;
  browserSession.setDownloadPath(session.current.save);
  browserSession.on('will-download', (_event, item) => {
    const options = item.getSaveDialogOptions() || {};
    if (options.defaultPath || item.getSavePath()) return;
    const name = item.getFilename();
    const valid = typeof name === 'string' && name.length > 0 && name.length < 240
      && !/[<>:"/\\|?*\x00-\x1f]/.test(name) && !/[. ]$/.test(name)
      && !/^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/i.test(name);
    item.setSaveDialogOptions({ ...options, defaultPath: valid ? path.join(session.current.save, name) : session.current.save });
  });
}

function register(ipcMain, app, desktop = require('electron')) {
  const { BrowserWindow, dialog, session } = desktop;
  app.whenReady().then(() => applyDownloads(app, session.defaultSession));
  ipcMain.on('locations:initial-preferences', event => {
    try { event.returnValue = readPreferences(app); } catch { event.returnValue = {}; }
  });
  ipcMain.handle('locations:preferences-save', (_event, update) => savePreferences(app, update));
  ipcMain.handle('locations:history', (_event,kind) => localHistory(app,kind));
  ipcMain.handle('locations:restore', (_event,kind,id) => restoreRevision(app,kind,id));
  ipcMain.handle('locations:read', () => state(app));
  ipcMain.handle('locations:restart-on-close', () => {
    const info = sessions.get(app);
    const { current, next } = state(app);
    if (current.profile === next.profile && current.save === next.save) return false;
    if (!info.restartScheduled) {
      info.restartScheduled = true;
      app.once('will-quit', () => {
        const latest = state(app);
        if (latest.current.profile !== latest.next.profile || latest.current.save !== latest.next.save) app.relaunch();
      });
    }
    return true;
  });
  ipcMain.handle('locations:appearance-read', () => readAppearance(app));
  const displayOnly = value => ({version:value?.version, theme:value?.theme, reduceMotion:value?.reduceMotion});
  ipcMain.handle('locations:appearance-save', (_event, value) => saveAppearance(app, 'profile', displayOnly(value)));
  ipcMain.handle('locations:appearance-export', (_event, value) => saveAppearance(app, 'save', displayOnly(value)));
  ipcMain.handle('locations:cancel', () => cancelPending(app));
  ipcMain.handle('locations:remove-previous', () => removePrevious(app));
  const change = async (event, kind, mode, language, useDefault) => {
    if (!['profile', 'save'].includes(kind) || !['copy', 'move', 'fresh'].includes(mode)) throw new Error('Invalid location selection.');
    const info = sessions.get(app);
    const win = BrowserWindow.fromWebContents(event.sender);
    const label = (en, yue) => language === 'bi' ? en + ' · ' + yue : language === 'yue' || language === 'zh' ? yue : en;
    let parent = null;
    if (!useDefault) {
      const result = await dialog.showOpenDialog(win, { defaultPath: info.current[kind], properties: ['openDirectory'] });
      if (result.canceled || result.filePaths.length !== 1) return { canceled: true };
      requireLocalParent(result.filePaths[0]);
      parent = checkedDirectory(result.filePaths[0]);
    }
    const target = parent === null ? info.defaults[kind] : validateDestination(info, kind, parent);
    const action = { copy: label('Copy supported records.', '複製支援嘅紀錄。'), move: label('Verify the copied record after restart. The original remains until you remove it.', '重新啟動後驗證已複製嘅紀錄，舊紀錄會保留至你親自刪除。'), fresh: label('Use the destination without copying records.', '使用目的地，不複製紀錄。') };
    const confirmation = await dialog.showMessageBox(win, {
      type: 'question', title: label('Review location change', '檢查位置變更'),
      message: kind === 'profile' ? label('Change profile folder?', '更改個人設定資料夾？') : label('Change save folder?', '更改儲存資料夾？'),
      detail: label('Current', '使用中') + ': ' + info.current[kind] + '\n' + label('After restart', '重新啟動後') + ': ' + target + '\n\n' + action[mode],
      buttons: [label('Apply after restart', '重新啟動後套用'), label('Cancel', '取消')], defaultId: 1, cancelId: 1
    });
    if (confirmation.response !== 0) return { canceled: true };
    await settled(app, kind);
    return { selection: select(app, kind, parent, mode) };
  };
  ipcMain.handle('locations:choose', (event, kind, mode, language) => change(event, kind, mode, language, false));
  ipcMain.handle('locations:reset', (event, kind, mode, language) => change(event, kind, mode, language, true));
}

module.exports = { configure, nativeRecovery, register, select, settled, state, applyDownloads, cancelPending, removePrevious, readAppearance, saveAppearance, readPreferences, savePreferences, localHistory, restoreRevision, sharedDirectory, workspaceArgument };
