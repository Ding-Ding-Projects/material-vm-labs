'use strict';

const { app, ipcMain } = require('electron');
const { createReporter } = require('./status-reporter');

function registerStatusHub(surface) {
  const providerPath = process.env.MVL_STATUS_HUB_PROVIDER;
  const reporter = createReporter({ surface, version: app.getVersion(), providerPath });
  ipcMain.handle('mvl-status:snapshot', (event) => {
    if (!event.senderFrame || event.senderFrame !== event.sender.mainFrame || !event.senderFrame.url.startsWith('file:')) return null;
    return reporter.snapshot();
  });

  if (providerPath) {
    app.once('will-quit', (event) => {
      event.preventDefault();
      let timer;
      Promise.race([
        reporter.finish(),
        new Promise((resolve) => { timer = setTimeout(resolve, 1800); })
      ]).finally(() => {
        clearTimeout(timer);
        app.quit();
      });
    });
  }
  return reporter;
}

module.exports = { registerStatusHub };
