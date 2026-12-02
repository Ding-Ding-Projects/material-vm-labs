import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

import { checkCoverage } from '../scripts/check-feature-evidence.mjs';

const load = name => JSON.parse(readFileSync(new URL('../verification/' + name, import.meta.url), 'utf8'));
const contract = load('feature-contract.json');
const observed = load('feature-evidence.json');

test('the maintained contract covers every named product entrypoint and reading route', () => {
  assert.deepEqual(contract.surfaces.map(surface => surface.id), [
    'manager', 'documentation-reader', 'build-companion', 'guest-setup',
    'command-line', 'keyboard-console', 'encrypted-report', 'installer',
    'website-home', 'website-guides', 'website-status', 'website-settings',
    'website-domain', 'website-software', 'website-golden', 'website-downloads',
    'website-changelog', 'website-articles', 'documentation-pdf',
  ]);
  const result = checkCoverage(contract, observed);
  assert.deepEqual(result.errors, []);
  assert.ok(result.pairs >= 80);
  assert.equal(result.gaps.length, observed.rows.filter(row => row.verdict !== 'verified').length);
});

function changedRecord(change, expected) {
  const clone = structuredClone(observed);
  change(clone);
  assert.ok(checkCoverage(contract, clone).errors.some(error => expected.test(error)));
  assert.deepEqual(checkCoverage(contract, observed).errors, []);
}

test('omitting or duplicating an exact pair is detected', () => {
  changedRecord(evidence => evidence.rows.splice(0, 1), /missing pair: manager\/navigate$/);
  changedRecord(evidence => evidence.rows.push(evidence.rows[0]), /duplicate: manager\/navigate$/);
});

test('every required proof slot is independently protected from omission and duplication', () => {
  const proofKinds = new Set(contract.surfaces.flatMap(s => s.requirements.flatMap(r => r.proofs)));
  for (const kind of proofKinds) {
    const index = observed.rows.findIndex(row => row.proofs.some(proof => proof.kind === kind));
    changedRecord(evidence => {
      const row = evidence.rows[index];
      row.proofs = row.proofs.filter(proof => proof.kind !== kind);
    }, new RegExp('missing proof slot: .+/' + kind + '$'));
    changedRecord(evidence => {
      const row = evidence.rows[index];
      row.proofs.push(row.proofs.find(proof => proof.kind === kind));
    }, new RegExp('duplicate: ' + kind + '$'));
  }
});

test('new or renamed task registration cannot be mistaken for the exact entrypoint', () => {
  changedRecord(evidence => evidence.rows[0].proofs.find(p => p.kind === 'registration').exactLine += ' renamed',
    /exact registration line missing/);
  changedRecord(evidence => evidence.rows[0].proofs.find(p => p.kind === 'implementation').sha256 = '0'.repeat(64),
    /stale file hash/);
});

test('an unknown implementation path or unchecked completeness claim is rejected', () => {
  changedRecord(evidence => evidence.rows[0].proofs.find(p => p.kind === 'implementation').file = '../README.md',
    /invalid repository-relative path/);
  changedRecord(evidence => evidence.rows[0].verdict = 'verified', /pending proof concealed/);
});

test('runtime evidence without source and physical review provenance is rejected', () => {
  changedRecord(evidence => Object.assign(evidence.rows[0].proofs.find(p => p.kind === 'built-interaction'),
    { state: 'observed', source: '1'.repeat(40), artifactSha256: '1'.repeat(64) }), /stale revision/);
  changedRecord(evidence => Object.assign(evidence.rows[0].proofs.find(p => p.kind === 'capture'),
    { state: 'observed', source: evidence.source, artifactSha256: '1'.repeat(64), captureSha256: '2'.repeat(64) }),
  /incomplete physical review descriptor/);
});

test('the CLI validates records but strict delivery rejects open gaps', () => {
  const cli = new URL('../scripts/check-feature-evidence.mjs', import.meta.url);
  const run = (...args) => spawnSync(process.execPath, [fileURLToPath(cli), ...args],
    { encoding: 'utf8', timeout: 10_000 });
  assert.equal(run().status, 0);
  const strict = run('--delivery', observed.source);
  assert.equal(strict.status, 1);
  assert.match(strict.stderr, /manager\/navigate/);
});
