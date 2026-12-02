import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

const workflows = new URL('../.github/workflows/', import.meta.url);
const approvedImages = new Set(['windows-2025', 'ubuntu-24.04']);
const expectedJobs = {
  'build.yml': ['windows-2025'],
  'pages.yml': ['ubuntu-24.04', 'ubuntu-24.04'],
  'release.yml': ['windows-2025'],
};

test('public workflows use only explicit GitHub-hosted runner images', () => {
  const files = readdirSync(workflows).filter((name) => /\.ya?ml$/i.test(name));
  assert.deepEqual(files.sort(), Object.keys(expectedJobs).sort());

  for (const name of files) {
    const source = readFileSync(new URL(name, workflows), 'utf8');
    // Enforce the repository's direct, single-line runner declarations. Expressions, runner
    // groups, label lists, reusable workflows and rolling aliases require a policy review.
    const labels = [];
    for (const line of source.split(/\r?\n/)) {
      assert.doesNotMatch(line, /^\s{4}uses\s*:/, name);
      if (!/^\s*(?:runs-on|['"]runs-on['"])\s*:/.test(line)) continue;
      const label = /^ {4}runs-on: ([a-z0-9.-]+)\s*$/.exec(line)?.[1];
      assert.ok(approvedImages.has(label), `${name} has an unapproved runner declaration: ${line.trim()}`);
      labels.push(label);
    }
    assert.deepEqual(labels, expectedJobs[name], name);
  }
});
