import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import locations from '../companion/src/shared/data-locations.js';

function mockApp(root) {
  const paths = { appData: root, userData: path.join(root, 'original') };
  return { getPath: key => paths[key], setPath: (key, value) => { paths[key] = value; } };
}

test('the three companion profiles are isolated and share only the selected workspace store', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mvl-workspace-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const profiles = new Set();
  const shared = new Set();
  for (const role of ['manager', 'docs', 'build']) {
    const app = mockApp(root);
    locations.configure(app, role, ['--workspace-folder', root]);
    profiles.add(app.getPath('userData'));
    assert.equal(app.getPath('userData'), app.getPath('sessionData'));
    shared.add(locations.sharedDirectory(app));
    const reopened = mockApp(root);
    locations.configure(reopened, role, ['--workspace-folder=' + root]);
    assert.equal(reopened.getPath('userData'), app.getPath('userData'));
  }
  assert.equal(profiles.size, 3);
  assert.deepEqual([...shared], [path.join(root, 'Material VM Labs Workspace', 'shared')]);
  assert.equal(fs.existsSync(path.join(root, 'Material VM Labs Shared')), false);
});

test('default manager and shared paths retain their original locations', () => {
  const app = mockApp(os.tmpdir());
  locations.configure(app, 'manager', []);
  assert.equal(app.getPath('userData'), path.join(os.tmpdir(), 'original'));
  assert.equal(locations.sharedDirectory(app), path.join(os.tmpdir(), 'Material VM Labs Shared'));
});

test('unknown existing workspace contents and ambiguous selections are refused', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mvl-workspace-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const child = path.join(root, 'Material VM Labs Workspace');
  fs.mkdirSync(child);
  assert.throws(() => locations.configure(mockApp(root), 'docs', ['--workspace-folder', root]));
  assert.deepEqual(fs.readdirSync(child), []);
  assert.throws(() => locations.workspaceArgument(['--workspace-folder', root, '--workspace-folder', root]));
  assert.throws(() => locations.workspaceArgument(['--workspace-folder', 'relative']));
});
test('settings keep profile and export locations separate across restart, rollback and companions', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mvl-selection-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const [scope, profiles, exports] = ['scope', 'profiles', 'exports'].map(name => {
    const dir = path.join(root, name);
    fs.mkdirSync(dir);
    return dir;
  });
  function launch(role) {
    const app = mockApp(scope);
    locations.configure(app, role, ['--workspace-folder', scope]);
    return app;
  }
  const original = launch('docs');
  const originalState = locations.state(original);
  const chosen = locations.select(original, 'profile', profiles);
  const pending = locations.select(original, 'save', exports);
  assert.deepEqual(pending.current, originalState.current);
  const reopened = launch('docs');
  assert.equal(reopened.getPath('userData'), chosen.next.profile);
  assert.equal(reopened.getPath('downloads'), pending.next.save);
  assert.notEqual(launch('manager').getPath('downloads'), pending.next.save);
  locations.select(reopened, 'profile', null);
  assert.equal(launch('docs').getPath('userData'), originalState.current.profile);
  assert.equal(launch('docs').getPath('downloads'), pending.next.save);
  assert.ok(fs.existsSync(chosen.next.profile));
});

test('a new workspace still observes the installation School mode through the normal IPC reader', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mvl-scope-policy-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const workspace = path.join(root, 'chosen');
  fs.mkdirSync(workspace);
  const app = mockApp(root);
  const { default: school } = await import('../companion/src/shared/personal-ipc.js');
  const authoritative = path.join(root, school.SHARED_DIR_NAME);
  fs.mkdirSync(authoritative);
  fs.writeFileSync(path.join(authoritative, school.FILE_NAME), JSON.stringify({ v: 1, on: true, name: 'Synthetic', cred: { kind: 'pin', alg: 'PBKDF2-SHA-256', iterations: 100000, salt: 'AA==', hash: 'AA==' } }));
  const handlers = new Map();
  let close;
  app.once = (_event, callback) => { close = callback; };
  locations.configure(app, 'docs', ['--workspace-folder', workspace]);
  school.register({ removeHandler() {}, handle: (key, fn) => handlers.set(key, fn) }, app, () => []);
  try {
    assert.equal(handlers.get('personal:school-read')().record.on, true);
    assert.equal(fs.existsSync(path.join(locations.sharedDirectory(app), school.FILE_NAME)), false);
  } finally { close(); }
});

