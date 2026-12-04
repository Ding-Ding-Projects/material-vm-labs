// Visitor self-approval for a Java server's whitelist: codes, limits, bindings, eligibility,
// native whitelist write and readback, and the loopback-only approval page. Runs against
// temporary folders; no Minecraft server is started.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const A = require('../companion/src/shared/minecraft-whitelist-approval.js');

const STEVE = { uuid: '069a79f4-44e9-4726-a5be-fca90e38aaf5', name: 'Steve' };
const ALEX = { uuid: '61699b2e-d327-4a01-9f1e-0ea8c3f06bc6', name: 'Alex' };

function setup({ ops = [], bans = [], allow = [], reloadOk = true } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'mvl-approval-'));
  const dirs = { 'survival-a1': path.join(root, 'survival'), 'creative-b2': path.join(root, 'creative') };
  for (const d of Object.values(dirs)) {
    fs.mkdirSync(d);
    fs.writeFileSync(path.join(d, 'ops.json'), JSON.stringify(ops));
    fs.writeFileSync(path.join(d, 'banned-players.json'), JSON.stringify(bans));
    fs.writeFileSync(path.join(d, 'whitelist.json'), JSON.stringify(allow));
  }
  const clock = { t: Date.parse('2026-12-03T10:00:00Z') };
  const reloads = [];
  const svc = A.createWhitelistApproval({ stateDir: path.join(root, 'state'), serverDir: (id) => dirs[id], reload: async (id) => { reloads.push(id); return { ok: reloadOk, running: true }; }, reserved: ['Admin'], now: () => clock.t });
  const allowlist = (id = 'survival-a1') => JSON.parse(fs.readFileSync(path.join(dirs[id], 'whitelist.json'), 'utf8'));
  return { root, dirs, clock, svc, reloads, allowlist };
}

test('the capability is reported as unavailable with the exact reason until a disconnect-message plugin exists', () => {
  const java = A.capability({ edition: 'java', flavour: 'paper', onlineMode: true });
  assert.equal(java.available, false);
  assert.equal(java.coreReady, true);
  assert.match(java.reason, /server plugin/);
  assert.match(A.capability({ edition: 'java', flavour: 'vanilla', onlineMode: false }).reason, /online-mode=true/);
  assert.match(A.capability({ edition: 'bedrock', flavour: 'bedrock', onlineMode: true }).reason, /Bedrock/);
});

test('rejected joins are read from the server log, with or without a profile id', () => {
  assert.deepEqual(A.parseRejectedJoin('[10:00:00] [Server thread/INFO]: Disconnecting com.mojang.authlib.GameProfile@1a2b3c[id=069a79f4-44e9-4726-a5be-fca90e38aaf5,name=Steve,properties={},legacy=false] (/203.0.113.5:50123): You are not white-listed on this server!'), STEVE);
  assert.deepEqual(A.parseRejectedJoin('[10:00:00] [Server thread/INFO]: Disconnecting Steve (/203.0.113.5:50123): You are not white-listed on this server!'), { name: 'Steve' });
  assert.deepEqual(A.parseRejectedJoin('[10:00:00] [Server thread/INFO]: Steve (/203.0.113.5:50123) lost connection: You are not white-listed on this server!'), { name: 'Steve' });
  assert.equal(A.parseRejectedJoin('<Steve> You are not white-listed on this server!'), null, 'chat cannot fake a refused join');
  assert.equal(A.parseRejectedJoin('[Server thread/INFO]: Steve joined the game'), null);
});

