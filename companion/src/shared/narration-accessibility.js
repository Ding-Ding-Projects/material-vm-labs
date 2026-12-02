'use strict';
const { app, BrowserWindow, ipcMain } = require('electron');

ipcMain.handle('speech:accessibility-active', () => app.accessibilitySupportEnabled);
app.on('accessibility-support-changed', (_event, active) => {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.webContents.isDestroyed()) win.webContents.send('speech:accessibility-changed', active);
  }
});
