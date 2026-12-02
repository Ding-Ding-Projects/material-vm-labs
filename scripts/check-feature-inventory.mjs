import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const INVENTORY = path.join(ROOT, 'docs', 'feature-inventory.json');
const SCOPE_DIGEST = 'a816a06eeb48a35a8239e652bf88ebba4d500558de2905182e8e28a0ec2ff424';
const SURFACES = {
  manager: 'desktop',
  docs: 'desktop',
  build: 'desktop',
  'guest-setup': 'desktop',
  terminal: 'desktop',
  website: 'website',
  repository: 'repository',
};
const ABSENT_AUDIENCES = {
  'browser-extension': 'This project does not ship a browser extension.',
  'video-game': 'This project does not ship a video game.',
  'instruction-maintenance': 'This project does not own the shared instruction system.',
};
const PROOF_KEYS = [
  'implementation', 'documentation', 'localization', 'persistence', 'tests',
  'negativeRegression', 'builtInteraction', 'capture',
];
const EXCLUSIONS = new Map([
  ['job-experience-document-label', 'employment-workflows'],
  ['discord-status-bridge', 'status-service'],
  ['panic-webhooks', 'status-service'],
  ['tidbyt-displays', 'status-service'],
  ['offline-documentation-package', 'private-hosting'],
  ['encrypted-public-builder', 'private-source'],
  ['private-wording-authentication', 'private-hosting'],
  ['postman-collections', 'http-api'],
]);
const POSIX_PATH = /^[a-zA-Z0-9_.-]+(?:\/[a-zA-Z0-9_.-]+)*$/;

function pathExists(root, relative) {
  if (typeof relative !== 'string' || !POSIX_PATH.test(relative)) return false;
  if (relative.split('/').some((part) => part === '.' || part === '..')) return false;
  try {
    const target = fs.realpathSync(path.join(root, relative));
    const inside = path.relative(fs.realpathSync(root), target);
    return inside && !path.isAbsolute(inside) && !inside.split(path.sep).includes('..') &&
      (fs.statSync(target).isFile() || fs.statSync(target).isDirectory());
  } catch {
    return false;
  }
}

export function inspectInventory(inventory, { root = ROOT } = {}) {
  if (inventory?.version !== 1 || !Array.isArray(inventory.features)) {
    throw new Error('Expected version 1 and a feature list');
  }
  const errors = [];
  const rows = [];
  const scopes = [];
  const known = new Set();
  const acceptedAudiences = new Set([...Object.values(SURFACES), ...Object.keys(ABSENT_AUDIENCES)]);

  for (const feature of inventory.features) {
    const { id, audiences, exclude, evidence = {} } = feature;
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(id) || known.has(id)) {
      errors.push('Invalid or duplicate feature ID: ' + id);
      continue;
    }
    known.add(id);
    if (!Array.isArray(audiences) || !audiences.length || new Set(audiences).size !== audiences.length ||
        audiences.some((audience) => !acceptedAudiences.has(audience))) {
      errors.push(id + ': invalid or duplicate audience');
      continue;
    }
    scopes.push(id + '|' + [...audiences].sort().join(','));

    const approvedExclusion = EXCLUSIONS.get(id);
    if (exclude?.condition !== approvedExclusion ||
        (exclude && !exclude.reason?.trim())) errors.push(id + ': invalid or missing exclusion');
    if (Object.keys(feature).some((key) => !['id', 'audiences', 'exclude', 'evidence'].includes(key))) {
      errors.push(id + ': unknown field or supplied delivery verdict');
    }

    for (const [surface, links] of Object.entries(evidence)) {
      if (!Object.hasOwn(SURFACES, surface) || !audiences.includes(SURFACES[surface]) || exclude) {
        errors.push(id + ': evidence is attached to an inapplicable surface ' + surface);
      }
      for (const [kind, paths] of Object.entries(links)) {
        if (!PROOF_KEYS.includes(kind) || !Array.isArray(paths) || !paths.length ||
            paths.some((file) => !pathExists(root, file))) {
          errors.push(id + '/' + surface + ': invalid or missing ' + kind + ' evidence path');
        }
      }
    }

    for (const [surface, audience] of Object.entries(SURFACES)) {
      const links = evidence[surface] ?? {};
      const reason = !audiences.includes(audience) ? 'This feature targets another audience.' : exclude?.reason;
      rows.push({
        id, surface, evidence: links,
        status: reason ? 'not-applicable' : Object.keys(links).length ? 'source-linked' : 'unassessed',
        reason,
        missing: reason ? [] : PROOF_KEYS.filter((key) => !links[key]),
      });
    }
    for (const [audience, reason] of Object.entries(ABSENT_AUDIENCES)) {
      if (audiences.includes(audience)) {
        rows.push({ id, surface: audience, evidence: {}, status: 'not-applicable', reason, missing: [] });
      }
    }
  }
  const digest = createHash('sha256').update(scopes.sort().join('\n')).digest('hex');
  if (known.size !== 128 || digest !== SCOPE_DIGEST) {
    errors.push('Feature scope differs from the reviewed 128-entry baseline');
  }
  return { errors, rows };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  if (args.some((arg) => arg !== '--json' && arg !== '--require-complete')) {
    console.error('Usage: node scripts/check-feature-inventory.mjs [--json] [--require-complete]');
    process.exit(2);
  }
  const result = inspectInventory(JSON.parse(fs.readFileSync(INVENTORY, 'utf8')));
  const tally = Object.fromEntries(['not-applicable', 'source-linked', 'unassessed', 'verified'].map(
    (status) => [status, result.rows.filter((row) => row.status === status).length],
  ));
  const open = tally['source-linked'] + tally.unassessed;
  if (args.includes('--json')) console.log(JSON.stringify({ ...result, tally }, null, 2));
  else console.log('Feature inventory: ' + JSON.stringify(tally));
  for (const error of result.errors) console.error(error);
  if (args.includes('--require-complete') && open) {
    console.error(open + ' applicable surface rows lack verified delivery evidence');
  }
  process.exitCode = result.errors.length || (args.includes('--require-complete') && open) ? 1 : 0;
}
