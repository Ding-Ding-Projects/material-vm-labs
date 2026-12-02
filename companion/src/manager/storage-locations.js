'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { prepareFolder, checkTarget } = require('./storage-folders');

module.exports = function storageLocations(app, dialog) {
  const defaults = { profile: app.getPath('userData'), saves: path.join(app.getPath('downloads'), 'Material VM Labs exports') };
  const locator = path.join(app.getPath('appData'), '.material-vm-labs-locations.json');
  const protectedRoots = [path.dirname(process.execPath), process.env.SystemRoot, process.env.ProgramFiles,
    process.env['ProgramFiles(x86)'], process.env.ProgramData, locator];
  let state = {}, busy = false;
  function write(next) {
    const temp = locator + '.' + randomUUID();
    fs.writeFileSync(temp, JSON.stringify(next), { flag: 'wx', mode: 0o600 });
    fs.renameSync(temp, locator);
    state = next;
  }
  const current = kind => state[kind] || defaults[kind];
  const other = kind => current(kind === 'profile' ? 'saves' : 'profile');
  const overview = () => ({ profile: current('profile'), saves: current('saves'), defaults, pending: state.pending || null });
  async function launch() {
    try { state = JSON.parse(fs.readFileSync(locator, 'utf8')); } catch (e) { if (e.code !== 'ENOENT') throw e; }
    if (state.pending) {
      const { kind, target, copy } = state.pending;
      try {
        const effective = await prepareFolder({ target, source: current(kind), other: other(kind), copy, profile: kind === 'profile', protectedRoots });
        write({ ...state, [kind]: effective, pending: null });
      } catch (e) {
        dialog.showErrorBox('Folder change incomplete', e.message + '\nThe previous folder remains selected. Any partial copy is kept at the destination.');
        write({ ...state, pending: null });
      }
    }
    for (const kind of ['profile', 'saves']) {
      if (!state[kind]) continue;
      try { fs.accessSync(current(kind), fs.constants.R_OK | fs.constants.W_OK); }
      catch {
        const choice = dialog.showMessageBoxSync({ type: 'warning', message: 'The selected folder is unavailable: ' + current(kind),
          buttons: ['Exit', 'Choose folder', 'Use default'], defaultId: 0, cancelId: 0 });
        if (!choice) return false;
        const selected = choice === 2 ? defaults[kind] : dialog.showOpenDialogSync({properties: ['openDirectory']})?.[0];
        if (!selected) return false;
        const effective = await prepareFolder({ target: selected, source: current(kind), other: other(kind), copy: false, protectedRoots });
        write({ ...state, [kind]: effective });
      }
    }
    fs.mkdirSync(current('profile'), { recursive: true, mode: 0o700 });
    fs.mkdirSync(current('saves'), { recursive: true, mode: 0o700 });
    app.setPath('userData', current('profile'));
    app.setPath('sessionData', current('profile'));
    return true;
  }
  async function choose(win, kind, reset) {
    if (!['profile', 'saves'].includes(kind) || busy) throw new Error('Folder selection unavailable.');
    if (state.pending && state.pending.kind !== kind) throw new Error('Reopen the manager to finish the pending folder change first.');
    busy = true;
    try {
      const target = reset ? defaults[kind] : (await dialog.showOpenDialog(win, { properties: ['openDirectory', 'createDirectory'] })).filePaths[0];
      if (!target) return overview();
      await checkTarget(target, current(kind), other(kind), protectedRoots);
      const { response } = await dialog.showMessageBox(win, { type: 'question', message: 'Use ' + target + ' on the next launch?',
        detail: 'Copy existing data to an empty destination, or use the destination as it stands. Your previous folder is retained.',
        buttons: ['Cancel', 'Copy existing data', 'Use destination contents'], defaultId: 0, cancelId: 0 });
      if (response > 0) write({ ...state, pending: { kind, target, copy: response === 1 } });
      return overview();
    } finally { busy = false; }
  }
  return { launch, choose, overview };
};
