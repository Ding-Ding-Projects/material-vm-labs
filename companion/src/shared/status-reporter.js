'use strict';

const { randomUUID } = require('node:crypto');
const { isAbsolute } = require('node:path');
const { pathToFileURL } = require('node:url');

const repository = 'Ding-Ding-Projects/material-vm-labs';

function createReporter({ surface, version, providerPath, loadProvider = (url) => import(url) }) {
  let client;
  let state = providerPath ? 'connecting' : 'disabled';
  let latest = 'idle';
  let active = 0;
  let task = Promise.resolve();
  const sessionId = 'material-vm-labs-' + randomUUID();

  function enqueue(work) {
    task = task.then(work).catch(() => { state = 'unavailable'; });
    return task;
  }

  function captureConnection() {
    const current = client.status();
    state = current.degraded || current.lastError || !current.lastSuccessAt ? 'unavailable' : 'connected';
  }

  if (providerPath) {
    enqueue(async () => {
      if (!isAbsolute(providerPath)) throw new Error('The integration requires an absolute provider path.');
      const provider = await loadProvider(pathToFileURL(providerPath).href);
      client = await provider.createClient({
        sessionId,
        title: 'Material VM Labs ' + surface,
        repository,
        branch: 'main',
        summary: 'Companion version ' + version + ' started.',
        exitHooks: false
      });
      captureConnection();
    });
  }

  function checkpoint(outcome, summary) {
    latest = outcome;
    if (!providerPath) return;
    const status = active ? 'running' : 'waiting';
    enqueue(async () => {
      if (!client) return;
      await client.pollAtCheckpoint({ status, summary });
      captureConnection();
    });
  }

  async function observe(kind, operation, classify) {
    active++;
    checkpoint('running', kind + ' started.');
    let outcome = 'failed';
    try {
      const result = await operation();
      outcome = classify(result);
      return result;
    } finally {
      active--;
      checkpoint(outcome, kind + ' finished with outcome ' + outcome + '.');
    }
  }

  function finish() {
    return enqueue(async () => {
      if (client) await client.finish('waiting');
    });
  }

  function snapshot() {
    return { state, latest: active ? 'running' : latest };
  }

  return { observe, finish, snapshot };
}

module.exports = { createReporter, repository };
