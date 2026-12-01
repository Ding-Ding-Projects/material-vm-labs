// The desktop form of one build report: it shows the bundled page and nothing else.
const { app, BrowserWindow, shell, Menu } = require('electron');
const path = require('path');
const page = path.join(__dirname, 'site', 'index.html');
app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  const win = new BrowserWindow({ width: 1320, height: 900, minWidth: 360, minHeight: 480, title: 'Golden build report', backgroundColor: '#101418', webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false } });
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https:\/\//i.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith('file:')) { e.preventDefault(); if (/^https:\/\//i.test(url)) shell.openExternal(url); } });
  win.loadFile(page);
});
app.on('window-all-closed', () => app.quit());
