'use strict';
// API running machine: the script sandbox. The parent starts this file in its own process under the
// Node permission model (--permission, reading only this file), so a script from an imported
// collection cannot read or write files, start programs or start workers. It talks to the parent
// over stdin and stdout in JSON lines:
//   parent -> { type: 'run', code, ctx }           one script run
//   child  -> { type: 'send', id, request }        pm.sendRequest asks the parent to send
//   parent -> { type: 'sent', id, error, response }
//   child  -> { type: 'done', result }             tests, console lines, variable changes, flow
const vm = require('node:vm');
const util = require('node:util');

const out = (o) => process.stdout.write(JSON.stringify(o) + '\n');
const pending = new Map();
let seq = 0;

// ---------- a chai-like expect: the parts Postman scripts use ----------
class AssertionError extends Error { constructor(m) { super(m); this.name = 'AssertionError'; } }
const show = (v) => util.inspect(v, { depth: 3, breakLength: Infinity });
const typeOf = (v) => (v === null ? 'null' : Array.isArray(v) ? 'array' : v instanceof RegExp ? 'regexp' : v instanceof Date ? 'date' : typeof v);
function deepEq(a, b) {
  if (Object.is(a, b)) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const ka = Object.keys(a), kb = Object.keys(b);
  return ka.length === kb.length && ka.every((k) => deepEq(a[k], b[k]));
}
function expect(actual, label) {
  const f = { neg: false, deep: false, own: false };
  const check = (ok, msg, negMsg) => { if (f.neg ? ok : !ok) throw new AssertionError((label ? label + ': ' : '') + (f.neg ? negMsg : msg)); return chain; };
  const chain = {};
  const words = ['to', 'be', 'been', 'is', 'that', 'which', 'and', 'has', 'have', 'with', 'at', 'of', 'same', 'but', 'does', 'still'];
  for (const w of words) Object.defineProperty(chain, w, { get: () => chain });
  Object.defineProperty(chain, 'not', { get: () => { f.neg = !f.neg; return chain; } });
  Object.defineProperty(chain, 'deep', { get: () => { f.deep = true; return chain; } });
  Object.defineProperty(chain, 'own', { get: () => { f.own = true; return chain; } });
  const flagGetter = (name, ok, msg, neg) => Object.defineProperty(chain, name, { get: () => check(ok(), msg(), neg()) });
  flagGetter('ok', () => !!actual, () => `expected ${show(actual)} to be truthy`, () => `expected ${show(actual)} to be falsy`);
  flagGetter('true', () => actual === true, () => `expected ${show(actual)} to be true`, () => `expected ${show(actual)} not to be true`);
  flagGetter('false', () => actual === false, () => `expected ${show(actual)} to be false`, () => `expected ${show(actual)} not to be false`);
  flagGetter('null', () => actual === null, () => `expected ${show(actual)} to be null`, () => 'expected a value other than null');
  flagGetter('undefined', () => actual === undefined, () => `expected ${show(actual)} to be undefined`, () => 'expected a value other than undefined');
  flagGetter('exist', () => actual != null, () => 'expected a value to exist', () => `expected ${show(actual)} not to exist`);
  flagGetter('empty', () => (actual && typeof actual === 'object' ? Object.keys(actual).length === 0 : String(actual).length === 0), () => `expected ${show(actual)} to be empty`, () => 'expected a value that is not empty');
  const eq = (v) => check(f.deep ? deepEq(actual, v) : actual === v, `expected ${show(actual)} to ${f.deep ? 'deeply ' : ''}equal ${show(v)}`, `expected ${show(actual)} not to equal ${show(v)}`);
  chain.equal = chain.equals = chain.eq = eq;
  chain.eql = (v) => { f.deep = true; return eq(v); };
  chain.a = chain.an = (t) => check(typeOf(actual) === String(t).toLowerCase(), `expected ${show(actual)} to be a ${t}`, `expected ${show(actual)} not to be a ${t}`);
  chain.include = chain.includes = chain.contain = chain.contains = (v) => {
    let ok;
    if (typeof actual === 'string') ok = actual.includes(v);
    else if (Array.isArray(actual)) ok = actual.some((x) => (f.deep ? deepEq(x, v) : x === v));
    else if (actual && typeof actual === 'object' && v && typeof v === 'object') ok = Object.keys(v).every((k) => deepEq(actual[k], v[k]));
    else ok = false;
    return check(ok, `expected ${show(actual)} to include ${show(v)}`, `expected ${show(actual)} not to include ${show(v)}`);
  };
  chain.property = (name, ...val) => {
    const has = actual != null && (f.own ? Object.prototype.hasOwnProperty.call(actual, name) : name in Object(actual));
    check(has, `expected ${show(actual)} to have property ${show(name)}`, `expected ${show(actual)} not to have property ${show(name)}`);
    if (val.length && !f.neg) check(f.deep ? deepEq(actual[name], val[0]) : actual[name] === val[0], `expected property ${show(name)} to be ${show(val[0])} but got ${show(actual[name])}`, '');
    return has && !f.neg ? expect(actual[name], label) : chain;
  };
  chain.ownProperty = (name, ...v) => { f.own = true; return chain.property(name, ...v); };
  chain.keys = chain.key = (...ks) => { const list = Array.isArray(ks[0]) ? ks[0] : ks; return check(actual && list.every((k) => k in Object(actual)), `expected ${show(actual)} to have keys ${show(list)}`, `expected ${show(actual)} not to have keys ${show(list)}`); };
  chain.lengthOf = (n) => check(actual != null && actual.length === n, `expected length ${n} but got ${actual == null ? 'none' : actual.length}`, `expected length other than ${n}`);
  Object.defineProperty(chain, 'length', { get: () => { const fn = (n) => chain.lengthOf(n); fn.above = (n) => check(actual.length > n, `expected length above ${n} but got ${actual.length}`, `expected length at most ${n}`); fn.below = (n) => check(actual.length < n, `expected length below ${n} but got ${actual.length}`, `expected length at least ${n}`); return fn; } });
  chain.above = chain.gt = chain.greaterThan = (n) => check(actual > n, `expected ${show(actual)} to be above ${n}`, `expected ${show(actual)} to be at most ${n}`);
  chain.below = chain.lt = chain.lessThan = (n) => check(actual < n, `expected ${show(actual)} to be below ${n}`, `expected ${show(actual)} to be at least ${n}`);
  chain.least = chain.gte = (n) => check(actual >= n, `expected ${show(actual)} to be at least ${n}`, `expected ${show(actual)} to be below ${n}`);
  chain.most = chain.lte = (n) => check(actual <= n, `expected ${show(actual)} to be at most ${n}`, `expected ${show(actual)} to be above ${n}`);
  chain.within = (a, b) => check(actual >= a && actual <= b, `expected ${show(actual)} to be within ${a}..${b}`, `expected ${show(actual)} not to be within ${a}..${b}`);
  chain.match = (re) => check(re.test(String(actual)), `expected ${show(actual)} to match ${re}`, `expected ${show(actual)} not to match ${re}`);
  chain.oneOf = (list) => check(list.some((x) => (f.deep ? deepEq(x, actual) : x === actual)), `expected ${show(actual)} to be one of ${show(list)}`, `expected ${show(actual)} not to be one of ${show(list)}`);
  chain.instanceOf = chain.instanceof = (C) => check(actual instanceof C, `expected ${show(actual)} to be an instance of ${C && C.name}`, `expected ${show(actual)} not to be an instance of ${C && C.name}`);
  chain.throw = chain.throws = (m) => { let threw = null; try { actual(); } catch (e) { threw = e; } return check(!!threw && (m == null || (m instanceof RegExp ? m.test(threw.message) : threw.message.includes(m))), 'expected the function to throw' + (m ? ' ' + m : ''), 'expected the function not to throw'); };
  chain.satisfy = (fn) => check(!!fn(actual), `expected ${show(actual)} to satisfy the function`, `expected ${show(actual)} not to satisfy the function`);
  chain.members = (list) => check(Array.isArray(actual) && actual.length === list.length && list.every((x) => actual.some((y) => deepEq(x, y))), `expected ${show(actual)} to have the members ${show(list)}`, `expected ${show(actual)} not to have the members ${show(list)}`);
  // pm.response.to.have.status style helpers are added by the response object below.
  chain.status = (c) => check(actual && (typeof c === 'number' ? actual.code === c : actual.status === c), `expected response to have status ${c} but got ${actual && actual.code}`, `expected response not to have status ${c}`);
  chain.header = (k, v) => { const got = actual && actual.headers && actual.headers.get(k); return check(got != null && (v === undefined || got === v), `expected response to have header ${k}${v !== undefined ? ' = ' + v : ''}`, `expected response not to have header ${k}`); };
  chain.body = (v) => check(actual && (v === undefined ? actual.text().length > 0 : actual.text() === v), v === undefined ? 'expected response to have a body' : 'expected the response body to equal the value', 'expected the response body to differ');
  chain.jsonBody = (path, v) => { let j; try { j = actual.json(); } catch { return check(false, 'expected the response body to be JSON', ''); } if (path === undefined) return check(true, '', 'expected the response body not to be JSON'); const got = String(path).split('.').reduce((o, k) => (o == null ? o : o[k]), j); return check(got !== undefined && (v === undefined || deepEq(got, v)), `expected JSON body to have ${path}${v !== undefined ? ' = ' + show(v) : ''}`, `expected JSON body not to have ${path}`); };
  chain.jsonSchema = (schema) => { const errs = validateSchema(actual && actual.json ? actual.json() : actual, schema, '$'); return check(!errs.length, 'expected the JSON to match the schema: ' + errs.slice(0, 3).join('; '), 'expected the JSON not to match the schema'); };
  for (const [n, test] of [['success', (c) => c >= 200 && c < 300], ['clientError', (c) => c >= 400 && c < 500], ['serverError', (c) => c >= 500], ['error', (c) => c >= 400], ['info', (c) => c >= 100 && c < 200], ['redirection', (c) => c >= 300 && c < 400]]) Object.defineProperty(chain, n, { get: () => check(actual && test(actual.code), `expected response to be ${n} but got ${actual && actual.code}`, `expected response not to be ${n}`) });
  for (const [n, c] of [['accepted', 202], ['badRequest', 400], ['forbidden', 403], ['notFound', 404], ['rateLimited', 429], ['unauthorized', 401]]) Object.defineProperty(chain, n, { get: () => check(actual && actual.code === c, `expected response to be ${n} (${c}) but got ${actual && actual.code}`, `expected response not to be ${n}`) });
  Object.defineProperty(chain, 'json', { get: () => { try { actual.json(); return check(true, '', 'expected the body not to be JSON'); } catch { return check(false, 'expected the body to be JSON', ''); } } });
  return chain;
}
// A JSON Schema subset (draft 7 keywords people use in tests).
function validateSchema(v, s, at) {
  const errs = [];
  if (!s || typeof s !== 'object') return errs;
  const t = typeOf(v) === 'number' && Number.isInteger(v) ? ['integer', 'number'] : [typeOf(v)];
  if (s.type) { const want = [].concat(s.type); if (!want.some((w) => t.includes(w))) errs.push(`${at} should be ${want.join(' or ')}`); }
  if (s.enum && !s.enum.some((x) => deepEq(x, v))) errs.push(`${at} should be one of ${show(s.enum)}`);
  if (s.const !== undefined && !deepEq(s.const, v)) errs.push(`${at} should be ${show(s.const)}`);
  if (typeof v === 'string') { if (s.minLength != null && v.length < s.minLength) errs.push(`${at} is too short`); if (s.maxLength != null && v.length > s.maxLength) errs.push(`${at} is too long`); if (s.pattern && !new RegExp(s.pattern).test(v)) errs.push(`${at} does not match ${s.pattern}`); }
  if (typeof v === 'number') { if (s.minimum != null && v < s.minimum) errs.push(`${at} is below ${s.minimum}`); if (s.maximum != null && v > s.maximum) errs.push(`${at} is above ${s.maximum}`); }
  if (Array.isArray(v)) { if (s.minItems != null && v.length < s.minItems) errs.push(`${at} has too few items`); if (s.maxItems != null && v.length > s.maxItems) errs.push(`${at} has too many items`); if (s.items) v.forEach((x, i) => errs.push(...validateSchema(x, s.items, `${at}[${i}]`))); }
  if (v && typeof v === 'object' && !Array.isArray(v)) {
    for (const k of s.required || []) if (!(k in v)) errs.push(`${at}.${k} is required`);
    for (const [k, sub] of Object.entries(s.properties || {})) if (k in v) errs.push(...validateSchema(v[k], sub, `${at}.${k}`));
    if (s.additionalProperties === false) for (const k of Object.keys(v)) if (!(s.properties || {})[k]) errs.push(`${at}.${k} is not allowed`);
  }
  for (const sub of s.allOf || []) errs.push(...validateSchema(v, sub, at));
  if (s.anyOf && !s.anyOf.some((sub) => !validateSchema(v, sub, at).length)) errs.push(`${at} matches none of anyOf`);
  if (s.oneOf && s.oneOf.filter((sub) => !validateSchema(v, sub, at).length).length !== 1) errs.push(`${at} should match exactly one of oneOf`);
  return errs;
}

