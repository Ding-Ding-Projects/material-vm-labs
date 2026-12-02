'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { pathToFileURL } = require('node:url');
const wire = require('../../companion/src/shared/status-report-wire');

const entry = '/opt/material-vm-status/client/status-hub-client.mjs';
const guard = '/opt/material-vm-status/private/guard.mjs';
function protectedFile(file) {
  try {
    for (let item = file; ; item = path.dirname(item)) {
      const st = fs.lstatSync(item);
      if (
        st.isSymbolicLink() ||
        st.uid !== 0 ||
        (st.mode & 0o022) !== 0 ||
        (item === file ? !st.isFile() : !st.isDirectory())
      )
        return false;
      if (item === '/') return true;
    }
  } catch {
    return false;
  }
}
function protectedClient() {
  if (process.platform !== 'linux' || process.getuid() === 0 || !process.env.AGENT_INGEST_TOKEN) return false;
  try {
    const base = new URL(process.env.STATUS_HUB_URL);
    if (
      !['http:', 'https:'].includes(base.protocol) ||
      !['127.0.0.1', '[::1]'].includes(base.hostname) ||
      base.pathname !== '/' ||
      base.username ||
      base.password ||
      base.search ||
      base.hash
    )
      return false;
  } catch {
    return false;
  }
  return [entry, path.join(path.dirname(entry), 'private-emission.mjs'), guard].every(protectedFile);
}
function journal() {
  const dir = '/var/lib/material-vm-status/' + process.getuid();
  const st = fs.lstatSync(dir);
  if (fs.realpathSync(dir) !== dir || !st.isDirectory() || st.uid !== process.getuid() || (st.mode & 0o077) !== 0)
    throw new Error('CONFIGURATION_UNAVAILABLE');
  function file(op) {
    if (!/^[a-f0-9]{64}$/.test(op)) throw new Error('INVALID_REQUEST');
    return path.join(dir, op + '.json');
  }
  return {
    read(op) {
      let fd;
      try {
        fd = fs.openSync(file(op), fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW);
        const s = fs.fstatSync(fd);
        if (!s.isFile() || s.uid !== process.getuid() || (s.mode & 0o077) !== 0 || s.size > 1024)
          throw new Error('INVALID_JOURNAL');
        return JSON.parse(fs.readFileSync(fd, 'utf8'));
      } catch (e) {
        if (e.code === 'ENOENT') return null;
        throw e;
      } finally {
        if (fd !== undefined) fs.closeSync(fd);
      }
    },
    claim(op) {
      try {
        fs.writeFileSync(file(op), JSON.stringify({ state: 'unknown' }), { flag: 'wx', mode: 0o600, flush: true });
        return true;
      } catch (e) {
        if (e.code === 'EEXIST') return false;
        throw e;
      }
    },
    save(op, value) {
      const output = file(op),
        tmp = output + '.' + randomUUID();
      fs.writeFileSync(tmp, JSON.stringify(value), { flag: 'wx', mode: 0o600, flush: true });
      fs.renameSync(tmp, output);
    },
  };
}
function accepted(result, expected) {
  const observed = result?.data?.session || result?.data;
  if (
    result?.ok !== true ||
    result.coalesced ||
    !observed ||
    observed.id !== expected.sessionId ||
    observed.repository !== wire.product ||
    observed.summary !== expected.summary ||
    observed.verifiedBaseline !== expected.source ||
    !wire.iso(observed.updatedAt) ||
    !Array.isArray(observed.evidence)
  )
    return null;
  const e = observed.evidence.find(
    (item) =>
      item?.id === expected.evidence.id &&
      item.url === expected.evidence.url &&
      item.label === expected.evidence.label &&
      item.state === expected.evidence.state,
  );
  return e ? { state: 'acknowledged', at: observed.updatedAt, receipt: observed.id } : null;
}
async function handle(input, { available, records, client }) {
  const f = wire.request(input);
  const reply = (value) => ({
    v: 1,
    nonce: f.nonce,
    ...(f.operation ? { operation: f.operation } : {}),
    ...value,
  });
  if (f.action === 'hello') return reply({ state: available() ? 'ready' : 'client-unavailable' });
  const saved = records.read(f.operation);
  if (saved) return reply(saved);
  if (f.action === 'read') return reply({ state: 'not-sent' });
  if (!available()) return reply({ state: 'client-unavailable' });
  const sessionId = 'mvl-' + randomUUID(),
    row = f.row;
  const summary =
    'Public ' + row.kind + ' ' + row.id + ' ' + row.state + ' at ' + row.updatedAt + '. Operation ' + f.operation;
  const evidence = {
    id: 'record-' + f.operation.slice(0, 48),
    label: row.kind + ' ' + row.id + ' ' + row.state,
    url: wire.link(row),
    state:
      row.state === 'failed'
        ? 'failed'
        : ['succeeded', 'published'].includes(row.state)
          ? 'verified'
          : row.state === 'running'
            ? 'running'
            : 'pending',
  };
  let api;
  try {
    api = await client(sessionId);
  } catch {
    return reply({ state: 'client-unavailable' });
  }
  try {
    if (api.degraded) return reply({ state: 'client-unavailable' });
    if (!records.claim(f.operation)) return reply(records.read(f.operation) || { state: 'unknown' });
    let outcome;
    try {
      const result = await api.update({
        title: 'Material VM Labs public evidence',
        repository: wire.product,
        status: 'waiting',
        summary,
        verifiedBaseline: row.source,
        evidence: [evidence],
      });
      outcome = accepted(result, { sessionId, summary, source: row.source, evidence }) || {
        state: result?.ok === true && !result.coalesced ? 'sent-unverified' : 'unknown',
      };
    } catch {
      outcome = { state: 'unknown' };
    }
    records.save(f.operation, outcome);
    return reply(records.read(f.operation) || { state: 'unknown' });
  } finally {
    api.close();
  }
}
async function run() {
  const pieces = [];
  let length = 0;
  const deadline = setTimeout(() => process.stdin.destroy(new Error('INPUT_TIMEOUT')), 10000);
  deadline.unref();
  try {
    for await (const chunk of process.stdin) {
      length += chunk.length;
      if (length > 2048) throw new Error('INVALID_REQUEST');
      pieces.push(chunk);
    }
  } finally {
    clearTimeout(deadline);
  }
  const frame = wire.request(JSON.parse(Buffer.concat(pieces).toString('utf8')));
  if (!protectedClient()) {
    process.stdout.write(
      JSON.stringify({
        v: 1,
        nonce: frame.nonce,
        ...(frame.operation ? { operation: frame.operation } : {}),
        state: 'client-unavailable',
      }) + '\n',
    );
    return;
  }
  const records = journal();
  process.env.STATUS_HUB_PRIVATE_EMISSION_GUARD = guard;
  const sdk = await import(pathToFileURL(entry).href);
  const available = () => typeof sdk.StatusHubClient === 'function';
  const result = await handle(frame, {
    available,
    records,
    client: async (sessionId) =>
      new sdk.StatusHubClient({
        sessionId,
        baseUrl: process.env.STATUS_HUB_URL,
        heartbeatMs: 0,
        exitHooks: false,
        maxSendAttempts: 1,
        coalesceMs: 0,
      }),
  });
  process.stdout.write(JSON.stringify(result) + '\n');
}
if (require.main === module)
  run().catch(() => {
    process.exitCode = 1;
  });
module.exports = { handle, accepted };
