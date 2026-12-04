'use strict';
// Visitor self-approval for a Java server's native whitelist.
//
// Flow: a visitor who is not on the whitelist tries to join; the server's own log line for that
// rejected join (the trusted join path, read from the process this app owns) gives the exact
// profile; this module issues a one-time, short-lived code bound to that server and profile; the
// visitor types the code into the approval page, whose address the operator shares separately;
// the module rechecks bans and operator status, writes only that profile to whitelist.json, asks
// the server to reload it, and reads the file back before saying "approved".
//
// What is not here: showing the code in the server's disconnect message. Vanilla Java sends a
// fixed translated whitelist message and Paper/Spigot only allow one static text, so a per-player
// code needs a server plugin that this repository does not ship yet. Until it does,
// `capability()` reports the flow as unavailable with that reason, and operators approve players
// by hand in the Players tab. Nothing is exposed beyond 127.0.0.1 unless the caller asks for it.
const crypto = require('node:crypto');
const fsp = require('node:fs/promises');
const http = require('node:http');
const path = require('node:path');
const players = require('./minecraft-players');

const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'; // Crockford base 32: no I, L, O or U
const CODE_LENGTH = 8;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NAME = /^[A-Za-z0-9_]{1,16}$/;
const SERVER_ID = /^[a-z0-9][a-z0-9-]{0,63}$/;
const DEFAULTS = Object.freeze({ ttlSeconds: 600, issueGapSeconds: 60, issuePerServerPerHour: 60, redeemPerClientPer10Min: 5, redeemFailuresPerServerPer10Min: 50 });
const LIMITS = Object.freeze({ ttlSeconds: [120, 1800] });
const URL_LIKE = /(https?:\/\/|www\.|\b[a-z0-9-]+\.(com|net|org|uk|io|dev|app|gg|me)\b|\/[a-z0-9_-]+\/)/i;

const DISCONNECT_UNAVAILABLE = 'Showing a code in the whitelist disconnect message needs a server plugin that Material VM Labs does not ship yet. Vanilla Java sends a fixed, translated message, and Paper or Spigot allow only one static text, so a per-player code cannot be shown. Approve players by hand in the Players tab.';

function capability({ edition, flavour, onlineMode }) {
  if (edition === 'bedrock') return { available: false, reason: 'Bedrock Dedicated Server has no safe way to show a per-player code when it refuses a join, so self-approval is not offered for Bedrock. Use the allowlist controls.' };
  if (onlineMode !== true) return { available: false, reason: 'With online-mode off, player identities are not verified by Mojang, so a code could approve someone pretending to be another player. Self-approval needs online-mode=true.' };
  if (!['vanilla', 'paper'].includes(flavour)) return { available: false, reason: 'Unknown server flavour.' };
  return { available: false, reason: DISCONNECT_UNAVAILABLE, coreReady: true };
}

// Reads one Java server log line and returns the refused profile, or null. Recognised shapes:
//   Disconnecting com.mojang.authlib.GameProfile@1a2b[id=<uuid>,name=Steve,...] (/1.2.3.4:5): You are not white-listed on this server!
//   Disconnecting Steve (/1.2.3.4:5): You are not white-listed on this server!
//   Steve (/1.2.3.4:5) lost connection: You are not white-listed on this server!
// A line without a UUID gives { name } only; issuing a code then needs the UUID from the
// server's usercache.json, which is looked up by the caller.
function parseRejectedJoin(line) {
  if (typeof line !== 'string' || line.length > 4096 || !/not white-?listed on this server/i.test(line)) return null;
  const profile = /GameProfile@[0-9a-f]+\[id=([0-9a-f-]{36}),name=([A-Za-z0-9_]{1,16})[,\]]/i.exec(line);
  if (profile && UUID.test(profile[1])) return { uuid: profile[1].toLowerCase(), name: profile[2] };
  const plain = /(?:Disconnecting|INFO\]:)\s+([A-Za-z0-9_]{1,16}) \(\/[^)]{1,80}\)(?: lost connection)?:/.exec(line);
  return plain ? { name: plain[1] } : null;
}

function disconnectMessage(code, expiresAt) {
  const minutes = Math.max(1, Math.round((expiresAt - Date.now()) / 60000));
  const text = `You are not on this server's whitelist yet. Your approval code is ${code}. It works once and expires in ${minutes} minutes. Enter it on the approval page the server owner gave you.`;
  if (URL_LIKE.test(text)) throw new Error('A disconnect message must not contain a link.');
  return text;
}

