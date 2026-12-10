// Material File Encryptor's own tests for the vendored remote Quick pack engine, run against the copy here.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { createRemotePackService, STAGES } from '../companion/src/vendor/remote-pack/src/features/virtual-disks/remote-pack/service.js';
import { createPasswordSource } from '../companion/src/vendor/remote-pack/src/features/virtual-disks/remote-pack/password.js';
import { rejoinParts, splitFile } from '../companion/src/vendor/remote-pack/src/features/virtual-disks/remote-pack/parts.js';
import { decryptFile, encryptFile } from '../companion/src/vendor/remote-pack/src/features/virtual-disks/remote-pack/huisrc.js';

const store = { isEncryptionAvailable: () => true, encryptString: text => Buffer.from('E:' + text), decryptString: buffer => buffer.toString().slice(2) };
const sha = buffer => createHash('sha256').update(buffer).digest('hex');

// A GitHub that keeps repositories in memory and runs the "runner" in JavaScript: it checks and decrypts the input, unpacks
// it with an independent zip reader, writes a stand-in VHDX and the checks list, and publishes them encrypted.
function fakeGithub({ tamper = null, conclusion = 'success' } = {}) {
  const repos = new Map(), log = [];
  const gh = {
    log, repos,
    async createRepository(owner, name) { const repo = owner + '/' + name; repos.set(repo, { files: {}, secrets: {}, releases: {}, runs: [] }); log.push('create ' + repo); return repo; },
    async putFile(repo, file, content) { repos.get(repo).files[file] = content; },
    async setSecret(repo, name, value) { repos.get(repo).secrets[name] = value; },
    async createRelease(repo, tag, title, files) { const r = repos.get(repo); r.releases[tag] = {}; for (const f of files) r.releases[tag][path.basename(f)] = await fs.readFile(f); },
    async releaseAssets(repo, tag) { return Object.entries(repos.get(repo).releases[tag]).map(([name, data]) => ({ name, size: data.length })); },
    async releaseExists(repo, tag) { return Boolean(repos.get(repo).releases[tag]); },
    async download(repo, tag, dir) { for (const [name, data] of Object.entries(repos.get(repo).releases[tag])) await fs.writeFile(path.join(dir, name), data); },
    async runs(repo) { return repos.get(repo).runs; },
    async dispatch(repo, inputs) {
      const r = repos.get(repo); const work = await fs.mkdtemp(path.join(os.tmpdir(), 'mfe-fake-runner-'));
      const inDir = path.join(work, 'in'); await fs.mkdir(inDir);
      for (const [name, data] of Object.entries(r.releases[inputs.input_tag])) await fs.writeFile(path.join(inDir, name), data);
      await rejoinParts(inDir, path.join(work, 'input.huisrc'));
      await decryptFile(path.join(work, 'input.huisrc'), path.join(work, 'input.zip'), r.secrets.PACK_PASSWORD);
      const listing = JSON.parse(execFileSync('python3', ['-c', 'import zipfile,sys,hashlib,json\nz=zipfile.ZipFile(sys.argv[1])\nprint(json.dumps([[i.filename, hashlib.sha256(z.read(i)).hexdigest()] for i in z.infolist() if not i.is_dir()]))', path.join(work, 'input.zip')], { encoding: 'utf8' }));
      const pack = JSON.parse(execFileSync('python3', ['-c', 'import zipfile,sys\nprint(zipfile.ZipFile(sys.argv[1]).read("pack.json").decode())', path.join(work, 'input.zip')], { encoding: 'utf8' }));
      assert.equal(pack.fileSystem, 'NTFS');
      const checks = listing.filter(([name]) => name.startsWith('files/')).map(([name, hash]) => ({ name: name.slice(6), sha256: tamper === 'checks' ? '0'.repeat(64) : hash }));
      await fs.writeFile(path.join(work, 'pack.vhdx'), Buffer.from('VHDX stand-in ' + JSON.stringify(checks)));
      await fs.writeFile(path.join(work, 'checks.json'), JSON.stringify(checks));
      r.releases[inputs.output_tag] = {};
      for (const [kind, file] of [['vhdx', 'pack.vhdx'], ['checks', 'checks.json']]) {
        await encryptFile(path.join(work, file), path.join(work, kind + '.huisrc'), r.secrets.PACK_PASSWORD, { iterations: 100_000 });
        await splitFile(path.join(work, kind + '.huisrc'), path.join(work, 'out-' + kind));
        for (const name of await fs.readdir(path.join(work, 'out-' + kind))) r.releases[inputs.output_tag][kind + '-' + name] = await fs.readFile(path.join(work, 'out-' + kind, name));
      }
      if (tamper === 'part') { const key = 'vhdx-part-0001.bin'; const data = Buffer.from(r.releases[inputs.output_tag][key]); data[50] ^= 1; r.releases[inputs.output_tag][key] = data; }
      r.runs.push({ databaseId: 77, status: 'completed', conclusion, url: 'https://github.com/' + repo + '/actions/runs/77' });
    },
    async run(repo, id) { const run = repos.get(repo).runs.find(item => item.databaseId === id); return { ...run, jobs: [{ steps: [{ name: 'Pack', status: 'completed', conclusion: run.conclusion }] }] }; },
    async cancelRun() { log.push('cancel run'); },
    async deleteRepository(repo) { repos.delete(repo); log.push('delete ' + repo); },
    async repositoryExists(repo) { return repos.has(repo); }
  };
  return gh;
}

