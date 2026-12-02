import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { once, EventEmitter } from 'node:events';
import ipc from '../companion/src/shared/ollama-ipc.js';

test('model pulls distinguish success, premature EOF, server errors and owner cancellation', { timeout: 10000 }, async (t) => {
  let respond;
  const server = http.createServer((req, res) => {
    assert.equal(req.url, '/api/pull');
    req.resume();
    respond(res);
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => { server.closeAllConnections(); server.close(); });
  const original = http.request;
  t.mock.method(http, 'request', (opts, callback) => {
    assert.equal(opts.host, '127.0.0.1');
    assert.equal(opts.port, 11434);
    return original({ ...opts, port: server.address().port }, callback);
  });
  const handlers = new Map();
  ipc.register({ removeHandler() {}, handle(key, fn) { handlers.set(key, fn); } });
  const events = new EventEmitter();
  const sender = { isDestroyed: () => false, send(channel, data) { events.emit(data.type, data); } };
  async function start() { return handlers.get('ollama:pull')({ sender }, 'fixture:model'); }
  for (const [body, expected] of [
    ['{"status":"success"}', 'done'],
    ['{"status":"downloading"}\n', 'error'],
    ['{"error":"fixture error"}\n', 'error'],
    ['invalid JSON\n', 'error'],
  ]) {
    respond = (res) => res.end(body);
    const finished = once(events, expected);
    const { id } = await start();
    const [result] = await finished;
    assert.equal(result.id, id);
  }
  respond = (res) => res.write('{"status":"downloading"}\n');
  const progress = once(events, 'progress');
  const { id } = await start();
  await progress;
  const cancel = handlers.get('ollama:cancel');
  assert.equal((await cancel({ sender: {} }, id)).found, false);
  const stopped = once(events, 'cancelled');
  assert.equal((await cancel({ sender }, id)).found, true);
  assert.equal((await stopped)[0].id, id);
});
