#!/usr/bin/env node
// Downloads a golden image (its manifest and ciphertext parts) from a public OCI registry such as
// ghcr.io. The image was pushed with oras; each file is one layer named by its title annotation.
//
//   pull <registry/name:tag> <outdir> [--skip-hashes]
//
// The connection may drop at any time (this PC's Wi-Fi): a dropped or stalled download waits for the
// registry to answer again, with no time limit, and resumes from the bytes already on disk. Only a real
// answer (an unknown image, a refused request) stops it. Every part is checked against its registry
// SHA-256 unless --skip-hashes is given; the decryptor still authenticates every part either way.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { createReadStream, createWriteStream, existsSync, mkdirSync, renameSync, statSync, rmSync } from 'node:fs';
import { Readable, Transform } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const OCI_MANIFEST = 'application/vnd.oci.image.manifest.v1+json';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (m) => console.log(m);

export function parseRef(ref) {
  const m = /^([a-z0-9.-]+(?::\d+)?)\/([a-z0-9._/-]+):([A-Za-z0-9._-]{1,128})$/.exec(ref);
  if (!m) throw new Error(`Not an image reference: ${ref}`);
  return { registry: m[1], name: m[2], tag: m[3] };
}

class Answer extends Error {}   // a real answer from the registry; never retried

async function withNetwork(what, fn) {
  // Retries network failures forever, waiting a little longer each time up to 30 seconds between tries.
  for (let i = 1; ; i++) {
    try { return await fn(); }
    catch (e) {
      if (e instanceof Answer) throw e;
      if (i === 1 || i % 20 === 0) log(`no connection while ${what} (${e.cause?.code || e.message}); waiting for it to come back`);
      await sleep(Math.min(30000, 2000 * i));
    }
  }
}

// Reads the GitHub CLI's own sign-in for github.com. The token travels only through this process's
// memory: it is read from gh's standard output, never placed on a command line, in an environment
// variable or in a log line. Returns null when gh is missing or signed out.
export async function ghCredentials(run = runGh) {
  const tokenOut = await run(['auth', 'token', '--hostname', 'github.com']);
  const secret = tokenOut && tokenOut.trim();
  if (!secret || /\s/.test(secret)) return null;
  const loginOut = await run(['api', 'user', '--jq', '.login']);
  const login = (loginOut && loginOut.trim()) || 'gh';
  return { login, secret };
}

function runGh(args) {
  return new Promise((resolve) => {
    let child;
    try { child = spawn('gh', args, { stdio: ['ignore', 'pipe', 'ignore'], shell: false, windowsHide: true }); }
    catch { resolve(null); return; }
    let out = '';
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (d) => { if (out.length < 8192) out += d; });
    child.on('error', () => resolve(null));
    child.on('close', (code) => resolve(code === 0 ? out : null));
  });
}

const registryHosts = new Set(['ghcr.io']);

async function token(r, { credentials = ghCredentials } = {}) {
  const url = `https://${r.registry}/token?scope=repository:${r.name}:pull&service=${r.registry}`;
  const anonymous = await withNetwork('signing in to the registry', async () => {
    const res = await fetch(url);
    if (res.status >= 400 && res.status < 500) return { refused: res.status };
    if (!res.ok) throw new Error(`token ${res.status}`);
    return { token: (await res.json()).token };
  });
  if (anonymous.token) return anonymous.token;
  // Anonymous access was refused: the package is private, or the registry wants a sign-in. Use the
  // GitHub CLI's sign-in for ghcr.io only, never for another registry.
  if (!registryHosts.has(r.registry)) throw new Answer(`The registry refused anonymous access to ${r.name} (${anonymous.refused}).`);
  log(`anonymous access refused (${anonymous.refused}); signing in with the GitHub CLI`);
  const cred = await credentials();
  if (!cred) throw new Answer(`The registry refused anonymous access to ${r.name} (${anonymous.refused}), and the GitHub CLI is not installed or not signed in. Sign in with "gh auth login", then try again.`);
  return withNetwork('signing in to the registry with the GitHub CLI', async () => {
    const basic = Buffer.from(`${cred.login}:${cred.secret}`).toString('base64');
    const res = await fetch(url, { headers: { Authorization: `Basic ${basic}` } });
    if (res.status === 401 || res.status === 403) throw new Answer(`The registry refused the GitHub CLI sign-in for ${r.name} (${res.status}). The sign-in needs the read:packages permission: run "gh auth refresh -h github.com -s read:packages", then try again. If it still fails, this GitHub account cannot read the package.`);
    if (res.status >= 400 && res.status < 500) throw new Answer(`The registry answered ${res.status} for ${r.name}.`);
    if (!res.ok) throw new Error(`token ${res.status}`);
    return (await res.json()).token;
  });
}

