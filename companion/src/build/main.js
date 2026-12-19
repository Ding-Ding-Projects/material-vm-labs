'use strict';
// lab machine build GUI: Electron main process (the standalone Build exe).
const { app, BrowserWindow, ipcMain } = require('electron');
const locations = require('../shared/data-locations');
const primaryInstance = locations.configure(app, 'build', process.argv.slice(1), locations.nativeRecovery);
if (primaryInstance) locations.register(ipcMain, app);
const path = require('node:path');
const { root } = require('../shared/repo');
const { registerBuild } = require('../shared/build-ipc');
const dimsum = require('../shared/dimsum-ipc');
const { registerDocs } = require('../shared/docs-ipc');

let win = null;
let builder = null;
let logs = null;
function createWindow() {
  logs = require('./build-log').createLogTap(path.join(app.getPath('userData'), 'build-logs'));
  builder = registerBuild(app, () => logs.wrap(win));
  // Extensions, the external editor and update checks: the same main-process modules as the manager.
  require('../shared/extensions-ipc').register(ipcMain, app);
  require('../shared/editor-ipc').register(ipcMain, app, { roots: () => [logs.dir, builder.getRepoDir()] });
  require('../shared/updates-ipc').register(ipcMain, app, { busy: () => (builder.isRunning() ? 1 : 0), quit: () => { builder.cancel(); app.quit(); } });
  // Recent build logs, newest first. Takes no argument; every path in the answer was written by build-log.js.
  ipcMain.removeHandler('build:logs');
  ipcMain.handle('build:logs', () => ({ dir: logs.dir, logs: logs.list() }));
  win = new BrowserWindow({
    width: 1100, height: 760, minWidth: 360, minHeight: 520, title: 'Material VM Labs Build', autoHideMenuBar: true, backgroundColor: '#141316', titleBarStyle: 'hidden', titleBarOverlay: { color: '#00000000', symbolColor: '#CAC4CF', height: 32 }, 
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true }
  });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith('file:')) e.preventDefault(); });
  win.loadFile(path.join(root, 'renderer', 'build', 'index.html'));
  win.on('closed', () => { win = null; });
}

if (!primaryInstance) {
  app.quit();
} else {
  app.whenReady().then(() => {
    registerDocs(app);
    dimsum.register(ipcMain, app);
    require('../shared/safety-ipc').register(ipcMain, app);
    require('../shared/status-report-ipc').register(ipcMain);
    require('../shared/public-status').register(ipcMain);
    require('../shared/housekeeping').register(ipcMain, app);
    require('../shared/personal-ipc').register(ipcMain, app);
    require('../shared/base64-ipc').register(ipcMain, app);
    require('../shared/ollama-ipc').register(ipcMain, app);
    require('../shared/settings-sources-ipc').register(ipcMain, app); require('../shared/api-ipc').register(ipcMain, app); require('../shared/installer-studio-ipc').register(ipcMain, app); require('../shared/public-builder-ipc').register(ipcMain, app); require('../shared/web-builder-ipc').register(ipcMain, app); require('../shared/pathdrop-ipc').register(ipcMain); require('../shared/remote-pack-ipc').register(ipcMain, app);
    require('../shared/minecraft-ipc').register(ipcMain, app);
    require('../shared/vdisk-ipc').register(ipcMain, app);
  }).then(createWindow);
}
app.on('window-all-closed', () => app.quit());