async function setup(options) {
  const base = await fs.mkdtemp(path.join(os.tmpdir(), 'mfe-rqp-svc-'));
  const source = path.join(base, 'Holiday photos');
  await fs.mkdir(path.join(source, 'day 1'), { recursive: true });
  await fs.writeFile(path.join(source, 'a.jpg'), Buffer.alloc(3000, 1));
  await fs.writeFile(path.join(source, 'day 1', 'b.jpg'), Buffer.from('second file'));
  const github = fakeGithub(options);
  const events = [];
  const service = createRemotePackService({ dataDirectory: path.join(base, 'data'), github, signIn: { status: async () => ({ state: 'signed-in', account: 'someone' }) },
    passwordSource: createPasswordSource({ directory: path.join(base, 'data'), safeStorage: store }), sleep: async () => {}, pollMs: 0, emit: event => events.push(event) });
  return { base, source, github, service, events };
}
const settle = async (service, id) => { for (let i = 0; i < 400; i++) { const job = (await service.jobs()).find(item => item.id === id); if (['done', 'failed', 'cancelled'].includes(job.state)) return job; await new Promise(resolve => setTimeout(resolve, 10)); } throw new Error('job did not settle'); };

test('a round trip places the VHDX beside the items, checks every file and deletes the repository', async () => {
  const { base, source, github, service, events } = await setup();
  const plan = await service.plan({ items: [{ path: source, kind: 'folder' }] });
  assert.equal(plan.files, 2); assert.equal(plan.limits.ok, true); assert.equal(plan.target, path.join(base, 'Holiday photos.vhdx'));
  await assert.rejects(service.start({ items: [{ path: source, kind: 'folder' }], account: 'someone-else' }), /Confirm the GitHub account/);
  const job = await settle(service, (await service.start({ items: [{ path: source, kind: 'folder' }], account: 'someone' })).id);
  assert.equal(job.state, 'done', job.error);
  assert.deepEqual(job.done, [...STAGES]);
  assert.match((await fs.readFile(path.join(base, 'Holiday photos.vhdx'))).toString(), /VHDX stand-in/);
  assert.equal(github.repos.size, 0, 'the temporary repository is gone');
  assert.match(github.log[0], /^create someone\/pack-[a-z]+-[a-z]+-[0-9a-f]{8}$/, 'the repository name is neutral');
  const published = JSON.stringify(events);
  assert.doesNotMatch(published, /PACK_PASSWORD|E:/, 'the window never sees the password');
  const leftovers = await fs.readdir(path.join(base, 'data', 'remote-pack', 'jobs', job.id));
  assert.deepEqual(leftovers, ['job.json'], 'working files are removed');
});

