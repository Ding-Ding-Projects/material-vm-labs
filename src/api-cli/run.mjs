#!/usr/bin/env node
// mvl api run: runs a Postman collection from the command line with Newman's options and reports,
// using the same engine as the API running machine in the apps.
//
//   mvl api run <collection.json> [-e env.json] [-g globals.json] [-d data.csv|json] [-n N]
//       [--folder name] [--delay-request ms] [--timeout-request ms] [--bail] [-k|--insecure]
//       [--env-var k=v] [--global-var k=v] [--no-scripts]
//       [-r cli,json,junit,html] [--reporter-json-export f] [--reporter-junit-export f]
//       [--reporter-html-export f] [--suppress-exit-code] [--color off]
//
// Exit code: 0 when every request and test passed, 1 when something failed, 2 for a usage error.
// Scripts run in a separate Node process under the permission model (no files, no programs).
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const libDir = [path.join(here, 'lib'), path.join(here, '..', '..', 'companion', 'src', 'shared')].find((d) => fs.existsSync(path.join(d, 'api-engine.js')));
if (!libDir) { process.stderr.write('The API engine files are missing from this copy of Material VM Labs.\n'); process.exit(2); }
const core = require(path.join(libDir, 'api-core.js'));
const engine = require(path.join(libDir, 'api-engine.js'));

const USAGE = 'usage: mvl api run <collection.json> [-e env.json] [-g globals.json] [-d data.csv] [-n N] [--folder name] [--delay-request ms] [--timeout-request ms] [--bail] [-k] [--env-var k=v] [--global-var k=v] [--no-scripts] [-r cli,json,junit,html] [--reporter-<name>-export file] [--suppress-exit-code]';

export function parseArgs(argv) {
  const o = { reporters: ['cli'], envVars: [], globalVars: [], exports: {}, verifyTls: true, scripts: true };
  const a = argv.slice();
  if (a[0] === 'run') a.shift();
  for (let i = 0; i < a.length; i++) {
    const t = a[i];
    const val = () => { if (i + 1 >= a.length) throw new Error(`${t} needs a value.`); return a[++i]; };
    if (t === '-e' || t === '--environment') o.environment = val();
    else if (t === '-g' || t === '--globals') o.globals = val();
    else if (t === '-d' || t === '--iteration-data') o.data = val();
    else if (t === '-n' || t === '--iteration-count') o.iterations = Number(val());
    else if (t === '--folder') o.folder = val();
    else if (t === '--delay-request') o.delayMs = Number(val());
    else if (t === '--timeout-request') o.timeoutMs = Number(val());
    else if (t === '--bail') o.bail = true;
    else if (t === '-k' || t === '--insecure') o.verifyTls = false;
    else if (t === '--ignore-redirects') o.followRedirects = false;
    else if (t === '--http2') o.httpVersion = '2';
    else if (t === '--env-var') o.envVars.push(val());
    else if (t === '--global-var') o.globalVars.push(val());
    else if (t === '--no-scripts') o.scripts = false;
    else if (t === '-r' || t === '--reporters') o.reporters = val().split(',').map((x) => x.trim()).filter(Boolean);
    else if (/^--reporter-(json|junit|html|cli)-export$/.test(t)) o.exports[t.split('-')[3]] = val();
    else if (t === '--suppress-exit-code' || t === '-x') o.suppress = true;
    else if (t === '--color' || t === '--export-environment' || t === '--export-globals' || t === '--export-collection') { const v = val(); if (t !== '--color') o['out_' + t.slice(9)] = v; }
    else if (t === '--json' || t === '--home') { if (t === '--home') val(); }
    else if (t.startsWith('-')) throw new Error(`Unknown option ${t}.`);
    else if (!o.collection) o.collection = t;
    else throw new Error(`Unexpected argument ${t}.`);
  }
  if (!o.collection) throw new Error('Name the collection file.');
  for (const r of o.reporters) if (!['cli', 'json', 'junit', 'html'].includes(r)) throw new Error(`Unknown reporter ${r}; use cli, json, junit or html.`);
  if (o.iterations !== undefined && !(o.iterations >= 1 && o.iterations <= 10000)) throw new Error('-n must be from 1 to 10000.');
  return o;
}
const readJson = (f, what) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { throw new Error(`The ${what} file ${f} could not be read: ${e.message}`); } };
const kv = (s) => { const j = s.indexOf('='); if (j <= 0) throw new Error(`"${s}" is not key=value.`); return { key: s.slice(0, j), value: s.slice(j + 1), enabled: true }; };

