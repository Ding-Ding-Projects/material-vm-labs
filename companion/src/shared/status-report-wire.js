'use strict';
const { createHash } = require('node:crypto');
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const digest = (value) => createHash('sha256').update(value).digest('hex');
const product = 'Ding-Ding-Projects/material-vm-labs';
const iso = (value) =>
  typeof value === 'string' &&
  /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(value) &&
  Number.isFinite(Date.parse(value));

function report(row) {
  if (!row || typeof row.source !== 'string' || !/^[a-f0-9]{40}$/.test(row.source) || !iso(row.updatedAt))
    return null;
  if (row.kind === 'build') {
    if (
      typeof row.id !== 'string' ||
      !/^[1-9][0-9]{0,19}$/.test(row.id) ||
      !['queued', 'running', 'succeeded', 'failed', 'cancelled', 'skipped', 'unknown'].includes(row.state)
    )
      return null;
  } else if (
    row.kind !== 'release' ||
    typeof row.id !== 'string' ||
    !/^v[0-9][A-Za-z0-9._-]{0,100}$/.test(row.id) ||
    row.state !== 'published'
  )
    return null;
  return { kind: row.kind, id: row.id, state: row.state, source: row.source, updatedAt: row.updatedAt };
}
const operation = (row) => digest(JSON.stringify(report(row)));
const link = (row) =>
  'https://github.com/' + product + (row.kind === 'build' ? '/actions/runs/' : '/releases/tag/') + row.id;
function request(frame) {
  if (!frame || frame.v !== 1 || typeof frame.nonce !== 'string' || !UUID.test(frame.nonce))
    throw new Error('INVALID_REQUEST');
  const keys = Object.keys(frame).sort().join(',');
  if (frame.action === 'hello' && keys === 'action,nonce,v') return frame;
  if (
    frame.action === 'read' &&
    keys === 'action,nonce,operation,v' &&
    typeof frame.operation === 'string' &&
    /^[a-f0-9]{64}$/.test(frame.operation)
  )
    return frame;
  if (frame.action !== 'send' || keys !== 'action,nonce,operation,row,v') throw new Error('INVALID_REQUEST');
  const row = report(frame.row);
  if (!row || Object.keys(frame.row).length !== 5 || frame.operation !== operation(row))
    throw new Error('INVALID_REQUEST');
  return { ...frame, row };
}
module.exports = { product, iso, report, operation, link, request };
