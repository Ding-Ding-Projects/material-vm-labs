'use strict';
// External settings sources, main-process side. The page never reaches the network: it asks here,
// with a rule id and a source description, and gets back only on, off or the exact reason.
//  - sources:check { ruleId, kind, url, entity }  reads the source once (8 s, 64 KB at most)
//  - sources:set-token { ruleId, token }           seals a token with the OS credential store
//  - sources:forget-token ruleId                   removes it
//  - sources:has-token ruleId                      says whether one is stored (never returns it)
const fs = require('node:fs');
const path = require('node:path');
const http = require('node:http');
const https = require('node:https');
const core = require('./settings-sources-core');

function register(ipcMain, app) {
  let safeStorage = null;
  try { ({ safeStorage } = require('electron')); } catch { /* tests run without Electron */ }
  const file = () => path.join(app.getPath('userData'), 'settings-source-tokens.json');
  const readAll = () => { try { return JSON.parse(fs.readFileSync(file(), 'utf8')) || {}; } catch { return {}; } };
  const writeAll = (v) => { fs.mkdirSync(path.dirname(file()), { recursive: true }); const tmp = file() + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(v)); fs.renameSync(tmp, file()); };
  const vaultOk = () => { try { return !!safeStorage && safeStorage.isEncryptionAvailable() && !(process.platform === 'linux' && typeof safeStorage.getSelectedStorageBackend === 'function' && safeStorage.getSelectedStorageBackend() === 'basic_text'); } catch { return false; } };
  const tokenFor = (ruleId) => { const all = readAll(); const v = all[core.credentialKey(ruleId)]; if (!v || !vaultOk()) return null; try { return safeStorage.decryptString(Buffer.from(v, 'base64')); } catch { return null; } };

  const handle = (ch, fn) => { ipcMain.removeHandler(ch); ipcMain.handle(ch, async (_e, a) => { try { return await fn(a); } catch (err) { return { ok: false, error: err.message }; } }); };

  handle('sources:has-token', (ruleId) => ({ ok: true, stored: !!readAll()[core.credentialKey(ruleId)], vault: vaultOk() }));
  handle('sources:set-token', (a) => {
    const key = core.credentialKey(a && a.ruleId);
    if (typeof a.token !== 'string' || !a.token.trim() || a.token.length > core.LIMITS.tokenLength) throw new Error('The token is empty or too long.');
    if (!vaultOk()) return { ok: false, error: 'The operating-system credential store is not available, so the token was not kept.' };
    const all = readAll(); all[key] = safeStorage.encryptString(a.token.trim()).toString('base64'); writeAll(all);
    return { ok: true };
  });
  handle('sources:forget-token', (ruleId) => { const all = readAll(); delete all[core.credentialKey(ruleId)]; writeAll(all); return { ok: true }; });

  handle('sources:check', (a) => {
    core.credentialKey(a && a.ruleId);
    const src = core.checkSource(a);
    if (!src.ok) return Promise.resolve({ ok: false, error: src.error });
    const token = tokenFor(a.ruleId);
    if (src.kind === 'homeassistant' && !token) return Promise.resolve({ ok: false, error: 'Store a Home Assistant long-lived access token for this rule first.' });
    const u = new URL(src.url);
    const lib = u.protocol === 'https:' ? https : http;
    return new Promise((resolve) => {
      const headers = { Accept: 'application/json', 'User-Agent': 'MaterialVmLabs' };
      if (token) headers.Authorization = 'Bearer ' + token;
      const req = lib.get(u, { headers, timeout: core.LIMITS.timeoutMs }, (res) => {
        const chunks = []; let size = 0;
        res.on('data', (c) => { size += c.length; if (size > core.LIMITS.bytes) { req.destroy(); resolve({ ok: false, error: 'The source sent more than 64 KB.' }); return; } chunks.push(c); });
        res.on('end', () => resolve(Object.assign({ at: Date.now() }, core.readAnswer(src.kind, res.statusCode, Buffer.concat(chunks).toString('utf8')))));
      });
      req.on('timeout', () => { req.destroy(); resolve({ ok: false, error: 'The source did not answer within 8 seconds.' }); });
      req.on('error', (e) => resolve({ ok: false, error: 'The source could not be reached: ' + e.message }));
    });
  });
}

module.exports = { register };
