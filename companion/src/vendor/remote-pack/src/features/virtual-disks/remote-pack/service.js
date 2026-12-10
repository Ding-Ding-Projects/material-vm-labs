// Remote Quick pack: the same result as a local Quick pack (one new VHDX beside the dropped items, sized automatically,
// every file checked by SHA-256, nothing overwritten, moved or deleted), but the packing runs on a GitHub-hosted Windows
// runner inside a temporary public repository that is deleted when the VHDX is safely back.
//
// Every stage is recorded in the job file as it finishes, so a restart resumes from the last finished stage. Cancel stops
// the run, deletes the temporary repository and leaves this computer as it was. A failure names the stage and offers
// Retry (resume) or Clean up (delete the repository and the job's working files).
import { createHash } from 'node:crypto';
import { constants as fsConstants, createWriteStream, existsSync } from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { encryptStream, decryptFile } from './huisrc.js';
import { splitFile, rejoinParts, assertManifest, MANIFEST_NAME, PART_BYTES } from './parts.js';
import { newJobId, JOB_ID } from './password.js';
import { remotePackNeeds, checkRunnerLimits } from './limits.js';
import { writeZip, zipEntryName } from './zip.js';
import { neutralRepositoryName, runSteps } from './github.js';
import { packWorkflow, packScript, WORKFLOW_PATH, SCRIPT_PATH } from './workflow.js';
import { estimatePackSize, packBaseName, PACK_FILE_SYSTEMS } from '../quick-pack.js';

/** Same naming as a local Quick pack: beside the first item, "Name.vhdx", then "Name (1).vhdx"; never an existing file. */
export function remotePackTarget(items, exists = existsSync) {
  const folder = path.dirname(items[0].path), base = packBaseName(items);
  for (let n = 0; n < 10000; n++) { const target = path.join(folder, n ? `${base} (${n}).vhdx` : base + '.vhdx'); if (!exists(target)) return { folder, base, target }; }
  throw new Error('No free file name was found beside the dropped items.');
}

export const STAGES = Object.freeze(['encrypt', 'split', 'repository', 'upload', 'runner', 'download', 'rejoin', 'decrypt', 'check', 'place', 'cleanup']);
export const STAGE_TEXT = Object.freeze({
  encrypt: ['Zipping and encrypting the files', '壓縮並加密檔案'], split: ['Cutting into upload parts', '切成上載分段'],
  repository: ['Creating the temporary repository', '建立臨時儲存庫'], upload: ['Uploading the encrypted parts', '上載加密分段'],
  runner: ['Packing on the GitHub runner', '喺 GitHub 執行器打包'], download: ['Downloading the encrypted VHDX', '下載加密 VHDX'],
  rejoin: ['Rejoining the parts', '合併分段'], decrypt: ['Decrypting', '解密'], check: ['Checking every file', '檢查每個檔案'],
  place: ['Placing the VHDX', '放置 VHDX'], cleanup: ['Deleting the temporary repository', '刪除臨時儲存庫']
});
export const REQUIRED_SCOPES = Object.freeze([
  { scope: 'repo', en: 'to create the temporary repository and upload and download the encrypted parts', yue: '建立臨時儲存庫，並上載同下載加密分段' },
  { scope: 'workflow', en: 'to add the packing workflow to that repository', yue: '將打包工作流程加入嗰個儲存庫' },
  { scope: 'delete_repo', en: 'to delete the repository as soon as the VHDX is back', yue: 'VHDX 返嚟之後即刻刪除嗰個儲存庫' }
]);

async function* walk(item, fs) {
  const stat = await fs.lstat(item.path);
  if (stat.isSymbolicLink()) return;
  const top = path.basename(item.path);
  if (stat.isFile()) { yield { name: top, file: item.path, bytes: stat.size }; return; }
  if (!stat.isDirectory()) return;
  yield { name: top, directory: true };
  const stack = [[item.path, top]];
  while (stack.length) {
    const [folder, relative] = stack.pop();
    for (const entry of await fs.readdir(folder, { withFileTypes: true })) {
      const full = path.join(folder, entry.name), name = relative + '/' + entry.name;
      if (entry.isSymbolicLink()) continue;
      if (entry.isDirectory()) { yield { name, directory: true }; stack.push([full, name]); }
      else if (entry.isFile()) yield { name, file: full, bytes: (await fs.lstat(full)).size };
    }
  }
}

