'use strict';
const model = require('../../renderer/shared/public-status-model');
function readSnapshot() {
  const fs = require('node:fs'),
    path = require('node:path');
  const file = path.join(__dirname, '../../generated/public-status.json');
  const json = fs.existsSync(file)
    ? JSON.parse(fs.readFileSync(file, 'utf8'))
    : require('./public-status-baseline.json');
  return model.snapshot(json.sourceRevision, json);
}
function register(ipcMain) {
  ipcMain.handle('public-status:read', readSnapshot);
}
module.exports = { ...model, readSnapshot, register };
