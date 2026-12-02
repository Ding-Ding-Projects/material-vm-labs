import { createHash } from 'node:crypto';
import { readFileSync, realpathSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const hex = /^[a-f0-9]{64}$/;
const revision = /^[a-f0-9]{40}$/;
const id = /^[a-z][a-z0-9-]*$/;
const sourceKinds = new Set(['implementation', 'registration', 'article', 'localization', 'persistence', 'focused-test']);
const reviewKinds = new Set(['built-interaction', 'capture']);
const reviewFields = [
  'surface', 'route', 'device', 'viewport', 'displayScale', 'theme', 'locale',
  'outcome', 'reviewedAt', 'privacy', 'receiptId',
];

export function sourceHash(bytes) {
  return createHash('sha256').update(bytes.toString('utf8').replace(/\r\n/g, '\n')).digest('hex');
}

function readContained(base, file) {
  if (typeof file !== 'string' || !/^[A-Za-z0-9_.@ -]+(?:\/[A-Za-z0-9_.@ -]+)*$/.test(file) ||
      file.split('/').some(part => part === '.' || part === '..')) throw new Error('invalid repository-relative path');
  let absolute;
  try { absolute = realpathSync(path.resolve(base, file)); }
  catch { throw new Error('file is unavailable'); }
  const relative = path.relative(realpathSync(base), absolute);
  if (relative === '..' || relative.startsWith('..' + path.sep) || path.isAbsolute(relative)) {
    throw new Error('path leaves the repository');
  }
  try { return readFileSync(absolute); }
  catch { throw new Error('file is unreadable'); }
}

function index(rows, key, description, errors) {
  const result = new Map();
  for (const row of rows) {
    const value = key(row);
    if (!value || result.has(value)) errors.push(description + ' missing or duplicate: ' + value);
    else result.set(value, row);
  }
  return result;
}

function reviewError(proof, surface, source, receiptRoot) {
  if (proof.source !== source || !hex.test(proof.artifactSha256) ||
      (proof.kind === 'capture' && !hex.test(proof.captureSha256))) return 'missing or stale revision or SHA-256';
  if (proof.surface !== surface || reviewFields.some(field => typeof proof[field] !== 'string' || !proof[field].trim()) ||
      !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/.test(proof.reviewedAt) ||
      !Number.isFinite(Date.parse(proof.reviewedAt)) || !/^\d+x\d+$/.test(proof.viewport) ||
      !/^\d+%$/.test(proof.displayScale) || !id.test(proof.receiptId) || proof.privacy !== 'reviewed' ||
      proof.outcome !== 'passed' || !['owner-only', 'public'].includes(proof.receiptAccess)) {
    return 'incomplete physical review descriptor';
  }
  if (!receiptRoot) return 'review receipt directory is unavailable';
  try {
    const receipt = JSON.parse(readContained(receiptRoot, proof.receiptId + '.json').toString('utf8'));
    for (const key of ['kind', 'source', 'artifactSha256', 'captureSha256', 'receiptAccess', ...reviewFields]) {
      if (receipt[key] !== proof[key]) return 'review receipt does not match ' + key;
    }
  } catch (error) { return 'review receipt unavailable: ' + error.message; }
  return '';
}

export function checkCoverage(contract, evidence, {
  base = root, deliverySource = evidence.source, receiptRoot,
} = {}) {
  const errors = [];
  const gaps = [];
  const pairs = new Map();
  const sourceFiles = new Map();
  const readSource = file => {
    if (!sourceFiles.has(file)) {
      const bytes = readContained(base, file);
      sourceFiles.set(file, { hash: sourceHash(bytes), lines: new Set(bytes.toString('utf8').split(/\r?\n/).map(line => line.trim())) });
    }
    return sourceFiles.get(file);
  };
  if (contract.schemaVersion !== 1 || evidence.schemaVersion !== 1 || !revision.test(evidence.source) ||
      !revision.test(deliverySource)) errors.push('invalid schema or source revision');
  const surfaces = index(contract.surfaces, row => row.id, 'surface', errors);
  const tasks = index(contract.tasks, row => row.id, 'task', errors);
  if (!surfaces.size || !tasks.size) errors.push('empty contract');
  for (const surface of surfaces.values()) {
    if (!id.test(surface.id) || !surface.label || !surface.route || !surface.requirements.length) errors.push('invalid surface: ' + surface.id);
    try { readSource(surface.entrypoint); }
    catch (error) { errors.push('entrypoint ' + surface.id + ': ' + error.message); }
    for (const requirement of surface.requirements) {
      const key = surface.id + '/' + requirement.task;
      if (pairs.has(key) || !tasks.has(requirement.task)) errors.push('duplicate or unknown required pair: ' + key);
      const kinds = new Set(requirement.proofs);
      if (kinds.size !== requirement.proofs.length || !kinds.size ||
          [...kinds].some(kind => !sourceKinds.has(kind) && !reviewKinds.has(kind))) {
        errors.push('duplicate or unknown required proof: ' + key);
      }
      pairs.set(key, kinds);
    }
  }
  for (const task of tasks.values()) {
    if (!id.test(task.id) || !task.label || ![...pairs.keys()].some(key => key.endsWith('/' + task.id))) {
      errors.push('invalid or unused task: ' + task.id);
    }
  }
  const observed = index(evidence.rows, row => row.surface + '/' + row.task, 'observed pair', errors);
  for (const key of observed.keys()) if (!pairs.has(key)) errors.push('unexpected pair: ' + key);
  for (const [key, kinds] of pairs) {
    const row = observed.get(key);
    if (!row) { errors.push('missing pair: ' + key); continue; }
    const proofs = index(row.proofs, proof => proof.kind, 'proof for ' + key, errors);
    for (const kind of proofs.keys()) if (!kinds.has(kind)) errors.push('unexpected proof: ' + key + '/' + kind);
    if (row.verdict !== 'verified' && row.verdict !== 'partial' && row.verdict !== 'unverified') errors.push('invalid verdict: ' + key);
    if (row.verdict !== 'verified' && !row.reason?.trim()) errors.push('missing gap reason: ' + key);
    for (const kind of kinds) {
      const proof = proofs.get(kind);
      const label = key + '/' + kind;
      if (!proof) { errors.push('missing proof slot: ' + label); continue; }
      if (proof.state === 'pending') {
        if (!proof.reason?.trim() || row.verdict === 'verified') errors.push('pending proof concealed: ' + label);
        continue;
      }
      if (proof.state !== 'observed') { errors.push('invalid proof state: ' + label); continue; }
      if (reviewKinds.has(kind)) {
        const error = reviewError(proof, row.surface, deliverySource, receiptRoot);
        if (error) errors.push(label + ': ' + error);
        continue;
      }
      try {
        const source = readSource(proof.file);
        if (source.hash !== proof.sha256) throw new Error('stale file hash');
        if (kind === 'registration' && (!proof.exactLine || !source.lines.has(proof.exactLine))) {
          throw new Error('exact registration line missing');
        }
      } catch (error) { errors.push(label + ': ' + error.message); }
    }
    if (row.verdict !== 'verified') gaps.push(key + ': ' + row.reason);
  }
  return { surfaces: surfaces.size, pairs: pairs.size, errors, gaps };
}

function main(args) {
  const withReceipts = args.length === 4 && args[2] === '--receipts' && !!args[3];
  const delivery = args[0] === '--delivery' && (args.length === 2 || withReceipts) && revision.test(args[1]);
  if (args.length && !delivery) throw new Error('Usage: check-feature-evidence.mjs [--delivery <source revision> [--receipts <directory>]]');
  const load = name => JSON.parse(readFileSync(path.join(root, 'verification', name), 'utf8'));
  const result = checkCoverage(load('feature-contract.json'), load('feature-evidence.json'),
    delivery ? { deliverySource: args[1], receiptRoot: withReceipts ? args[3] : undefined } : {});
  for (const message of result.errors) console.error(message);
  if (delivery) for (const gap of result.gaps) console.error(gap);
  console.log(`${result.surfaces} surfaces, ${result.pairs} required task pairs, ${result.errors.length} record errors, ${result.gaps.length} open delivery gaps`);
  if (result.errors.length || (delivery && result.gaps.length)) process.exitCode = 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main(process.argv.slice(2));