// ---------- pm ----------
function varScope(name, store, changes) {
  const obj = store || {};
  const api = {
    get: (k) => obj[k], has: (k) => Object.prototype.hasOwnProperty.call(obj, k),
    set: (k, v) => { obj[k] = v == null ? '' : typeof v === 'string' ? v : JSON.stringify(v); changes.push({ scope: name, op: 'set', key: String(k), value: obj[k] }); },
    unset: (k) => { delete obj[k]; changes.push({ scope: name, op: 'unset', key: String(k) }); },
    clear: () => { for (const k of Object.keys(obj)) delete obj[k]; changes.push({ scope: name, op: 'clear' }); },
    toObject: () => Object.assign({}, obj),
    replaceIn: (s) => String(s).replace(/\{\{([^{}]+)\}\}/g, (a, k) => (k.trim() in obj ? obj[k.trim()] : a))
  };
  return api;
}
function headerList(list) {
  const arr = (list || []).map((h) => ({ key: h.key, value: h.value }));
  return {
    get: (k) => { const h = arr.find((x) => x.key.toLowerCase() === String(k).toLowerCase()); return h ? h.value : undefined; },
    has: (k, v) => arr.some((x) => x.key.toLowerCase() === String(k).toLowerCase() && (v === undefined || x.value === v)),
    add: (h) => { arr.push({ key: h.key, value: String(h.value) }); }, upsert: (h) => { const i = arr.findIndex((x) => x.key.toLowerCase() === h.key.toLowerCase()); if (i >= 0) arr[i].value = String(h.value); else arr.push({ key: h.key, value: String(h.value) }); },
    remove: (k) => { const i = arr.findIndex((x) => x.key.toLowerCase() === String(k).toLowerCase()); if (i >= 0) arr.splice(i, 1); },
    each: (fn) => arr.forEach(fn), toObject: () => Object.fromEntries(arr.map((h) => [h.key, h.value])), all: () => arr.slice(), count: () => arr.length
  };
}