test('switching away from a profile with protected state is refused without opening it', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mvl-lock-check-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const app = mockApp(root);
  const original = app.getPath('userData');
  fs.mkdirSync(original);
  fs.mkdirSync(path.join(original, 'safety-vault.json'));
  assert.throws(() => locations.configure(app, 'manager', ['--workspace-folder', root]), /protected state/);
  assert.equal(fs.existsSync(path.join(root, 'Material VM Labs Workspace')), false);
});
test('a second workspace cannot sidestep protected state in the selected ordinary profile', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mvl-active-lock-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const ordinaryRoot = path.join(root, 'ordinary');
  const userChoice = path.join(root, 'user-choice');
  const newWorkspace = path.join(root, 'workspace');
  for (const dir of [ordinaryRoot, userChoice, newWorkspace]) fs.mkdirSync(dir);
  const original = mockApp(ordinaryRoot);
  locations.configure(original, 'manager', []);
  const { next } = locations.select(original, 'profile', userChoice);
  fs.mkdirSync(path.join(next.profile, 'safety-lockouts.json'));
  assert.throws(() => locations.configure(mockApp(ordinaryRoot), 'manager', ['--workspace-folder', newWorkspace]), /protected state/);
  assert.deepEqual(fs.readdirSync(newWorkspace), []);
});
test('appearance edits and exports consume different selected folders and append only fixed files to local history', async t => {
  const { execFileSync } = await import('node:child_process');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mvl-appearance-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const app = mockApp(root);
  locations.configure(app, 'build', ['--workspace-folder', root]);
  const value = { version: 1, theme: 'light', reduceMotion: true };
  const profile = locations.saveAppearance(app, 'profile', value);
  const output = locations.saveAppearance(app, 'save', value);
  assert.deepEqual(locations.readAppearance(app), value);
  assert.deepEqual(JSON.parse(fs.readFileSync(output)), value);
  assert.notEqual(path.dirname(profile), path.dirname(output));
  for (const file of [profile, output]) {
    const cwd = path.dirname(file);
    let tracked;
    for (let i = 0; i < 200 && !tracked; i++) {
      try { tracked = execFileSync('git', ['ls-tree', '-r', '--name-only', 'HEAD'], {cwd, encoding:'utf8', stdio:['ignore','pipe','ignore']}).trim(); }
      catch { await new Promise(resolve => setTimeout(resolve, 25)); }
    }
    assert.equal(tracked, path.basename(file));
  }
});
test('moving an owned export verifies it on restart, preserves its local history and removes only the confirmed original file', async t => {
  const { execFileSync } = await import('node:child_process');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mvl-transfer-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const destination = path.join(root, 'new-location');
  fs.mkdirSync(destination);
  const launch = () => {
    const app = mockApp(root);
    locations.configure(app, 'build', ['--workspace-folder', root]);
    return app;
  };
  const app = launch();
  const source = locations.saveAppearance(app, 'save', { version: 1, theme: 'dark', reduceMotion: false });
  await locations.settled(app, 'save');
  const sibling = path.join(path.dirname(source), 'unrelated.txt');
  fs.writeFileSync(sibling, 'test fixture');
  const rev = cwd => execFileSync('git', ['rev-parse', 'HEAD'], { cwd, encoding: 'utf8' }).trim();
  const head = rev(path.dirname(source));
  const prepared = locations.select(app, 'save', destination, 'move');
  assert.equal(prepared.canRemovePrevious, false);
  assert.throws(() => locations.select(app, 'profile', destination), /current transfer/);
  const reopened = launch();
  const target = path.join(locations.state(reopened).current.save, 'Material VM Labs Records-build', 'appearance-export.json');
  assert.deepEqual(fs.readFileSync(source), fs.readFileSync(target));
  assert.equal(rev(path.dirname(target)), head);
  assert.equal(locations.state(reopened).canRemovePrevious, true);
  locations.removePrevious(reopened);
  assert.equal(fs.existsSync(source), false);
  assert.equal(fs.readFileSync(sibling, 'utf8'), 'test fixture');
  assert.equal(fs.existsSync(target), true);
});