const normaliseCode = (s) => String(s || '').toUpperCase().replace(/[\s-]/g, '').replace(/[IL]/g, '1').replace(/O/g, '0');

class Window {
  constructor() { this.hits = new Map(); }
  count(key, now, spanMs) { const list = (this.hits.get(key) || []).filter((t) => now - t < spanMs); this.hits.set(key, list); return list.length; }
  add(key, now) { const list = this.hits.get(key) || []; list.push(now); this.hits.set(key, list); }
}

// stateDir holds approval.json (settings, a per-server public page id and a history with no
// codes in it). serverDir(serverId) gives the server folder with whitelist.json, ops.json and
// banned-players.json. reload(serverId) asks a running server to re-read the whitelist and
// resolves to { ok, running } - it may be a no-op when the server is stopped.
function createWhitelistApproval({ stateDir, serverDir, reload, reserved = [], now = () => Date.now(), random = crypto.randomBytes }) {
  if (typeof stateDir !== 'string' || typeof serverDir !== 'function' || typeof reload !== 'function') throw new Error('stateDir, serverDir and reload are required.');
  const file = path.join(stateDir, 'approval.json');
  const codes = new Map(); // hash -> { serverId, uuid, name, expiresAt }
  const issued = new Window(), attempts = new Window(), failures = new Window();
  const reservedSet = new Set(reserved.map((s) => String(s).toLowerCase()));
  let state = null;
  const pepper = random(32);
  const hash = (serverId, code) => crypto.createHmac('sha256', pepper).update(serverId + '\0' + code).digest('hex');

  async function load() {
    if (state) return state;
    try { state = JSON.parse(await fsp.readFile(file, 'utf8')); } catch (e) { if (e.code !== 'ENOENT') throw e; state = { version: 1, servers: {} }; }
    if (state.version !== 1 || typeof state.servers !== 'object') throw new Error('approval.json is not a version 1 settings file.');
    return state;
  }
  async function save() {
    await fsp.mkdir(stateDir, { recursive: true });
    const temp = file + '.' + crypto.randomUUID();
    await fsp.writeFile(temp, JSON.stringify(state, null, 2) + '\n', { flag: 'wx' });
    await fsp.rename(temp, file);
  }
  function record(serverId, event, detail = {}) {
    const s = state.servers[serverId];
    s.history.push({ at: new Date(now()).toISOString(), event, ...detail });
    if (s.history.length > 500) s.history.splice(0, s.history.length - 500);
  }
  const checkId = (serverId) => { if (typeof serverId !== 'string' || !SERVER_ID.test(serverId)) throw new Error('Unknown server.'); };
  function dropCodes(serverId) { for (const [k, v] of codes) if (v.serverId === serverId) codes.delete(k); }

  async function configure(serverId, { enabled, ttlSeconds }) {
    checkId(serverId);
    if (typeof enabled !== 'boolean') throw new Error('Choose on or off.');
    const ttl = ttlSeconds == null ? DEFAULTS.ttlSeconds : ttlSeconds;
    if (!Number.isInteger(ttl) || ttl < LIMITS.ttlSeconds[0] || ttl > LIMITS.ttlSeconds[1]) throw new Error('Codes must last between 2 and 30 minutes.');
    await load();
    const s = state.servers[serverId] ||= { enabled: false, ttlSeconds: DEFAULTS.ttlSeconds, pageId: crypto.randomBytes(12).toString('base64url'), history: [] };
    s.enabled = enabled; s.ttlSeconds = ttl;
    if (!enabled) dropCodes(serverId);
    record(serverId, enabled ? 'enabled' : 'disabled', { ttlSeconds: ttl });
    await save();
    return { enabled: s.enabled, ttlSeconds: s.ttlSeconds, pageId: s.pageId };
  }

  async function invalidate(serverId) {
    checkId(serverId); await load();
    if (!state.servers[serverId]) throw new Error('Self-approval was never set up for this server.');
    dropCodes(serverId); record(serverId, 'codes invalidated'); await save();
    return { ok: true };
  }

  // Called from the trusted join path only, never from the visitor page.
  async function issue(serverId, profile) {
    checkId(serverId); await load();
    const s = state.servers[serverId];
    if (!s || !s.enabled) return { ok: false, reason: 'Self-approval is off for this server.' };
    if (!profile || !UUID.test(profile.uuid || '') || !NAME.test(profile.name || '')) return { ok: false, reason: 'The refused join did not include a verifiable player profile.' };
    const t = now(), uuid = profile.uuid.toLowerCase();
    for (const v of codes.values()) if (v.serverId === serverId && v.uuid === uuid && v.expiresAt > t && t - v.issuedAt < DEFAULTS.issueGapSeconds * 1000) return { ok: false, reason: 'A code was issued to this player less than a minute ago.', throttled: true };
    if (issued.count(serverId, t, 3600e3) >= DEFAULTS.issuePerServerPerHour) return { ok: false, reason: 'Too many codes were issued for this server in the last hour.', throttled: true };
    for (const [k, v] of codes) if (v.serverId === serverId && v.uuid === uuid) codes.delete(k); // one live code per player
    const bytes = random(CODE_LENGTH);
    let code = '';
    for (let i = 0; i < CODE_LENGTH; i += 1) code += ALPHABET[bytes[i] % 32];
    const expiresAt = t + s.ttlSeconds * 1000;
    codes.set(hash(serverId, code), { serverId, uuid, name: profile.name, issuedAt: t, expiresAt });
    issued.add(serverId, t);
    record(serverId, 'code issued', { player: profile.name });
    await save();
    return { ok: true, code, expiresAt };
  }

  // The visitor page calls this with the page id from its own address and the typed code. The
  // visitor never names a server or a player. Every refusal gives the same plain answer.
  async function redeem({ pageId, code, client }) {
    await load();
    const t = now();
    const NO = { ok: false, message: 'That code did not work. Codes work once and expire after a few minutes. Try joining the server again to get a new one.' };
    const serverId = Object.keys(state.servers).find((id) => state.servers[id].pageId === pageId);
    const clientKey = 'c:' + String(client || 'unknown').slice(0, 64);
    if (attempts.count(clientKey, t, 600e3) >= DEFAULTS.redeemPerClientPer10Min) return { ok: false, throttled: true, message: 'Too many tries. Wait ten minutes and try again.' };
    attempts.add(clientKey, t);
    if (!serverId || !state.servers[serverId].enabled) return NO;
    if (failures.count(serverId, t, 600e3) >= DEFAULTS.redeemFailuresPerServerPer10Min) return { ok: false, throttled: true, message: 'This approval page is resting after many wrong codes. Try again later.' };
    const clean = normaliseCode(code);
    const key = /^[0-9A-Z]{8}$/.test(clean) ? hash(serverId, clean) : null;
    const entry = key && codes.get(key);
    if (!entry || entry.serverId !== serverId) { failures.add(serverId, t); record(serverId, 'wrong code'); await save(); return NO; }
    codes.delete(key); // consumed before any await, so a second request with the same code fails
    if (entry.expiresAt <= t) { record(serverId, 'expired code', { player: entry.name }); await save(); return NO; }
    const dir = serverDir(serverId);
    const [bans, ops] = await Promise.all([players.read(dir, 'bans'), players.read(dir, 'operators')]);
    const same = (row) => typeof row?.uuid === 'string' && row.uuid.toLowerCase() === entry.uuid;
    const named = (row) => typeof row?.name === 'string' && row.name.toLowerCase() === entry.name.toLowerCase();
    if (bans.rows.some((r) => same(r) || named(r)) || ops.rows.some((r) => same(r) || named(r)) || reservedSet.has(entry.uuid) || reservedSet.has(entry.name.toLowerCase())) {
      record(serverId, 'refused at redemption', { player: entry.name }); await save(); return NO;
    }
    let list = await players.read(dir, 'allowlist');
    const conflict = list.rows.find((r) => named(r) && !same(r));
    if (conflict) { record(serverId, 'refused: name belongs to another profile', { player: entry.name }); await save(); return NO; }
    if (!list.rows.some(same)) list = await players.change(dir, { group: 'allowlist', operation: 'save', uuid: entry.uuid, name: entry.name, revision: list.revision });
    let reloaded;
    try { reloaded = await reload(serverId); } catch (e) { reloaded = { ok: false, error: e.message }; }
    const readBack = (await players.read(dir, 'allowlist')).rows.some(same);
    if (!readBack) { record(serverId, 'approval failed readback', { player: entry.name }); await save(); return { ok: false, message: 'The approval could not be saved. Ask the server owner to add you by hand.' }; }
    record(serverId, 'approved', { player: entry.name, reloaded: reloaded && reloaded.ok === true, running: !!(reloaded && reloaded.running) });
    await save();
    return { ok: true, message: `Approved for ${entry.name}. Join the server again.`, reloadPending: !(reloaded && reloaded.ok) };
  }

  async function status(serverId) {
    checkId(serverId); await load();
    const s = state.servers[serverId];
    if (!s) return { configured: false };
    const t = now();
    return { configured: true, enabled: s.enabled, ttlSeconds: s.ttlSeconds, pageId: s.pageId, liveCodes: [...codes.values()].filter((v) => v.serverId === serverId && v.expiresAt > t).length, history: s.history.slice(-50) };
  }

  return { configure, invalidate, issue, redeem, status };
}