export function createRemotePackService({ dataDirectory, github, signIn, passwordSource, fs = fsp, now = () => new Date().toISOString(), sleep = ms => new Promise(resolve => setTimeout(resolve, ms)), emit = () => {}, freeBytes = async () => Infinity, pollMs = 15000 }) {
  const root = path.join(dataDirectory, 'remote-pack');
  const ownedFile = path.join(root, 'owned-repositories.json');
  const jobs = new Map(), running = new Map();
  const jobDir = id => path.join(root, 'jobs', id);
  const changed = job => { try { emit({ type: 'remote-pack', job: view(job) }); } catch { /* window gone */ } };

  function view(job) {
    // What the window sees: never the password, never the job's working paths.
    return { id: job.id, state: job.state, stage: job.stage, done: [...job.done], progress: job.progress ?? null, steps: job.steps ?? [], runUrl: job.runUrl ?? null,
      repository: job.repository ?? null, target: job.target, error: job.error ?? null, errorStage: job.errorStage ?? null, needsManualDelete: job.needsManualDelete ?? null,
      files: job.fileCount ?? null, vhdxBytes: job.vhdxBytes, placed: job.placed ?? null, createdAt: job.createdAt, finishedAt: job.finishedAt ?? null };
  }
  async function save(job) {
    await fs.mkdir(jobDir(job.id), { recursive: true });
    const file = path.join(jobDir(job.id), 'job.json'), temporary = file + '.tmp';
    await fs.writeFile(temporary, JSON.stringify(job, null, 1)); await fs.rename(temporary, file);
    changed(job);
  }
  async function owned() { try { return JSON.parse(await fs.readFile(ownedFile, 'utf8')); } catch (error) { if (error.code === 'ENOENT') return []; throw error; } }
  async function recordOwned(repo) { const list = await owned(); if (!list.includes(repo)) { list.push(repo); await fs.mkdir(root, { recursive: true }); await fs.writeFile(ownedFile, JSON.stringify(list)); } }
  async function forgetOwned(repo) { await fs.writeFile(ownedFile, JSON.stringify((await owned()).filter(item => item !== repo))).catch(() => {}); }

  async function plan({ items, fileSystem = 'NTFS' }) {
    if (!PACK_FILE_SYSTEMS.includes(fileSystem)) throw new Error('Choose NTFS, exFAT or ReFS for a pack.');
    if (!Array.isArray(items) || !items.length || items.some(item => typeof item?.path !== 'string' || !path.isAbsolute(item.path))) throw new Error('Drop or pick at least one file or folder.');
    const target = remotePackTarget(items);
    // Counted with the same walk the upload uses, so the plan and the packed set are the same files.
    const totals = { bytes: 0, files: 0, folders: 0, fileSizes: [] };
    for (const item of items) for await (const entry of walk(item, fs)) {
      if (entry.directory) totals.folders++; else { totals.files++; totals.bytes += entry.bytes; totals.fileSizes.push(entry.bytes); }
    }
    if (!totals.files) throw new Error('The dropped items hold no files to pack.');
    const { sizeBytes } = estimatePackSize(totals, { fileSystem });
    const needs = remotePackNeeds({ inputBytes: totals.bytes, vhdxBytes: sizeBytes });
    const limits = checkRunnerLimits(needs, { localFreeBytes: await freeBytes(target.folder) });
    return { target: target.target, folder: target.folder, base: target.base, fileSystem, files: totals.files, folders: totals.folders, inputBytes: totals.bytes, vhdxBytes: sizeBytes, needs, limits };
  }

  async function start({ items, fileSystem = 'NTFS', account }) {
    const sign = await signIn.status();
    if (sign.state !== 'signed-in') throw new Error('Sign in to GitHub with the repo, workflow and delete_repo permissions first.');
    if (account !== sign.account) throw new Error('Confirm the GitHub account before starting.');
    const planned = await plan({ items, fileSystem });
    if (!planned.limits.ok) throw new Error('This job is over a runner or local limit: ' + planned.limits.checks.filter(check => !check.ok).map(check => check.en).join(', ') + '.');
    const job = { schemaVersion: 1, id: newJobId(), state: 'running', stage: STAGES[0], done: [], items, fileSystem, base: planned.base, target: planned.target, folder: planned.folder,
      vhdxBytes: planned.vhdxBytes, needBytes: planned.needs.runnerPeak, account, createdAt: now() };
    jobs.set(job.id, job); await save(job);
    void drive(job);
    return view(job);
  }

  // ---- stages -----------------------------------------------------------------------------------------------------
  const work = (job, name) => path.join(jobDir(job.id), name);
  const STEP = {
    async encrypt(job, signal) {
      // pack.json first, then the files under files/. The checks list (names and SHA-256) stays on this computer.
      const password = await passwordSource.passwordFor(job.id);
      const meta = work(job, 'pack.json');
      await fs.writeFile(meta, JSON.stringify({ label: job.base, fileSystem: job.fileSystem, vhdxBytes: job.vhdxBytes }));
      const entries = [{ name: 'pack.json', file: meta }, { name: 'files', directory: true }];
      for (const item of job.items) for await (const entry of walk(item, fs)) entries.push({ ...entry, name: 'files/' + zipEntryName(entry.name) });
      const out = createWriteStream(work(job, 'input.huisrc'), { flags: 'w' });
      const cipher = encryptStream(password); cipher.pipe(out);
      const total = entries.reduce((sum, entry) => sum + (entry.bytes ?? 0), 0); let sent = 0;
      const checks = [];
      const hashes = new Map();
      await writeZip(entries.map(entry => entry.file && entry.name !== 'pack.json' ? { ...entry, onChunk: chunk => { const h = hashes.get(entry.name) ?? createHash('sha256'); h.update(chunk); hashes.set(entry.name, h); sent += chunk.length; job.progress = { done: sent, total }; } } : entry),
        buffer => new Promise((resolve, reject) => cipher.write(buffer, error => error ? reject(error) : resolve())), { signal });
      await new Promise((resolve, reject) => { out.once('finish', resolve); out.once('error', reject); cipher.end(); });
      for (const entry of entries) if (entry.file && entry.name !== 'pack.json') checks.push({ name: entry.name.slice('files/'.length), sha256: (hashes.get(entry.name) ?? createHash('sha256')).digest('hex') });
      await fs.writeFile(work(job, 'checks.local.json'), JSON.stringify(checks));
      await fs.rm(meta, { force: true });
      job.fileCount = checks.length;
    },
    async split(job, signal) {
      await fs.rm(work(job, 'in'), { recursive: true, force: true });
      await splitFile(work(job, 'input.huisrc'), work(job, 'in'), { signal, onProgress: (done, total) => { job.progress = { done, total }; } });
      await fs.rm(work(job, 'input.huisrc'), { force: true });
    },
    async repository(job) {
      if (!job.repository) {
        job.repository = await github.createRepository(job.account, neutralRepositoryName());
        await recordOwned(job.repository); await save(job);
      }
      await github.putFile(job.repository, SCRIPT_PATH, packScript(), 'Add packing script');
      await github.putFile(job.repository, WORKFLOW_PATH, packWorkflow(), 'Add packing workflow');
      await github.setSecret(job.repository, 'PACK_PASSWORD', await passwordSource.passwordFor(job.id));
    },
    async upload(job) {
      job.inputTag = 'input-' + job.id.slice(4, 12);
      const dir = work(job, 'in');
      const manifest = assertManifest(JSON.parse(await fs.readFile(path.join(dir, MANIFEST_NAME), 'utf8')));
      if (!(await github.releaseExists(job.repository, job.inputTag))) await github.createRelease(job.repository, job.inputTag, 'input', [path.join(dir, MANIFEST_NAME), ...manifest.parts.map(part => path.join(dir, part.name))]);
      const published = new Map((await github.releaseAssets(job.repository, job.inputTag)).map(asset => [asset.name, asset.size]));
      for (const part of manifest.parts) if (published.get(part.name) !== part.bytes) throw new Error(`${part.name} did not arrive with the right size.`);
      await fs.rm(dir, { recursive: true, force: true });
    },
    async runner(job, signal) {
      job.outputTag = 'output-' + job.id.slice(4, 12);
      if (!job.runId) {
        const before = new Set(((await github.runs(job.repository)) ?? []).map(run => run.databaseId));
        // A brand-new workflow can take a moment before GitHub accepts a dispatch for it.
        for (let attempt = 0; ; attempt++) {
          try { await github.dispatch(job.repository, { input_tag: job.inputTag, output_tag: job.outputTag, need_bytes: String(job.needBytes) }); break; }
          catch (error) { if (attempt >= 8) throw error; await sleep(5000); }
        }
        for (let attempt = 0; !job.runId && attempt < 60; attempt++) {
          signal.throwIfAborted();
          const fresh = ((await github.runs(job.repository)) ?? []).find(run => !before.has(run.databaseId));
          if (fresh) { job.runId = fresh.databaseId; job.runUrl = fresh.url; await save(job); } else await sleep(3000);
        }
        if (!job.runId) throw new Error('GitHub did not start the packing run.');
      }
      for (;;) {
        signal.throwIfAborted();
        const state = await github.run(job.repository, job.runId);
        job.steps = runSteps(state); changed(job);
        if (state.status === 'completed') {
          if (state.conclusion !== 'success') throw new Error(`The runner finished with “${state.conclusion}”. Its public log shows the stage that stopped.`);
          return;
        }
        await sleep(pollMs);
      }
    },
    async download(job) {
      const dir = work(job, 'out');
      await fs.rm(dir, { recursive: true, force: true }); await fs.mkdir(dir, { recursive: true });
      await github.download(job.repository, job.outputTag, dir);
      for (const kind of ['vhdx', 'checks']) {
        const kindDir = path.join(dir, kind); await fs.mkdir(kindDir, { recursive: true });
        for (const name of await fs.readdir(dir)) if (name.startsWith(kind + '-')) await fs.rename(path.join(dir, name), path.join(kindDir, name.slice(kind.length + 1)));
      }
    },
    async rejoin(job, signal) {
      for (const kind of ['vhdx', 'checks']) {
        await fs.rm(work(job, kind + '.huisrc'), { force: true });
        await rejoinParts(path.join(work(job, 'out'), kind), work(job, kind + '.huisrc'), { signal, onProgress: (done, total) => { job.progress = { done, total }; } });
      }
      await fs.rm(work(job, 'out'), { recursive: true, force: true });
    },
    async decrypt(job) {
      const password = await passwordSource.passwordFor(job.id);
      for (const [from, to] of [['vhdx.huisrc', 'pack.vhdx'], ['checks.huisrc', 'checks.remote.json']]) {
        await fs.rm(work(job, to), { force: true });
        await decryptFile(work(job, from), work(job, to), password);
        await fs.rm(work(job, from), { force: true });
      }
    },
    async check(job) {
      const local = JSON.parse(await fs.readFile(work(job, 'checks.local.json'), 'utf8'));
      const remote = new Map(JSON.parse((await fs.readFile(work(job, 'checks.remote.json'), 'utf8')).replace(/^﻿/, '')).map(item => [String(item.name).normalize('NFC'), item.sha256]));
      const wrong = local.filter(item => remote.get(item.name.normalize('NFC')) !== item.sha256);
      if (wrong.length || remote.size !== local.length) throw new Error(`${wrong.length || Math.abs(remote.size - local.length)} files did not match after packing, so the VHDX was not placed.`);
    },
    async place(job) {
      // Never overwrite: if the planned name was taken meanwhile, the next free name is used.
      const { target } = remotePackTarget(job.items);
      await fs.copyFile(work(job, 'pack.vhdx'), target, fsConstants.COPYFILE_EXCL);
      const placed = await fs.stat(target), built = await fs.stat(work(job, 'pack.vhdx'));
      if (placed.size !== built.size) { await fs.rm(target, { force: true }); throw new Error('The placed VHDX has the wrong size, so it was removed.'); }
      job.placed = target;
      await fs.rm(work(job, 'pack.vhdx'), { force: true });
    },
    async cleanup(job) { await removeRepository(job); }
  };

  async function removeRepository(job) {
    if (!job.repository) return;
    if (!(await owned()).includes(job.repository)) throw new Error('This repository was not created by this app, so it is left untouched.');
    try { await github.deleteRepository(job.repository); }
    catch (error) {
      if (await github.repositoryExists(job.repository).catch(() => true)) {
        job.needsManualDelete = `https://github.com/${job.repository}/settings#danger-zone`;
        throw new Error('The temporary repository could not be deleted (the delete_repo permission may be missing). Delete it from its settings page.');
      }
    }
    if (await github.repositoryExists(job.repository)) throw new Error('GitHub still shows the temporary repository after deleting it.');
    await forgetOwned(job.repository);
    job.repositoryDeleted = true; job.needsManualDelete = null;
  }

  async function drive(job) {
    if (running.has(job.id)) return;
    const controller = new AbortController(); running.set(job.id, controller);
    try {
      for (const stage of STAGES) {
        if (job.done.includes(stage)) continue;
        job.stage = stage; job.progress = null; job.state = 'running'; job.error = null; job.errorStage = null; await save(job);
        await STEP[stage](job, controller.signal);
        job.done.push(stage); await save(job);
      }
      job.state = 'done'; job.finishedAt = now();
      await fs.rm(jobDir(job.id), { recursive: true, force: true }).catch(() => {});
      await fs.mkdir(jobDir(job.id), { recursive: true }); await save(job);
    } catch (error) {
      if (controller.signal.aborted) return;
      job.state = 'failed'; job.errorStage = job.stage; job.error = String(error?.message ?? error).slice(0, 400);
      await save(job).catch(() => {});
    } finally { running.delete(job.id); }
  }

  async function cancel(id) {
    const job = await load(id);
    const controller = running.get(id);
    controller?.abort();
    if (job.runId && job.repository) await github.cancelRun(job.repository, job.runId);
    job.state = 'cancelling'; await save(job);
    try { await removeRepository(job); } catch (error) { job.state = 'failed'; job.errorStage = 'cleanup'; job.error = error.message; await save(job); return view(job); }
    // This computer goes back to how it was: only the job's own working files are removed; nothing was placed unless placing had finished.
    await fs.rm(jobDir(job.id), { recursive: true, force: true });
    job.state = 'cancelled'; job.finishedAt = now();
    await fs.mkdir(jobDir(job.id), { recursive: true }); await save(job);
    return view(job);
  }

  async function load(id) {
    if (!JOB_ID.test(id)) throw new Error('Unknown job.');
    if (jobs.has(id)) return jobs.get(id);
    const job = JSON.parse(await fs.readFile(path.join(jobDir(id), 'job.json'), 'utf8'));
    jobs.set(id, job); return job;
  }
  async function list() {
    const ids = await fs.readdir(path.join(root, 'jobs')).catch(() => []);
    const out = [];
    for (const id of ids.filter(name => JOB_ID.test(name))) { try { out.push(await load(id)); } catch { /* a damaged job file is skipped */ } }
    return out.sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  }

  return {
    plan, start, cancel,
    async jobs() { return (await list()).map(view); },
    async retry(id) { const job = await load(id); if (!['failed', 'interrupted'].includes(job.state)) throw new Error('Only a failed job can be retried.'); void drive(job); return view(job); },
    async cleanUp(id) { const job = await load(id); if (running.has(id)) throw new Error('Cancel the job first.'); return cancel(job.id); },
    /** On start-up: a job that was running when the app closed waits for Retry rather than resuming on its own. */
    async recover() { for (const job of await list()) if (['running', 'cancelling'].includes(job.state) && !running.has(job.id)) { job.state = 'interrupted'; job.error = 'The app closed during this stage. Retry carries on from the last finished stage.'; job.errorStage = job.stage; await save(job); } },
    requiredScopes: REQUIRED_SCOPES,
    get pending() { return running.size; },
    stopAll() { for (const controller of running.values()) controller.abort(); }
  };
}

export { PART_BYTES };