test('a source changed after a copy was staged reopens the previous location with the latest settings', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mvl-rollback-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const dest = path.join(root, 'destination');
  fs.mkdirSync(dest);
  const launch = () => {
    const app = mockApp(root);
    locations.configure(app, 'manager', ['--workspace-folder', root]);
    return app;
  };
  const first = launch();
  const before = locations.state(first).current.profile;
  const value = { version: 1, theme: 'system', reduceMotion: false };
  locations.saveAppearance(first, 'profile', value);
  await locations.settled(first, 'profile');
  locations.select(first, 'profile', dest, 'copy');
  locations.saveAppearance(first, 'profile', { ...value, theme: 'light' });
  await locations.settled(first, 'profile');
  const resumed = launch();
  assert.equal(locations.state(resumed).current.profile, before);
  assert.match(locations.state(resumed).notice, /restored/i);
  assert.equal(locations.readAppearance(resumed).theme, 'light');
});

test('a second instance uses the stable scope lock before it can open the selected profile', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mvl-lock-order-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const dest = path.join(root, 'dest');
  fs.mkdirSync(dest);
  const first = mockApp(root);
  locations.configure(first, 'docs', ['--workspace-folder', root]);
  const initial = first.getPath('userData');
  const {next} = locations.select(first, 'profile', dest);
  const second = mockApp(root);
  second.requestSingleInstanceLock = () => { assert.equal(second.getPath('userData'), initial); return false; };
  assert.equal(locations.configure(second, 'docs', ['--workspace-folder', root]), false);
  assert.notEqual(second.getPath('userData'), next.profile);
});
test('each companion uses its own selected profile for storage and copies its export to the real save consumer', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mvl-consumers-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const choice = path.join(root, 'choices');
  fs.mkdirSync(choice);
  for (const role of ['manager', 'docs', 'build']) {
    const launch = () => {
      const app = mockApp(root);
      locations.configure(app, role, ['--workspace-folder', root]);
      return app;
    };
    const first = launch();
    locations.select(first, 'profile', choice);
    locations.select(first, 'save', choice);
    const reopened = launch();
    let browserDownload;
    locations.applyDownloads(reopened, {setDownloadPath: dir => { browserDownload = dir; }, on() {}});
    const appearance = { version: 1, theme: 'dark', reduceMotion: role === 'build' };
    const written = locations.saveAppearance(reopened, 'profile', appearance);
    const exported = locations.saveAppearance(reopened, 'save', appearance);
    await Promise.all(['profile', 'save'].map(kind => locations.settled(reopened, kind)));
    assert.equal(path.dirname(path.dirname(written)), reopened.getPath('userData'));
    assert.equal(path.dirname(path.dirname(exported)), browserDownload);
    assert.deepEqual(JSON.parse(fs.readFileSync(exported)), appearance);
    assert.deepEqual(locations.readAppearance(launch()), appearance);
  }
});

