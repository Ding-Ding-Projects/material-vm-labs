'use strict';
const model = require('../../renderer/shared/public-status-model');
function register(ipcMain) {
  const fs = require('node:fs'), path = require('node:path');
  ipcMain.handle('public-status:read', () => {
    const file = path.join(__dirname, '../../generated/public-status.json');
    const json = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, 'utf8')) : require('./public-status-baseline.json');
    return model.snapshot(json.sourceRevision, json);
  });
}
module.exports = {...model, register};
