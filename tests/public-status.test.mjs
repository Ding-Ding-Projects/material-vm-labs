import test from 'node:test';
import assert from 'node:assert/strict';
import { collect, publicSnapshot } from '../scripts/public-status.mjs';
import model from '../companion/src/shared/public-status.js';
const sha = 'a'.repeat(40),
  observed = '2026-12-02T12:00:00Z';

test('collection binds real public links to the run and the peeled release commit', () => {
  const input = (route) => {
    if (route.includes('/actions/'))
      return {
        workflow_runs: [
          {
            id: 5,
            head_branch: 'main',
            repository: { full_name: model.repository },
            status: 'completed',
            conclusion: 'failure',
            head_sha: sha,
            updated_at: observed,
            actor: { name: 'private' },
          },
        ],
      };
    if (route.endsWith('/latest'))
      return { draft: false, prerelease: false, tag_name: 'v2.0.0', published_at: observed, body: 'private' };
    return { sha };
  };
  const result = collect(sha, input, observed);
  assert.deepEqual(
    result.records.map((r) => [r.kind, r.state, r.source]),
    [
      ['build', 'failed', sha],
      ['release', 'published', sha],
    ],
  );
  assert.ok(!JSON.stringify(result).includes('private'));
});

test('an unavailable public provider cannot advance timestamps or infer a release', () => {
  const prior = publicSnapshot(sha);
  const next = collect(
    sha,
    () => {
      throw new Error('Unavailable');
    },
    observed,
  );
  assert.deepEqual(next.records, prior.records);
  assert.deepEqual(next.availability, { build: 'unavailable', release: 'unavailable' });
  assert.deepEqual(
    model.snapshot(null, { version: 1, records: [{ kind: 'build', state: 'succeeded', id: 'bad' }] }).records,
    [],
  );
});