test('native review and chooser cancellation preserve unchanged folders and remembered selections', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mvl-dialog-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const pick = path.join(root, 'choice');
  fs.mkdirSync(pick);
  const app = mockApp(root);
  app.whenReady = async () => {};
  locations.configure(app, 'docs', ['--workspace-folder', root]);
  const calls = new Map();
  let cancelPicker = false;
  let review = 1;
  const dialogs = [];
  const parent = {};
  const desktop = {
    session: {defaultSession:{setDownloadPath() {},on() {}}},
    BrowserWindow: {fromWebContents: () => parent},
    dialog: {
      async showOpenDialog(win, options) {
        assert.equal(win, parent);
        assert.equal(options.defaultPath, locations.state(app).current.save);
        return {canceled: cancelPicker, filePaths: cancelPicker ? [] : [pick]};
      },
      async showMessageBox(win, options) { assert.equal(win, parent); dialogs.push(options); return {response:review}; }
    }
  };
  locations.register({on() {},handle: (key, fn) => calls.set(key, fn)}, app, desktop);
  const select = () => calls.get('locations:choose')({sender: {}}, 'save', 'fresh', 'bi');
  assert.deepEqual(await select(), {canceled:true});
  assert.deepEqual(fs.readdirSync(pick), []);
  assert.match(dialogs[0].detail, /重新啟動後/);
  assert.ok(dialogs[0].detail.includes(pick));
  assert.equal(dialogs[0].cancelId, dialogs[0].defaultId);
  cancelPicker = true;
  assert.deepEqual(await select(), {canceled:true});
  assert.equal(dialogs.length, 1);
  cancelPicker = false; review = 0;
  assert.ok((await select()).selection.next.save.startsWith(pick + path.sep));
});
test('network and device namespace workspace arguments are rejected before probing any share', {skip:process.platform !== 'win32'}, () => {
  const app = mockApp(os.tmpdir());
  for (const folder of [String.raw`\\fixture.invalid\nothing`, String.raw`\\?\C:\fixture`]) {
    assert.throws(() => locations.configure(app, 'docs', ['--workspace-folder', folder]), /local drive folder/);
  }
});
test('each settled appearance is preserved even if the next edit arrives while its history is writing', async t => {
  const { execFileSync } = await import('node:child_process');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mvl-versions-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const app = mockApp(root);
  locations.configure(app, 'docs', ['--workspace-folder', root]);
  const filename = locations.saveAppearance(app, 'profile', {version:1,theme:'dark',reduceMotion:false});
  locations.saveAppearance(app, 'profile', {version:1,theme:'light',reduceMotion:true});
  await locations.settled(app, 'profile');
  const options = {cwd:path.dirname(filename), encoding:'utf8'};
  assert.equal(execFileSync('git', ['rev-list','--count','HEAD'], options).trim(), '2');
  assert.equal(JSON.parse(execFileSync('git', ['show','HEAD~1:appearance.json'], options)).theme,'dark');
  assert.equal(JSON.parse(execFileSync('git', ['show','HEAD:appearance.json'], options)).theme,'light');
});

test('a linked target and a selected parent inside the active profile are rejected without adopting content', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mvl-linked-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const app = mockApp(root);
  locations.configure(app,'docs',['--workspace-folder',root]);
  const original = locations.state(app);
  const candidate = path.join(root,'candidate');
  const alias = path.join(root,'alias');
  fs.mkdirSync(candidate);
  fs.symlinkSync(candidate,alias,process.platform==='win32'?'junction':'dir');
  assert.throws(()=>locations.select(app,'save',alias),/without links/);
  assert.throws(()=>locations.select(app,'save',original.current.profile),/separate folder/);
  assert.deepEqual(fs.readdirSync(candidate),[]);
  assert.deepEqual(locations.state(app),original);
});
test('a replaced active output folder is never adopted or recreated by a later save', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mvl-remount-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const app = mockApp(root);
  locations.configure(app,'build',['--workspace-folder',root]);
  const folder = locations.state(app).current.save;
  fs.renameSync(folder,folder+'.original');
  const value = {version:1,theme:'dark',reduceMotion:false};
  assert.throws(()=>locations.saveAppearance(app,'save',value));
  assert.equal(fs.existsSync(folder),false);
  fs.mkdirSync(folder);
  assert.throws(()=>locations.saveAppearance(app,'save',value));
  assert.deepEqual(fs.readdirSync(folder),[]);
});
test('an unavailable save destination returns to the default only after an explicit recovery choice', t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mvl-recover-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const dest = path.join(root, 'selected');
  fs.mkdirSync(dest);
  const first = mockApp(root);
  locations.configure(first, 'build', ['--workspace-folder',root]);
  const selected = locations.select(first, 'save',dest);
  fs.renameSync(selected.next.save, selected.next.save+'.disconnected');
  const retry = () => locations.configure(mockApp(root),'build',['--workspace-folder',root], ()=>'quit');
  assert.equal(retry(),false);
  const second = mockApp(root);
  locations.configure(second,'build',['--workspace-folder',root], choice => {
    assert.equal(choice.kind,'save');
    assert.equal(choice.folder,dest);
    return 'default';
  });
  assert.equal(locations.state(second).current.save, selected.defaults.save);
  assert.ok(fs.existsSync(selected.next.save+'.disconnected'));
  const third = mockApp(root);
  locations.configure(third,'build',['--workspace-folder',root]);
  assert.equal(locations.state(third).current.save,selected.defaults.save);
});