// ---------- the visitor page ----------
const PAGE_CSP = "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'";
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function page(result) {
  const note = result ? `<p role="status" class="${result.ok ? 'ok' : 'bad'}">${esc(result.message)}</p>` : '';
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>Join the server</title>
<style>body{font:18px/1.5 system-ui,sans-serif;margin:0;padding:24px;max-width:34rem;color:#1d1b20;background:#fef7ff}h1{font-size:28px}label{display:block;font-weight:600;margin:16px 0 8px}input{font:inherit;font-size:24px;letter-spacing:.15em;width:100%;box-sizing:border-box;min-height:48px;padding:8px 12px;border:2px solid #79747e;border-radius:12px}button{font:inherit;min-height:48px;min-width:48px;margin-top:16px;padding:0 24px;border:0;border-radius:24px;background:#6750a4;color:#fff}.ok{color:#146c2e}.bad{color:#b3261e}:focus-visible{outline:3px solid #6750a4;outline-offset:2px}@media (prefers-color-scheme:dark){body{background:#141218;color:#e6e0e9}input{background:#1d1b20;color:#e6e0e9}}</style></head>
<body><main><h1>Join the server <span lang="yue-Hant-HK">· 加入伺服器</span></h1>
<p>Try to join the server once. It will refuse you and show an approval code. Type that code here.</p>
<p lang="yue-Hant-HK">先試下入一次伺服器。佢會拒絕你，再顯示一個批准碼。將個碼打喺呢度。</p>
${note}<form method="post" autocomplete="off"><label for="code">Approval code · 批准碼</label><input id="code" name="code" inputmode="text" autocapitalize="characters" maxlength="12" required pattern="[0-9A-Za-z\\- ]{8,12}"><button type="submit">Approve me · 批准我</button></form></main></body></html>`;
}

// Serves only GET and POST on /join/<pageId>. Binds 127.0.0.1 unless exposeOnNetwork is true.
async function createVisitorServer(service, { host = '127.0.0.1', port = 0, exposeOnNetwork = false } = {}) {
  const loopback = host === '127.0.0.1' || host === '::1' || host === 'localhost';
  if (!loopback && exposeOnNetwork !== true) throw new Error('The approval page listens on 127.0.0.1 unless you choose to expose it.');
  const server = http.createServer((req, res) => {
    const headers = { 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': PAGE_CSP, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' };
    const m = /^\/join\/([A-Za-z0-9_-]{16})$/.exec((req.url || '').split('?')[0]);
    if (!m) { res.writeHead(404, headers); res.end(page({ ok: false, message: 'There is nothing here.' })); return; }
    if (req.method === 'GET') { res.writeHead(200, headers); res.end(page(null)); return; }
    if (req.method !== 'POST') { res.writeHead(405, { ...headers, Allow: 'GET, POST' }); res.end(); return; }
    let body = '';
    req.setEncoding('utf8');
    req.on('data', (chunk) => { body += chunk; if (body.length > 1024) { res.writeHead(413, headers); res.end(page({ ok: false, message: 'That request was too large.' })); req.destroy(); } });
    req.on('end', async () => {
      if (res.writableEnded) return;
      const code = new URLSearchParams(body).get('code') || '';
      let result;
      try { result = await service.redeem({ pageId: m[1], code, client: req.socket.remoteAddress }); } catch { result = { ok: false, message: 'Something went wrong. Ask the server owner to add you by hand.' }; }
      res.writeHead(result.throttled ? 429 : 200, headers); res.end(page(result));
    });
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, host, () => resolve({ server, port: server.address().port, host, close: () => new Promise((r) => server.close(r)) }));
  });
}

module.exports = { capability, parseRejectedJoin, disconnectMessage, normaliseCode, createWhitelistApproval, createVisitorServer, DEFAULTS, DISCONNECT_UNAVAILABLE };
