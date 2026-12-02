import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import model from '../companion/src/shared/public-status.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const generated = path.join(root, 'companion/generated');
const observed = path.join(generated, 'public-observations.json');
const baseline = JSON.parse(
  fs.readFileSync(path.join(root, 'companion/src/shared/public-status-baseline.json'), 'utf8'),
);

export function publicSnapshot(sourceRevision) {
  let data = baseline;
  if (fs.existsSync(observed)) {
    try {
      const candidate = JSON.parse(fs.readFileSync(observed, 'utf8'));
      if (candidate.sourceRevision === sourceRevision) data = candidate;
    } catch {
      /* The dated offline baseline remains available. */
    }
  }
  return model.snapshot(sourceRevision, data);
}

export function collect(sourceRevision, read, now) {
  const previous = publicSnapshot(sourceRevision);
  const replacements = new Map(previous.records.map((row) => [row.kind, row]));
  const availability = { build: 'unavailable', release: 'unavailable' };
  function accept(row) {
    const value = model.cleanRecord({ ...row, observedAt: now });
    if (value) {
      replacements.set(value.kind, value);
      availability[value.kind] = 'observed';
    }
  }
  const prefix = 'repos/' + model.repository;
  try {
    const run = read(prefix + '/actions/workflows/build.yml/runs?branch=main&per_page=1').workflow_runs[0];
    const verdict = {
      success: 'succeeded',
      failure: 'failed',
      timed_out: 'failed',
      cancelled: 'cancelled',
      skipped: 'skipped',
    };
    const state =
      run.status === 'completed'
        ? verdict[run.conclusion] || 'unknown'
        : run.status === 'in_progress'
          ? 'running'
          : 'queued';
    if (run.head_branch === 'main' && run.repository?.full_name === model.repository) {
      accept({
        kind: 'build',
        id: String(run.id),
        state,
        source: run.head_sha,
        updatedAt: run.updated_at,
        startedAt: run.run_started_at,
      });
    }
  } catch {
    /* A missing or inaccessible run is not a successful build. */
  }
  try {
    const release = read(prefix + '/releases/latest');
    if (release.draft === false && release.prerelease === false && model.tag(release.tag_name)) {
      const commit = read(prefix + '/commits/' + release.tag_name).sha;
      accept({
        kind: 'release',
        id: release.tag_name,
        state: 'published',
        source: commit,
        updatedAt: release.published_at,
      });
    }
  } catch {
    /* Keep the previous verified publication time. */
  }
  return model.snapshot(sourceRevision, { version: 1, availability, records: [...replacements.values()] });
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const env = process.env;
  if (
    env.GITHUB_ACTIONS !== 'true' ||
    env.GITHUB_REPOSITORY !== model.repository ||
    !model.revision(env.GITHUB_SHA) ||
    !env.GH_TOKEN
  ) {
    throw new Error('Live collection requires the designated public workflow and its job credential.');
  }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'public-status-'));
  try {
    const read = (route) =>
      JSON.parse(
        execFileSync('gh', ['api', '--hostname', 'github.com', route], {
          env: { ...env, GH_CONFIG_DIR: dir, GH_PROMPT_DISABLED: '1' },
          encoding: 'utf8',
          timeout: 10000,
          maxBuffer: 2 * 1024 * 1024,
          stdio: ['ignore', 'pipe', 'ignore'],
        }),
      );
    const data = collect(env.GITHUB_SHA, read, new Date().toISOString());
    fs.mkdirSync(generated, { recursive: true });
    fs.writeFileSync(observed, JSON.stringify(data));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
