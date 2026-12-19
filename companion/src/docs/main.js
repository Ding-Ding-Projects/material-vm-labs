'use strict';
// documentation site reader: Electron main process (the standalone Docs exe). Everything is bundled, no network is ever used.
const { app, BrowserWindow, shell, ipcMain } = require('electron');
const locations = require('../shared/data-locations');
const primaryInstance = locations.configure(app, 'docs', process.argv.slice(1), locations.nativeRecovery);
if (primaryInstance) locations.register(ipcMain, app);
const path = require('node:path');
const { root } = require('../shared/repo');
const { registerDocs } = require('../shared/docs-ipc');
const dimsum = require('../shared/dimsum-ipc');
const fs = require('node:fs');
const articles = require('./article-source');

// The source checkout is looked up only when someone asks to open an article's source, because
// finding it may unpack the embedded source copy.
let checkout = null;
const checkoutDir = () => { if (!checkout) checkout = require('../shared/repo').locate(app); return checkout.dir || null; };
let knownIds = null;
function articleIds() {
  if (!knownIds) {
    try { knownIds = new Set(JSON.parse(fs.readFileSync(path.join(root, 'generated', 'docs.json'), 'utf8')).docs.map((d) => d.id)); }
    catch { knownIds = new Set(); }
  }
  return knownIds;
}
function registerReach() {
  // Extensions, the external editor and update checks: the same main-process modules as the manager.
  require('../shared/extensions-ipc').register(ipcMain, app);
  require('../shared/editor-ipc').register(ipcMain, app, { roots: () => (checkout && checkout.dir ? [checkout.dir] : []) });
  require('../shared/updates-ipc').register(ipcMain, app, { busy: () => 0 });
  // The article's Markdown file in the source checkout, from its bundled id only.
  ipcMain.removeHandler('docs:source');
  ipcMain.handle('docs:source', (_e, id) => {
    const c = articles.checkArticleId(id, articleIds()); if (!c.ok) return c;
    const dir = checkoutDir();
    if (!dir) return { ok: false, error: 'No source checkout is available: ' + (checkout.error || 'none was found') };
    return Object.assign(articles.resolveSource(dir, id), { note: checkout.note });
  });
}

function createWindow() {
  registerDocs(app);
  registerReach();
  const win = new BrowserWindow({
    width: 1240, height: 820, minWidth: 340, minHeight: 480, title: 'Material VM Labs Docs', autoHideMenuBar: true, backgroundColor: '#141316', titleBarStyle: 'hidden', titleBarOverlay: { color: '#00000000', symbolColor: '#CAC4CF', height: 32 }, 
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true }
  });
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:\/\//i.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith('file:')) { e.preventDefault(); if (/^https?:\/\//i.test(url)) shell.openExternal(url); } });
  win.loadFile(path.join(root, 'renderer', 'docs', 'index.html'));
}

if (!primaryInstance) {
  app.quit();
} else {
  app.whenReady().then(() => {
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