export async function main(argv, io = { out: process.stdout, err: process.stderr }) {
  let o;
  try { o = parseArgs(argv); } catch (e) { io.err.write(e.message + '\n' + USAGE + '\n'); return 2; }
  try {
    let collection = core.normalizeCollection(readJson(o.collection, 'collection')).collection;
    if (!o.scripts) { const strip = (x) => { delete x.event; (x.item || []).forEach(strip); }; strip(collection); }
    // -e - reads the environment from standard input, so secret values never land in a file.
    const env = o.environment === '-' ? core.normalizeEnvironment(fs.readFileSync(0, 'utf8') || '{"values":[]}') : o.environment ? core.normalizeEnvironment(readJson(o.environment, 'environment')) : { name: '', values: [] };
    for (const s of o.envVars) { const v = kv(s); env.values = env.values.filter((x) => x.key !== v.key).concat(v); }
    let globals = o.globals ? (readJson(o.globals, 'globals').values || []) : [];
    for (const s of o.globalVars) { const v = kv(s); globals = globals.filter((x) => x.key !== v.key).concat(v); }
    const data = o.data ? core.parseDataFile(o.data, fs.readFileSync(o.data, 'utf8')) : [];
    const ac = new AbortController();
    process.once('SIGINT', () => { io.err.write('Stopping after the current request.\n'); ac.abort(); });
    const live = o.reporters.includes('cli');
    const sum = await engine.runCollection({
      collection, environment: env, globals, data, iterations: o.iterations || data.length || 1, delayMs: o.delayMs, folder: o.folder, bail: o.bail, signal: ac.signal,
      sendOpts: { verifyTls: o.verifyTls, followRedirects: o.followRedirects !== false, timeoutMs: o.timeoutMs || 30000, httpVersion: o.httpVersion || '1.1' },
      onEvent: live ? (e) => { if (e.type === 'request') { const x = e.exec; io.out.write(`→ ${x.path}${x.response ? `  ${x.response.code} ${x.response.time} ms` : ''}${x.error ? '  ! ' + x.error : ''}\n`); for (const t of x.tests) io.out.write(`  ${t.skipped ? '-' : t.passed ? '✓' : '✗'} ${t.name}${t.passed ? '' : ' — ' + t.error}\n`); } } : null
    });
    if (live) io.out.write('\n' + engine.cliReport(sum).split('\n').slice(-((sum.failures.length ? sum.failures.length + 2 : 0) + (sum.stopped ? 4 : 3))).join('\n'));
    const write = (name, def, text) => { const f = o.exports[name] || path.join('newman', def); fs.mkdirSync(path.dirname(path.resolve(f)), { recursive: true }); fs.writeFileSync(f, text); io.err.write(`${name} report: ${f}\n`); };
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    if (o.reporters.includes('json')) write('json', `run-${stamp}.json`, JSON.stringify(sum, null, 2));
    if (o.reporters.includes('junit')) write('junit', `run-${stamp}.xml`, engine.junitReport(sum));
    if (o.reporters.includes('html')) write('html', `run-${stamp}.html`, engine.htmlReport(sum));
    if (o.out_environment) fs.writeFileSync(o.out_environment, JSON.stringify(core.toEnvironmentExport({ name: env.name, values: Object.entries(sum.variables.environment).map(([key, value]) => ({ key, value, type: (env.values.find((v) => v.key === key) || {}).type || 'default', enabled: true })) }), null, 2));
    if (o.out_globals) fs.writeFileSync(o.out_globals, JSON.stringify({ values: Object.entries(sum.variables.globals).map(([key, value]) => ({ key, value, enabled: true })) }, null, 2));
    if (o.out_collection) { collection.variable = Object.entries(sum.variables.collection).map(([key, value]) => ({ key, value })); fs.writeFileSync(o.out_collection, JSON.stringify(core.toPostman(collection), null, 2)); }
    return sum.ok || o.suppress ? 0 : 1;
  } catch (e) { io.err.write(e.message + '\n'); return o.suppress ? 0 : 1; }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main(process.argv.slice(2)).then((c) => { process.exitCode = c; });