async function sha256File(file) {
  const h = createHash('sha256');
  for await (const b of createReadStream(file)) h.update(b);
  return h.digest('hex');
}

export async function writeBlobBody(body, output) {
  // A stall counts as a drop: stop both streams so the next try can resume from disk.
  let last = Date.now();
  const abort = new AbortController();
  const watchdog = setInterval(() => { if (Date.now() - last > 120000) abort.abort(); }, 10000);
  const progress = new Transform({
    transform(chunk, encoding, done) {
      last = Date.now();
      done(null, chunk);
    },
  });
  try {
    await pipeline(Readable.fromWeb(body), progress, output, { signal: abort.signal });
  } catch (error) {
    if (abort.signal.aborted) throw new Error('stalled', { cause: error });
    throw error;
  } finally {
    clearInterval(watchdog);
  }
}

async function fetchBlob(r, tok, layer, target, checkHash) {
  const want = layer.digest.replace(/^sha256:/, '');
  if (existsSync(target) && statSync(target).size === layer.size && (!checkHash || (await sha256File(target)) === want)) { log(`${path.basename(target)} already downloaded`); return; }
  const partial = target + '.download';
  await withNetwork(`downloading ${path.basename(target)}`, async () => {
    const have = existsSync(partial) ? statSync(partial).size : 0;
    if (have >= layer.size) return;
    const res = await fetch(`https://${r.registry}/v2/${r.name}/blobs/${layer.digest}`, {
      headers: { Authorization: `Bearer ${tok}`, ...(have ? { Range: `bytes=${have}-` } : {}) },
    });
    if (res.status === 404 || res.status === 401 || res.status === 403) throw new Answer(`The registry answered ${res.status} for ${path.basename(target)}.`);
    if (!res.ok) throw new Error(`blob ${res.status}`);
    const resumed = res.status === 206;
    if (!resumed && have) rmSync(partial, { force: true });
    // A missing response body is incomplete, and must not leave a newly opened file stream behind.
    if (!res.body) throw new Error('incomplete');
    await writeBlobBody(res.body, createWriteStream(partial, { flags: resumed ? 'a' : 'w' }));
    if (statSync(partial).size < layer.size) throw new Error('incomplete');
  });
  if (statSync(partial).size !== layer.size) { rmSync(partial, { force: true }); throw new Answer(`${path.basename(target)} is the wrong size; it was deleted.`); }
  if (checkHash && (await sha256File(partial)) !== want) { rmSync(partial, { force: true }); throw new Answer(`${path.basename(target)} does not match its registry SHA-256; it was deleted.`); }
  renameSync(partial, target);
  log(`downloaded ${path.basename(target)} (${layer.size} bytes${checkHash ? ', SHA-256 checked' : ', SHA-256 not checked'})`);
}

export async function pull(ref, outdir, { checkHashes = true } = {}) {
  const r = parseRef(ref);
  mkdirSync(outdir, { recursive: true });
  const tok = await token(r);
  const manifest = await withNetwork('reading the image list', async () => {
    const res = await fetch(`https://${r.registry}/v2/${r.name}/manifests/${r.tag}`, { headers: { Authorization: `Bearer ${tok}`, Accept: OCI_MANIFEST } });
    if (res.status >= 400 && res.status < 500) throw new Answer(`No image ${ref} (${res.status}). Has a build finished yet?`);
    if (!res.ok) throw new Error(`manifest ${res.status}`);
    return res.json();
  });
  const files = [];
  for (const layer of manifest.layers || []) {
    const title = layer.annotations?.['org.opencontainers.image.title'];
    if (!title || title !== path.basename(title) || title.startsWith('.')) throw new Answer(`The image has a layer without a safe file name: ${title}`);
    await fetchBlob(r, tok, layer, path.join(outdir, title), checkHashes);
    files.push(title);
  }
  return { files, config: manifest.config?.digest };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const [cmd, ref, outdir, ...rest] = process.argv.slice(2);
  try {
    if (cmd !== 'pull' || !ref || !outdir) { console.error('usage: golden-oci.mjs pull <registry/name:tag> <outdir> [--skip-hashes]'); process.exit(2); }
    const res = await pull(ref, outdir, { checkHashes: !rest.includes('--skip-hashes') });
    log(`pulled ${res.files.length} files from ${ref}`);
  } catch (e) { console.error(e.message); process.exit(1); }
}
