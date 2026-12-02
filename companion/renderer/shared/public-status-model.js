'use strict';
(() => {
  const repository = 'Ding-Ding-Projects/material-vm-labs';
  const revision = (value) => typeof value === 'string' && /^[a-f0-9]{40}$/.test(value);
  const timestamp = (value) =>
    typeof value === 'string' &&
    /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/.test(value) &&
    Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString() === value.replace(/(\d\d:\d\d:\d\d)Z$/, '$1.000Z');
  const buildStates = new Set(['running', 'queued', 'succeeded', 'failed', 'cancelled', 'skipped', 'unknown']);
  const tag = (value) => typeof value === 'string' && /^v[0-9][A-Za-z0-9._-]{0,100}$/.test(value);
  function cleanRecord(row) {
    if (!row || !revision(row.source) || !timestamp(row.updatedAt) || !timestamp(row.observedAt)) return null;
    if (row.kind === 'build') {
      if (typeof row.id !== 'string' || !/^[1-9][0-9]{0,19}$/.test(row.id) || !buildStates.has(row.state))
        return null;
    } else if (row.kind !== 'release' || !tag(row.id) || row.state !== 'published') return null;
    const { kind, id, state, source, updatedAt, observedAt } = row;
    return {
      kind,
      id,
      state,
      source,
      updatedAt,
      observedAt,
      ...(kind === 'build' && timestamp(row.startedAt) ? { startedAt: row.startedAt } : {}),
    };
  }
  function snapshot(sourceRevision, input) {
    const records = [];
    for (const kind of ['build', 'release']) {
      const row =
        input?.version === 1 &&
        Array.isArray(input.records) &&
        cleanRecord(input.records.find((item) => item?.kind === kind));
      if (row) records.push(row);
    }
    const availability = {};
    for (const kind of ['build', 'release'])
      availability[kind] = ['observed', 'unavailable'].includes(input?.availability?.[kind])
        ? input.availability[kind]
        : 'baseline';
    return { version: 1, sourceRevision: revision(sourceRevision) ? sourceRevision : null, availability, records };
  }
  const model = { repository, revision, timestamp, tag, cleanRecord, snapshot };
  if (typeof module !== 'undefined' && module.exports) module.exports = model;
  else window.MVLPublicStatusModel = model;
})();