test('typed account-independent preferences survive a move and roll back when edited after staging', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mvl-profile-typed-'));
  t.after(() => fs.rmSync(root,{recursive:true,force:true}));
  const a = path.join(root,'a'), b = path.join(root,'b');
  fs.mkdirSync(a); fs.mkdirSync(b);
  function launch() {
    const app=mockApp(root);
    locations.configure(app,'docs',['--workspace-folder',root]);
    return app;
  }
  const source=launch();
  const initial={language:'bi',seed:'Teal',sounds:false,takeovers:false,topics:['features','building']};
  locations.savePreferences(source,initial);
  await locations.settled(source,'profile');
  locations.select(source,'profile',a,'move');
  const moved=launch();
  assert.deepEqual(locations.readPreferences(moved),initial);
  locations.select(moved,'profile',b,'copy');
  locations.savePreferences(moved,{sounds:true,language:'yue'});
  await locations.settled(moved,'profile');
  const recovered=launch();
  assert.equal(locations.state(recovered).current.profile,locations.state(moved).current.profile);
  assert.deepEqual(locations.readPreferences(recovered),{...initial,sounds:true,language:'yue'});
  assert.match(locations.state(recovered).notice,/restored/);
  fs.mkdirSync(path.join(root,'Material VM Labs Shared'),{recursive:true});
  fs.writeFileSync(path.join(root,'Material VM Labs Shared','school-mode.json'),'fixture');
  assert.equal(locations.readPreferences(recovered).language,undefined);
  assert.throws(()=>locations.savePreferences(recovered,{seed:'custom-value'}),/Unknown/);
  assert.throws(()=>locations.savePreferences(recovered,{arbitraryText:'sample'}),/Invalid|Unknown/);
  assert.throws(()=>locations.savePreferences(recovered,{topics:['relative/private-name']}),/Invalid/);
  assert.throws(()=>locations.savePreferences(recovered,{workspace:{role:'manager',scope:'a'.repeat(64),open:['settings'],active:'settings'}}),/owner/);
});

test('the two private histories list and restore only their own records and retain prior revisions', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(),'mvl-local-history-'));
  t.after(()=>fs.rmSync(root,{recursive:true,force:true}));
  const app=mockApp(root);
  locations.configure(app,'docs',['--workspace-folder',root]);
  const value=theme=>({version:1,theme,reduceMotion:false});
  for(const kind of ['profile','save']){
    locations.saveAppearance(app,kind,value(kind==='profile'?'dark':'system'));
    locations.saveAppearance(app,kind,value('light'));
    await locations.settled(app,kind);
  }
  const before=await locations.localHistory(app,'profile');
  const saved=await locations.localHistory(app,'save');
  assert.equal(before.length,2); assert.equal(saved.length,2);
  await assert.rejects(locations.restoreRevision(app,'profile',saved[1].id));
  const restored=await locations.restoreRevision(app,'profile',before[1].id);
  assert.equal(restored.theme,'dark');
  const after=await locations.localHistory(app,'profile');
  assert.equal(after.length,3);
  assert.deepEqual(after.slice(1),before);
  assert.deepEqual(await locations.localHistory(app,'save'),saved);
  assert.equal((await locations.restoreRevision(app,'save',saved[1].id)).theme,'system');
  assert.equal((await locations.localHistory(app,'save')).length,3);
});