async function runScript(code, ctx) {
  const tests = [], logs = [], changes = [];
  const flow = { skip: false, next: undefined };
  const vars = { environment: Object.assign({}, ctx.environment), collectionVariables: Object.assign({}, ctx.collection), globals: Object.assign({}, ctx.globals), iterationData: Object.assign({}, ctx.data), local: {} };
  const scopes = {
    environment: varScope('environment', vars.environment, changes), collectionVariables: varScope('collection', vars.collectionVariables, changes), globals: varScope('globals', vars.globals, changes),
    iterationData: Object.assign(varScope('data', vars.iterationData, []), { set: undefined, unset: undefined, clear: undefined })
  };
  const order = [vars.local, vars.iterationData, vars.environment, vars.collectionVariables, vars.globals];
  const variables = {
    get: (k) => { for (const o of order) if (Object.prototype.hasOwnProperty.call(o, k)) return o[k]; return undefined; },
    has: (k) => order.some((o) => Object.prototype.hasOwnProperty.call(o, k)),
    set: (k, v) => { vars.local[k] = v == null ? '' : String(v); changes.push({ scope: 'local', op: 'set', key: String(k), value: vars.local[k] }); },
    unset: (k) => { delete vars.local[k]; }, toObject: () => Object.assign({}, ...order.slice().reverse()),
    replaceIn: (s) => String(s).replace(/\{\{([^{}]+)\}\}/g, (a, k) => { const v = variables.get(k.trim()); return v === undefined ? a : v; })
  };
  const req = ctx.request || { method: 'GET', url: '', headers: [] };
  const reqHeaders = headerList(req.headers);
  const request = { method: req.method, url: { toString: () => req.url, getHost: () => { try { return new URL(req.url).host; } catch { return ''; } }, getPath: () => { try { return new URL(req.url).pathname; } catch { return ''; } }, getQueryString: () => { try { return new URL(req.url).search.slice(1); } catch { return ''; } } }, headers: reqHeaders, body: req.bodyText != null ? { mode: 'raw', raw: req.bodyText, toString: () => req.bodyText } : undefined, name: req.name };
  Object.defineProperty(request.url, 'raw', { get: () => req.url });
  let response;
  if (ctx.response) {
    const r = ctx.response; const rh = headerList(r.headers); let parsed;
    response = { code: r.code, status: r.status, headers: rh, responseTime: r.time, responseSize: r.size, text: () => r.body, json: () => { if (parsed === undefined) parsed = JSON.parse(r.body); return parsed; }, cookies: { get: (n) => { const c = (r.cookies || []).find((x) => x.name === n); return c && c.value; }, has: (n) => (r.cookies || []).some((x) => x.name === n), toObject: () => Object.fromEntries((r.cookies || []).map((c) => [c.name, c.value])) } };
    Object.defineProperty(response, 'to', { get: () => expect(response).to });
  }
  const consoleObj = {};
  for (const lvl of ['log', 'info', 'warn', 'error', 'debug']) consoleObj[lvl] = (...a) => { if (logs.length < 500) logs.push({ level: lvl, text: a.map((x) => (typeof x === 'string' ? x : util.inspect(x, { depth: 4 }))).join(' ').slice(0, 4000) }); };
  const testPromises = [];
  const pm = {
    info: Object.assign({ eventName: ctx.event, iteration: ctx.iteration || 0, iterationCount: ctx.iterationCount || 1, requestName: req.name, requestId: req.id }, {}),
    environment: Object.assign(scopes.environment, { name: ctx.environmentName || '' }), collectionVariables: scopes.collectionVariables, globals: scopes.globals, iterationData: scopes.iterationData, variables,
    request, response, expect,
    test: (name, fn) => {
      const rec = { name: String(name), passed: true, error: null, skipped: false };
      tests.push(rec);
      try { const r = fn(); if (r && typeof r.then === 'function') testPromises.push(r.then(() => {}, (e) => { rec.passed = false; rec.error = e && e.message ? e.message : String(e); })); }
      catch (e) { rec.passed = false; rec.error = e && e.message ? e.message : String(e); }
    },
    execution: { skipRequest: () => { flow.skip = true; }, setNextRequest: (n) => { flow.next = n === null ? null : String(n); }, location: [req.name] },
    sendRequest: (r, cb) => {
      const id = ++seq;
      const p = new Promise((resolve, reject) => pending.set(id, { resolve, reject }));
      out({ type: 'send', id, request: typeof r === 'string' ? { url: r, method: 'GET' } : { url: typeof r.url === 'string' ? r.url : String(r.url), method: r.method || 'GET', header: r.header || r.headers || [], body: r.body } });
      const wrapped = p.then((res) => { const o = { code: res.code, status: res.status, headers: headerList(res.headers), responseTime: res.time, text: () => res.body, json: () => JSON.parse(res.body) }; return o; });
      if (typeof cb === 'function') { const w = wrapped.then((o) => cb(null, o), (e) => cb(e)); testPromises.push(w.catch(() => {})); return undefined; }
      testPromises.push(wrapped.catch(() => {}));
      return wrapped;
    },
    cookies: response ? response.cookies : { get: () => undefined, has: () => false, toObject: () => ({}) }
  };
  pm.test.skip = (name) => { tests.push({ name: String(name), passed: true, error: null, skipped: true }); };
  const postman = { setNextRequest: pm.execution.setNextRequest, setEnvironmentVariable: (k, v) => pm.environment.set(k, v), getEnvironmentVariable: (k) => pm.environment.get(k), setGlobalVariable: (k, v) => pm.globals.set(k, v), getGlobalVariable: (k) => pm.globals.get(k) };
  const tvars = new Proxy({}, { get: (_, k) => variables.get(k) });
  const sandbox = {
    pm, postman, console: consoleObj, setTimeout, clearTimeout, URL, URLSearchParams, TextEncoder, TextDecoder, JSON, Math, Date, Promise,
    atob: (s) => Buffer.from(String(s), 'base64').toString('binary'), btoa: (s) => Buffer.from(String(s), 'binary').toString('base64'),
    require: (m) => { throw new Error(`require('${m}') is not available in the API running machine sandbox.`); },
    responseBody: ctx.response ? ctx.response.body : undefined, responseCode: ctx.response ? { code: ctx.response.code, name: ctx.response.status } : undefined,
    tests: {}, globals: ctx.globals, environment: ctx.environment, data: ctx.data, request: { url: req.url, method: req.method, headers: reqHeaders.toObject(), data: req.bodyText }, pmVars: tvars
  };
  const context = vm.createContext(sandbox, { codeGeneration: { strings: false, wasm: false } });
  let error = null;
  try {
    const script = new vm.Script('(async () => {\n' + code + '\n})()', { filename: (ctx.event || 'script') + '.js' });
    await Promise.race([script.runInContext(context, { timeout: 5000 }), new Promise((_, rej) => setTimeout(() => rej(new Error('The script ran for more than 30 seconds.')), 30000))]);
    await Promise.race([Promise.all(testPromises), new Promise((_, rej) => setTimeout(() => rej(new Error('An asynchronous test or pm.sendRequest took more than 30 seconds.')), 30000))]);
  } catch (e) { error = e && e.message ? e.message : String(e); }
  // The legacy tests object: tests["name"] = bool
  for (const [k, v] of Object.entries(sandbox.tests || {})) tests.push({ name: k, passed: !!v, error: v ? null : 'The legacy test was false.', skipped: false });
  // The request can be changed by a pre-request script.
  const requestOut = { headers: reqHeaders.all() };
  return { tests, logs, changes, flow, error, request: requestOut, vars: { environment: vars.environment, collection: vars.collectionVariables, globals: vars.globals, local: vars.local } };
}

let buf = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (chunk) => {
  buf += chunk;
  let i;
  while ((i = buf.indexOf('\n')) >= 0) {
    const line = buf.slice(0, i); buf = buf.slice(i + 1);
    let msg; try { msg = JSON.parse(line); } catch { continue; }
    if (msg.type === 'run') runScript(String(msg.code || ''), msg.ctx || {}).then((result) => out({ type: 'done', result }), (e) => out({ type: 'done', result: { tests: [], logs: [], changes: [], flow: {}, error: e.message } }));
    else if (msg.type === 'sent') { const p = pending.get(msg.id); if (p) { pending.delete(msg.id); if (msg.error) p.reject(new Error(msg.error)); else p.resolve(msg.response); } }
    else if (msg.type === 'exit') process.exit(0);
  }
});
out({ type: 'ready' });
