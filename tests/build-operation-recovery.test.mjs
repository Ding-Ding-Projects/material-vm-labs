import assert from 'node:assert/strict';
import test from 'node:test';
import { EventEmitter } from 'node:events';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

test('failed cancellation preserves an active build and a failed build can be retried', async () => {
  const handlers = new Map(), events = [];
  let child, killStatus = 1, spawnError = false;
  const modules = {
    electron: { ipcMain: { handle: (key, fn) => handlers.set(key, fn) } },
    'node:path': path, 'node:fs': {},
    './repo': { locate: () => ({ dir: 'fixture' }) },
    'node:child_process': {
      spawnSync: () => ({ status: killStatus }),
      spawn() {
        if (spawnError) throw new Error('fixture launch refused');
        child = Object.assign(new EventEmitter(), { pid: 10, stdout: new EventEmitter(), stderr: new EventEmitter() });
        return child;
      }
    }
  };
  const module = { exports: {} };
  vm.runInNewContext(readFileSync(new URL('../companion/src/shared/build-ipc.js', import.meta.url), 'utf8'),
    { require: id => modules[id], module, process: { env: {} } });
  module.exports.registerBuild({}, () => ({ isDestroyed: () => false, webContents: { send: (channel, value) => events.push([channel, value]) } }));
  const start = () => handlers.get('build:start')(null, 'build');
  const cancel = () => handlers.get('build:cancel')();
  const first = start();
  assert.equal((await start()).ok, false);
  child.stdout.emit('data', Buffer.from('stage one\n'));
  assert.equal(events.at(-1)[1].text, 'stage one');
  assert.equal(cancel(), false);
  child.emit('close', 2);
  assert.equal((await first).state, 'failed');
  spawnError = true;
  assert.equal((await start()).message, 'fixture launch refused');
  spawnError = false;
  const second = start();
  killStatus = 0;
  assert.equal(cancel(), true);
  child.emit('close', 1);
  assert.equal((await second).state, 'cancelled');
  const third = start();
  child.emit('close', 0);
  assert.equal((await third).state, 'succeeded');
});
