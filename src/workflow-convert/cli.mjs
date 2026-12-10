#!/usr/bin/env node
// Writes a lab machine runner copy beside every workflow in a repository checkout that has a Windows
// job. Originals are never changed. Usage:
//   node src/workflow-convert/cli.mjs --checkout <dir> [--labels a,b] [--triggers manual|keep] [--dry-run] [--json]
// Exit 0 with copies written (or none needed), 2 for a usage problem, 1 for any other problem.
import { readFileSync, writeFileSync, readdirSync, existsSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { convertWorkflow, copyPathFor, COPY_SUFFIX } from './convert.mjs';

function parseArgs(argv) {
  const o = { labels: [], triggers: 'manual', dryRun: false, json: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--checkout') o.checkout = argv[++i];
    else if (a === '--labels') o.labels = String(argv[++i] ?? '').split(',').map((s) => s.trim()).filter(Boolean);
    else if (a === '--triggers') o.triggers = argv[++i];
    else if (a === '--dry-run') o.dryRun = true;
    else if (a === '--json') o.json = true;
    else throw Object.assign(new Error(`Unknown option ${a}.`), { usage: true });
  }
  if (!o.checkout) throw Object.assign(new Error('--checkout <dir> is required.'), { usage: true });
  if (!['manual', 'keep'].includes(o.triggers)) throw Object.assign(new Error('--triggers must be manual or keep.'), { usage: true });
  return o;
}

export function convertCheckout(opts) {
  const root = resolve(opts.checkout);
  const dir = join(root, '.github', 'workflows');
  if (!existsSync(dir) || !statSync(dir).isDirectory()) throw new Error(`No .github/workflows folder in ${root}.`);
  const files = readdirSync(dir).filter((f) => /\.ya?ml$/i.test(f) && !f.endsWith(COPY_SUFFIX)).sort();
  const results = [];
  for (const f of files) {
    const src = join(dir, f);
    const rel = relative(root, src).replace(/\\/g, '/');
    const r = convertWorkflow(readFileSync(src, 'utf8'), { labels: opts.labels, triggers: opts.triggers, source: rel, workflowName: f.replace(/\.ya?ml$/i, '') });
    const copy = copyPathFor(src);
    const entry = { file: rel, copy: r.changed ? relative(root, copy).replace(/\\/g, '/') : null, jobs: r.jobs, guest: r.guest, guestIds: r.guestIds ?? [], notes: r.notes };
    if (r.changed) {
      const same = existsSync(copy) && readFileSync(copy, 'utf8') === r.text;
      entry.state = same ? 'unchanged' : existsSync(copy) ? 'updated' : 'created';
      if (!same && !opts.dryRun) writeFileSync(copy, r.text);
    } else entry.state = existsSync(copy) ? 'stale copy left in place' : 'skipped';
    results.push(entry);
  }
  return { root, results, guest: [...new Set(results.flatMap((r) => r.guest))], guestIds: [...new Set(results.flatMap((r) => r.guestIds))] };
}

function print(out) {
  for (const r of out.results) {
    console.log(`${r.file}: ${r.state}${r.copy ? ' -> ' + r.copy : ''}`);
    for (const j of r.jobs) console.log(j.converted ? `  [ok] ${j.job}: ${j.from} -> ${j.to}${j.setup.length ? ' (adds ' + j.setup.join(', ') + ')' : ''}` : `  [..] ${j.job} kept: ${j.reason}`);
    for (const n of r.notes) console.log(`  [..] ${n}`);
  }
  if (out.guest.length) console.log(`[!!] Install in the lab machine first: ${out.guest.join('; ')}`);
}

if (import.meta.url === `file://${process.argv[1]}` || process.argv[1]?.endsWith('cli.mjs')) {
  try {
    const opts = parseArgs(process.argv.slice(2));
    const out = convertCheckout(opts);
    if (opts.json) console.log(JSON.stringify(out, null, 2)); else print(out);
  } catch (e) {
    console.error(`problem: ${e.message}`);
    process.exit(e.usage ? 2 : 1);
  }
}