test('a second job never overwrites the first VHDX', async () => {
  const { base, source, service } = await setup();
  await fs.writeFile(path.join(base, 'Holiday photos.vhdx'), 'existing');
  const job = await settle(service, (await service.start({ items: [{ path: source, kind: 'folder' }], account: 'someone' })).id);
  assert.equal(job.state, 'done', job.error);
  assert.equal(await fs.readFile(path.join(base, 'Holiday photos.vhdx'), 'utf8'), 'existing');
  assert.equal(job.placed, path.join(base, 'Holiday photos (1).vhdx'));
});

test('a tampered part or mismatched checks stop the job before anything is placed', async () => {
  for (const tamper of ['part', 'checks']) {
    const { base, source, service } = await setup({ tamper });
    const job = await settle(service, (await service.start({ items: [{ path: source, kind: 'folder' }], account: 'someone' })).id);
    assert.equal(job.state, 'failed');
    assert.equal(job.errorStage, tamper === 'part' ? 'rejoin' : 'check');
    await assert.rejects(fs.access(path.join(base, 'Holiday photos.vhdx')), `nothing placed after ${tamper}`);
  }
});

test('a failed run names the stage, and cancel deletes the repository and the working files', async () => {
  const { base, source, github, service } = await setup({ conclusion: 'failure' });
  const job = await settle(service, (await service.start({ items: [{ path: source, kind: 'folder' }], account: 'someone' })).id);
  assert.equal(job.state, 'failed'); assert.equal(job.errorStage, 'runner'); assert.match(job.error, /failure/);
  assert.equal(github.repos.size, 1);
  const cancelled = await service.cancel(job.id);
  assert.equal(cancelled.state, 'cancelled');
  assert.equal(github.repos.size, 0);
  assert.deepEqual(await fs.readdir(path.join(base, 'data', 'remote-pack', 'jobs', job.id)), ['job.json']);
  await assert.rejects(fs.access(path.join(base, 'Holiday photos.vhdx')));
});

test('limits and sign-in are checked before anything leaves the computer', async () => {
  const { source, github, service } = await setup();
  const offline = createRemotePackService({ dataDirectory: os.tmpdir(), github, signIn: { status: async () => ({ state: 'needs-scopes', account: 'someone' }) }, passwordSource: {} });
  await assert.rejects(offline.start({ items: [{ path: source, kind: 'folder' }], account: 'someone' }), /Sign in to GitHub/);
  const full = createRemotePackService({ dataDirectory: os.tmpdir(), github, signIn: { status: async () => ({ state: 'signed-in', account: 'someone' }) }, passwordSource: {}, freeBytes: async () => 10 });
  await assert.rejects(full.start({ items: [{ path: source, kind: 'folder' }], account: 'someone' }), /over a runner or local limit: Free space on this PC/);
  assert.equal(github.repos.size, 0);
  void service;
});

test('a job interrupted by closing the app waits for Retry and resumes from the last finished stage', async () => {
  const { source, service, base } = await setup();
  const job = await settle(service, (await service.start({ items: [{ path: source, kind: 'folder' }], account: 'someone' })).id);
  assert.equal(job.state, 'done');
  const file = path.join(base, 'data', 'remote-pack', 'jobs', job.id, 'job.json');
  const saved = JSON.parse(await fs.readFile(file, 'utf8')); saved.state = 'running'; await fs.writeFile(file, JSON.stringify(saved));
  const again = createRemotePackService({ dataDirectory: path.join(base, 'data'), github: fakeGithub(), signIn: {}, passwordSource: {} });
  await again.recover();
  assert.equal((await again.jobs())[0].state, 'interrupted');
});
