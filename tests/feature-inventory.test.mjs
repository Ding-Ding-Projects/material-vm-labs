import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { inspectInventory } from '../scripts/check-feature-inventory.mjs';

const original = JSON.parse(fs.readFileSync(new URL('../docs/feature-inventory.json', import.meta.url), 'utf8'));

test('all reviewed feature identities and scopes exist once, with no verified delivery claims', () => {
  const { errors, rows } = inspectInventory(original);
  assert.deepEqual(errors, []);
  assert.equal(new Set(rows.map(({ id }) => id)).size, 128);
  assert.ok(rows.some(({ status }) => status === 'unassessed'));
  assert.ok(rows.every(({ status }) => status !== 'verified'));
});

test('a missing entry, replacement entry or missing audience fails coverage', () => {
  for (const mutate of [
    (features) => features.pop(),
    (features) => { features[0].id = 'replacement'; },
    (features) => { features.find(({ id }) => id === 'language').audiences.pop(); },
    (features) => features.push({ ...features[0] }),
  ]) {
    const altered = structuredClone(original);
    mutate(altered.features);
    assert.ok(inspectInventory(altered).errors.length);
  }
});

test('contradictory exclusions, claimed delivery and missing evidence paths fail validation', () => {
  for (const mutate of [
    (row) => { row.exclude = { condition: 'desktop', reason: 'A required feature was skipped.' }; },
    (row) => { row.status = 'verified'; },
    (row) => { row.evidence.manager.implementation[0] = 'missing-file.js'; },
    (row) => { row.evidence.manager.localization[0] = '../private-file'; },
    (row) => { row.evidence['browser-extension'] = row.evidence.manager; },
  ]) {
    const altered = structuredClone(original);
    mutate(altered.features.find(({ id }) => id === 'language'));
    assert.ok(inspectInventory(altered).errors.length);
  }
  assert.deepEqual(inspectInventory(original).errors, []);
});
