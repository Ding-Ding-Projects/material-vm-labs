'use strict';
const path = require('node:path');
const { fileURLToPath } = require('node:url');
const { randomUUID } = require('node:crypto');
const wire = require('./status-report-wire');
const ssh = require('./status-report-ssh');
const { readSnapshot } = require('./public-status');
const states = new Set(['ready', 'client-unavailable', 'not-sent', 'acknowledged', 'sent-unverified', 'unknown']);
function controller({ profiles = ssh.destinations, transport = ssh.exchange, snapshot = readSnapshot } = {}) {
  let target = null,
    review = null,
    busy = false,
    opted = false;
  function available() {
    return profiles().map(({ id, fingerprint }) => ({ id, fingerprint }));
  }
  async function exchange(selected, action, prepared) {
    const live = profiles().find((profile) => profile.id === selected.id);
    if (
      !live ||
      ['fingerprint', 'host', 'port', 'user', 'alias', 'knownHosts'].some((key) => live[key] !== selected[key])
    ) {
      throw new Error('DESTINATION_CHANGED');
    }
    const frame = { v: 1, nonce: randomUUID(), action };
    if (prepared) {
      frame.operation = prepared.operation;
      if (action === 'send') frame.row = prepared.row;
    }
    const answer = await transport(selected, wire.request(frame));
    if (
      answer?.v !== 1 ||
      answer.nonce !== frame.nonce ||
      answer.operation !== frame.operation ||
      !states.has(answer.state)
    )
      throw new Error('INVALID_RESPONSE');
    if (action === 'hello' && !['ready', 'client-unavailable'].includes(answer.state))
      throw new Error('INVALID_RESPONSE');
    if (action !== 'hello' && answer.state === 'ready') throw new Error('INVALID_RESPONSE');
    if (action === 'send' && answer.state === 'not-sent') throw new Error('INVALID_RESPONSE');
    if (answer.state === 'acknowledged') {
      if (
        typeof answer.receipt !== 'string' ||
        !/^mvl-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(answer.receipt) ||
        !wire.iso(answer.at)
      )
        throw new Error('INVALID_RESPONSE');
      return { state: answer.state, receipt: answer.receipt, at: answer.at };
    }
    return { state: answer.state };
  }
  return {
    close() {
      opted = false;
      target = null;
      review = null;
    },
    list() {
      return { opted, connected: target?.id || null, profiles: available() };
    },
    optIn(enabled) {
      if (typeof enabled !== 'boolean' || busy) return { state: 'busy' };
      opted = enabled;
      target = null;
      review = null;
      return { state: 'disconnected' };
    },
    disconnect() {
      if (busy) return { state: 'busy' };
      target = null;
      review = null;
      return { state: 'disconnected' };
    },
    async connect(id) {
      if (!opted || busy || typeof id !== 'string') return { state: 'disconnected' };
      target = null;
      review = null;
      const selected = profiles().find((p) => p.id === id);
      if (!selected) return { state: 'configuration-unavailable' };
      busy = true;
      try {
        const result = await exchange(selected, 'hello');
        if (result.state === 'ready') target = selected;
        return result;
      } catch {
        return { state: 'connection-failed' };
      } finally {
        busy = false;
      }
    },
    prepare(kind) {
      if (!target || !opted || busy) return { state: 'disconnected' };
      const row = wire.report(snapshot().records.find((r) => r.kind === kind));
      if (!row) return { state: 'no-record' };
      review = {
        row,
        operation: wire.operation(row),
        ticket: randomUUID(),
        expires: Date.now() + 120000,
        canSend: true,
      };
      return {
        state: 'review',
        ticket: review.ticket,
        row,
        destination: target.id,
        operation: review.operation,
        link: wire.link(row),
      };
    },
    async check(ticket) {
      if (!target || busy || !review || ticket !== review.ticket) return { state: 'review-required' };
      busy = true;
      try {
        return await exchange(target, 'read', review);
      } catch {
        return { state: 'readback-unavailable' };
      } finally {
        busy = false;
      }
    },
    async send(ticket) {
      const r = review;
      if (!opted || !target || busy || !r?.canSend || r.ticket !== ticket || Date.now() > r.expires)
        return { state: 'review-required' };
      const selected = target;
      r.canSend = false;
      busy = true;
      try {
        let prior;
        try {
          prior = await exchange(selected, 'read', r);
        } catch {
          return { state: 'readback-unavailable' };
        }
        if (!opted || target !== selected) return { state: 'disconnected' };
        if (prior.state !== 'not-sent') return prior;
        return await exchange(selected, 'send', r);
      } catch {
        return { state: 'unknown' };
      } finally {
        busy = false;
      }
    },
  };
}
function register(ipcMain) {
  const owners = new WeakMap();
  const permitted = new Set(
    ['manager', 'docs', 'build'].map((role) =>
      path.resolve(__dirname, '../../renderer', role, 'index.html').toLowerCase(),
    ),
  );
  function owner(e) {
    let trusted = false;
    try {
      trusted =
        e.senderFrame === e.sender.mainFrame &&
        permitted.has(path.resolve(fileURLToPath(e.senderFrame.url)).toLowerCase());
    } catch {}
    if (!trusted) throw new Error('Untrusted reporting surface');
    if (!owners.has(e.sender)) {
      const state = controller(),
        sender = e.sender;
      const clear = () => {
        state.close();
        owners.delete(sender);
        sender.removeListener('did-navigate', clear);
        sender.removeListener('destroyed', clear);
      };
      sender.once('did-navigate', clear);
      sender.once('destroyed', clear);
      owners.set(sender, state);
    }
    return owners.get(e.sender);
  }
  for (const method of ['list', 'optIn', 'connect', 'disconnect', 'prepare', 'check', 'send']) {
    ipcMain.handle('status-report:' + method, (e, arg) => owner(e)[method](arg));
  }
}
module.exports = { controller, register };
