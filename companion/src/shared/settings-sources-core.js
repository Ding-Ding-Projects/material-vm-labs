'use strict';
// Pure rules for external settings sources (scheduled settings). No network, no Electron, so the
// tests can check every rule directly. A source answers one question: is this rule's condition on?
//  - HTTPS API: GET a JSON document; it is on when its "active" member is true. HTTPS only.
//  - Home Assistant: GET /api/states/<entity_id> with a long-lived access token; it is on when the
//    entity's state is "on", "home", "open", "true" or "playing". Plain http is allowed only for a
//    host on this network (localhost, *.local, *.lan, *.home.arpa or a private IPv4 address).
const LIMITS = Object.freeze({ bytes: 64 * 1024, timeoutMs: 8000, urlLength: 2000, tokenLength: 4096, fresh: 5 * 60 * 1000 });
const ENTITY = /^[a-z_]+\.[a-z0-9_]{1,120}$/;
const ON_STATES = new Set(['on', 'home', 'open', 'true', 'playing', 'active']);

function localHost(h) {
  const host = String(h || '').toLowerCase().replace(/^\[|\]$/g, '');
  if (host === 'localhost' || host === '127.0.0.1' || host === '::1') return true;
  if (/\.(local|lan|home\.arpa|internal)$/.test(host)) return true;
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (!m) return false;
  const [a, b] = [Number(m[1]), Number(m[2])];
  return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || a === 127;
}

// Validates a source and returns { ok, kind, url } with the exact URL that will be read, or { ok:false, error }.
function checkSource(src) {
  if (!src || typeof src !== 'object') return { ok: false, error: 'The source is missing.' };
  if (src.kind === 'api') {
    let u; try { u = new URL(String(src.url || '')); } catch { return { ok: false, error: 'Enter the full HTTPS address of the JSON document.' }; }
    if (String(src.url).length > LIMITS.urlLength) return { ok: false, error: 'The address is too long.' };
    if (u.protocol !== 'https:') return { ok: false, error: 'An API source must use HTTPS.' };
    if (u.username || u.password) return { ok: false, error: 'Put a token in the token field, never in the address.' };
    return { ok: true, kind: 'api', url: u.href };
  }
  if (src.kind === 'homeassistant') {
    let u; try { u = new URL(String(src.url || '')); } catch { return { ok: false, error: 'Enter the Home Assistant address, for example http://homeassistant.local:8123.' }; }
    if (u.protocol !== 'https:' && !(u.protocol === 'http:' && localHost(u.hostname))) return { ok: false, error: 'Home Assistant must use HTTPS unless it is on this network.' };
    if (u.username || u.password) return { ok: false, error: 'Put the access token in the token field, never in the address.' };
    if (!ENTITY.test(String(src.entity || ''))) return { ok: false, error: 'Enter an entity id such as input_boolean.focus_time.' };
    const base = u.origin + u.pathname.replace(/\/+$/, '');
    return { ok: true, kind: 'homeassistant', url: base + '/api/states/' + src.entity };
  }
  return { ok: false, error: 'Unknown source kind.' };
}

// Turns a response body into { ok, active, detail } or { ok:false, error }.
function readAnswer(kind, status, text) {
  if (status === 401 || status === 403) return { ok: false, error: `The source refused the token (HTTP ${status}).` };
  if (status === 404) return { ok: false, error: kind === 'homeassistant' ? 'Home Assistant has no such entity (HTTP 404).' : 'Nothing is at that address (HTTP 404).' };
  if (status !== 200) return { ok: false, error: `The source answered HTTP ${status}.` };
  let doc; try { doc = JSON.parse(text); } catch { return { ok: false, error: 'The source did not answer with JSON.' }; }
  if (kind === 'api') {
    if (!doc || typeof doc !== 'object' || typeof doc.active !== 'boolean') return { ok: false, error: 'The JSON has no true or false "active" member.' };
    return { ok: true, active: doc.active, detail: 'active is ' + doc.active };
  }
  if (!doc || typeof doc.state !== 'string') return { ok: false, error: 'Home Assistant answered without a state.' };
  return { ok: true, active: ON_STATES.has(doc.state.toLowerCase()), detail: 'state is "' + doc.state.slice(0, 60) + '"' };
}

function credentialKey(ruleId) {
  if (typeof ruleId !== 'string' || !/^r[a-z0-9]{4,24}$/.test(ruleId)) throw new Error('Invalid rule id.');
  return 'sched-source:' + ruleId;
}

module.exports = { LIMITS, ON_STATES, localHost, checkSource, readAnswer, credentialKey };
