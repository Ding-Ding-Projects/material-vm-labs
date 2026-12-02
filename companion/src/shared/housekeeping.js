'use strict';

const fs = require('node:fs');
const path = require('node:path');
const HOURS = 3600000;
const defaults = { enabled: true, hours: 3, quietStart: '', quietEnd: '', doNotDisturb: false };

function openStore(file, clock = Date.now) {
  const { DatabaseSync } = require('node:sqlite');
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA busy_timeout=1000; CREATE TABLE IF NOT EXISTS reminder (id INTEGER PRIMARY KEY CHECK(id=1), state TEXT NOT NULL)');
  db.prepare('INSERT OR IGNORE INTO reminder VALUES (1, ?)').run(JSON.stringify({
    ...defaults, firstUse: clock(), lastDelivery: 0, snoozeUntil: 0
  }));
  function update(action, value) {
    db.exec('BEGIN IMMEDIATE');
    try {
      const previous = db.prepare('SELECT state FROM reminder WHERE id=1').get().state;
      const state = JSON.parse(previous);
      const now = clock();
      const interval = state.hours * HOURS;
      let delivered = false;
      if (action === 'claim') {
        const date = new Date(now);
        const time = [date.getHours(), date.getMinutes()].map(n => String(n).padStart(2, '0')).join(':');
        const { quietStart: from, quietEnd: to } = state;
        const quiet = from && to && (from < to ? time >= from && time < to : time >= from || time < to);
        if (state.enabled && now >= Math.max(state.firstUse + interval, state.lastDelivery + interval, state.snoozeUntil)) {
          if (quiet || state.doNotDisturb || value === 'quiet') state.snoozeUntil = now + interval;
          else if (value === 'ready') { state.lastDelivery = now; delivered = true; }
        }
      } else if (action === 'snooze') state.snoozeUntil = now + interval;
      else if (action === 'reset') Object.assign(state, defaults);
      else if (action === 'enabled' || action === 'doNotDisturb') {
        if (typeof value !== 'boolean') throw new TypeError('Expected a switch value');
        state[action] = value;
      } else if (action === 'hours') {
        if (![3, 6, 12, 24].includes(value)) throw new RangeError('Unsupported interval');
        state.hours = value;
      } else if (action === 'quietStart' || action === 'quietEnd') {
        if (typeof value !== 'string' || !/^(?:|(?:[01]\d|2[0-3]):[0-5]\d)$/.test(value)) throw new RangeError('Invalid quiet time');
        state[action] = value;
      } else if (action !== 'read') throw new TypeError('Unknown reminder action');
      const serialized = JSON.stringify(state);
      if (serialized !== previous) db.prepare('UPDATE reminder SET state=? WHERE id=1').run(serialized);
      db.exec('COMMIT');
      return { ...state, delivered };
    } catch (err) { db.exec('ROLLBACK'); throw err; }
  }
  return { update, close: () => db.close() };
}

function register(ipcMain, app) {
  let store;
  ipcMain.handle('housekeeping:update', async (event, action, value) => {
    if (!store) store = openStore(path.join(app.getPath('appData'), 'Material VM Labs Shared', 'reminders.sqlite'));
    if (action === 'claim' && value === 'ready') {
      const win = require('electron').BrowserWindow.fromWebContents(event.sender);
      const state = store.update('read');
      const interval = state.hours * HOURS;
      const due = state.enabled && Date.now() >= Math.max(state.firstUse + interval, state.lastDelivery + interval, state.snoozeUntil);
      if (due && win?.isFocused() && !win.isFullScreen()) value = await require('./notification-availability').available();
      if (!win || win.isDestroyed() || !win.isFocused() || win.isFullScreen()) value = 'busy';
    }
    return store.update(action, value);
  });
  app.once('will-quit', () => store?.close());
}
module.exports = { register, openStore };