test('the disconnect message carries the code and expiry and never a link', () => {
  const msg = A.disconnectMessage('7K3M9Q2R', Date.now() + 600e3);
  assert.match(msg, /7K3M9Q2R/);
  assert.match(msg, /10 minutes/);
  assert.doesNotMatch(msg, /https?:|www\.|\.com|\//);
});

test('a code approves only its own player on its own server, once', async () => {
  const { svc, allowlist, reloads } = setup();
  assert.equal((await svc.issue('survival-a1', STEVE)).ok, false, 'off by default');
  const { pageId } = await svc.configure('survival-a1', { enabled: true });
  const other = await svc.configure('creative-b2', { enabled: true });
  const { code } = await svc.issue('survival-a1', STEVE);
  assert.match(code, /^[0-9A-HJKMNP-TV-Z]{8}$/);
  assert.equal((await svc.redeem({ pageId: other.pageId, code, client: '1' })).ok, false, 'wrong server');
  const ok = await svc.redeem({ pageId, code: code.toLowerCase().replace(/(....)/, '$1-'), client: '1' });
  assert.equal(ok.ok, true, ok.message);
  assert.deepEqual(allowlist().map((r) => r.uuid), [STEVE.uuid], 'only the bound profile is written');
  assert.deepEqual(reloads, ['survival-a1']);
  assert.equal((await svc.redeem({ pageId, code, client: '1' })).ok, false, 'replay');
  const status = await svc.status('survival-a1');
  assert.ok(status.history.some((h) => h.event === 'approved' && h.player === 'Steve'));
  assert.ok(!JSON.stringify(status).includes(code), 'history never holds the code');
});

test('codes expire, are throttled, and disabling invalidates them', async () => {
  const { svc, clock } = setup();
  const { pageId } = await svc.configure('survival-a1', { enabled: true, ttlSeconds: 120 });
  const first = await svc.issue('survival-a1', STEVE);
  assert.equal((await svc.issue('survival-a1', STEVE)).throttled, true, 'one code per player per minute');
  clock.t += 121e3;
  assert.equal((await svc.redeem({ pageId, code: first.code, client: '2' })).ok, false, 'expired');
  const second = await svc.issue('survival-a1', STEVE);
  await svc.configure('survival-a1', { enabled: false });
  await svc.configure('survival-a1', { enabled: true, ttlSeconds: 120 });
  assert.equal((await svc.redeem({ pageId, code: second.code, client: '3' })).ok, false, 'disabled codes stay dead');
  await assert.rejects(svc.configure('survival-a1', { enabled: true, ttlSeconds: 30 }), /between 2 and 30 minutes/);
});

test('guessing is rate limited per visitor', async () => {
  const { svc } = setup();
  const { pageId } = await svc.configure('survival-a1', { enabled: true });
  for (let i = 0; i < 5; i += 1) assert.equal((await svc.redeem({ pageId, code: 'AAAAAAAA', client: '9' })).ok, false);
  const r = await svc.redeem({ pageId, code: 'AAAAAAAA', client: '9' });
  assert.equal(r.throttled, true);
});

test('banned, operator, reserved and conflicting players cannot self-approve', async () => {
  for (const [label, opts, who] of [
    ['banned', { bans: [{ uuid: STEVE.uuid, name: 'Steve' }] }, STEVE],
    ['operator', { ops: [{ uuid: STEVE.uuid, name: 'Steve', level: 4 }] }, STEVE],
    ['reserved', {}, { uuid: ALEX.uuid, name: 'Admin' }],
    ['name taken by another profile', { allow: [{ uuid: ALEX.uuid, name: 'Steve' }] }, STEVE]
  ]) {
    const { svc, allowlist } = setup(opts);
    const { pageId } = await svc.configure('survival-a1', { enabled: true });
    const { code } = await svc.issue('survival-a1', who);
    const before = JSON.stringify(allowlist());
    const r = await svc.redeem({ pageId, code, client: label });
    assert.equal(r.ok, false, label);
    assert.doesNotMatch(r.message, /ban|operator/i, 'the answer does not reveal why');
    assert.equal(JSON.stringify(allowlist()), before, `${label}: whitelist untouched`);
  }
});

test('two requests with the same code cannot both apply', async () => {
  const { svc } = setup();
  const { pageId } = await svc.configure('survival-a1', { enabled: true });
  const { code } = await svc.issue('survival-a1', STEVE);
  const results = await Promise.all([svc.redeem({ pageId, code, client: 'a' }), svc.redeem({ pageId, code, client: 'b' })]);
  assert.deepEqual(results.map((r) => r.ok).sort(), [false, true]);
});

test('a refused join without a verified profile id gets no code', async () => {
  const { svc } = setup();
  await svc.configure('survival-a1', { enabled: true });
  assert.equal((await svc.issue('survival-a1', { name: 'Steve' })).ok, false);
  await assert.rejects(svc.issue('../etc', STEVE), /Unknown server/);
});

test('the approval page listens on loopback only unless exposure is chosen, and serves only its own path', async () => {
  const { svc } = setup();
  const { pageId } = await svc.configure('survival-a1', { enabled: true });
  await assert.rejects(A.createVisitorServer(svc, { host: '0.0.0.0' }), /127\.0\.0\.1/);
  const vs = await A.createVisitorServer(svc);
  try {
    assert.equal(vs.host, '127.0.0.1');
    const base = `http://127.0.0.1:${vs.port}`;
    const get = await fetch(`${base}/join/${pageId}`);
    assert.equal(get.status, 200);
    assert.match(get.headers.get('content-security-policy'), /default-src 'none'/);
    const html = await get.text();
    assert.match(html, /Approval code/);
    assert.match(html, /批准碼/);
    assert.equal((await fetch(`${base}/admin`)).status, 404);
    assert.equal((await fetch(`${base}/join/${pageId}`, { method: 'DELETE' })).status, 405);
    const { code } = await svc.issue('survival-a1', STEVE);
    const post = await fetch(`${base}/join/${pageId}`, { method: 'POST', body: new URLSearchParams({ code }) });
    assert.match(await post.text(), /Approved for Steve/);
    const big = await fetch(`${base}/join/${pageId}`, { method: 'POST', body: 'code=' + 'A'.repeat(2000) }).catch(() => ({ status: 413 }));
    assert.equal(big.status, 413);
  } finally { await vs.close(); }
});
