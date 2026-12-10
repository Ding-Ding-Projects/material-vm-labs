(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.MVLApiRun = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  // The collection runner and its reports, shared by the desktop apps, mvl api run and the
  // documentation site. createRun({ core, send, fetchOAuth2Token, makeJar, makeSandbox }) binds it to
  // a way of sending (Node's http in the apps, fetch in the browser) and of running scripts.
  function createRun(deps) {
    const { core, send, fetchOAuth2Token } = deps;
    const scriptOf = (events, listen) => (events || []).filter((e) => e.listen === listen && e.script && !e.disabled).map((e) => [].concat(e.script.exec || []).join('\n')).join('\n;\n');

    // ---------- the collection runner ----------
    // opts: { collection, environment: {name, values}, globals: [], data: [rows], iterations, delayMs,
    // folder, bail, sandbox, sendOpts, onEvent(e), signal, persist }
    // Returns the summary Newman reports carry: run stats, executions, failures and the final variables.
    async function runCollection(opts) {
      const c = opts.collection;
      const env = { name: (opts.environment && opts.environment.name) || '', values: Object.fromEntries(((opts.environment && opts.environment.values) || []).filter((v) => v.enabled !== false).map((v) => [v.key, v.value])) };
      const collVars = Object.fromEntries((c.variable || []).filter((v) => !v.disabled).map((v) => [v.key, v.value == null ? '' : String(v.value)]));
      const globals = Object.fromEntries((opts.globals || []).filter((v) => v.enabled !== false).map((v) => [v.key, v.value]));
      const rows = opts.data && opts.data.length ? opts.data : [{}];
      const iterations = Math.max(1, Math.min(10000, opts.iterations || rows.length));
      const jar = opts.jar || deps.makeJar();
      const sandbox = opts.sandbox || deps.makeSandbox((r) => send(core.buildRequest({ request: { method: r.method, url: { raw: r.url }, header: r.header, body: r.body } }, [], core.makeScope({})), Object.assign({ jar }, opts.sendOpts)));
      const emit = (e) => { try { opts.onEvent && opts.onEvent(e); } catch { /* a listener problem never stops the run */ } };
      let list = [...core.walk(c.item, [c])];
      if (opts.folder) { const f = opts.folder; list = list.filter((x) => x.parents.some((p) => p !== c && (p.name === f || p.id === f))); if (!list.length) throw new Error(`There is no folder named "${f}".`); }
      const summary = { collection: c.info.name, environment: env.name, started: new Date().toISOString(), iterations: { total: iterations, failed: 0 }, requests: { total: 0, failed: 0 }, tests: { total: 0, failed: 0, skipped: 0 }, scripts: { failed: 0 }, executions: [], failures: [], responseTimes: [], stopped: null };
      const apply = (changes, local) => { for (const ch of changes || []) { const target = ch.scope === 'environment' ? env.values : ch.scope === 'collection' ? collVars : ch.scope === 'globals' ? globals : ch.scope === 'local' ? local : null; if (!target) continue; if (ch.op === 'set') target[ch.key] = ch.value; else if (ch.op === 'unset') delete target[ch.key]; else if (ch.op === 'clear') for (const k of Object.keys(target)) delete target[k]; } };
      const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      try {
        outer: for (let it = 0; it < iterations; it++) {
          const data = rows[it % rows.length];
          emit({ type: 'iteration', iteration: it, total: iterations });
          let iterFailed = false;
          for (let idx = 0; idx < list.length; idx++) {
            if (opts.signal && opts.signal.aborted) { summary.stopped = 'Cancelled.'; break outer; }
            const { item, parents } = list[idx];
            const local = {};
            const exec = { iteration: it, id: item.id, name: item.name, path: parents.slice(1).map((p) => p.name).concat(item.name).join(' / '), tests: [], logs: [], error: null, response: null, request: null, skipped: false };
            const ctxBase = () => ({ environment: env.values, collection: collVars, globals, data, iteration: it, iterationCount: iterations, environmentName: env.name });
            let next;
            try {
              const pre = parents.map((p) => scriptOf(p.event, 'prerequest')).concat(scriptOf(item.event, 'prerequest')).filter(Boolean).join('\n;\n');
              let built = core.buildRequest(item, parents, core.makeScope({ local, data, environment: env.values, collection: collVars, globals }), opts.authOpts);
              if (pre) {
                const r = await sandbox.run(pre, Object.assign(ctxBase(), { event: 'prerequest', request: Object.assign({ name: item.name, id: item.id }, built) }));
                if (r) {
                  exec.logs.push(...r.logs); apply(r.changes, local);
                  if (r.error) { exec.error = 'Pre-request script: ' + r.error; summary.scripts.failed++; }
                  if (r.flow && r.flow.next !== undefined) next = r.flow.next;
                  if (r.flow && r.flow.skip) { exec.skipped = true; summary.executions.push(exec); emit({ type: 'request', exec }); continue; }
                  built = core.buildRequest(item, parents, core.makeScope({ local: Object.assign({}, local, r.vars.local), data, environment: env.values, collection: collVars, globals }), opts.authOpts);
                  const keep = new Set(built.headers.map((h) => h.key.toLowerCase()));
                  for (const h of r.request.headers) if (!keep.has(h.key.toLowerCase()) || built.headers.find((x) => x.key.toLowerCase() === h.key.toLowerCase()).value !== h.value) { const i = built.headers.findIndex((x) => x.key.toLowerCase() === h.key.toLowerCase()); if (i >= 0) built.headers[i].value = h.value; else built.headers.push(h); }
                }
              }
              if (built.needs === 'oauth2-token') { const t = await fetchOAuth2Token(Object.fromEntries(Object.entries(core.authParams(built.auth)).map(([k, v]) => [k, core.resolve(v, core.makeScope({ environment: env.values, collection: collVars, globals }))])), opts.sendOpts); built = core.buildRequest(item, parents, core.makeScope({ local, data, environment: env.values, collection: collVars, globals }), Object.assign({}, opts.authOpts, { oauth2Token: t.accessToken })); }
              if (built.missing.length) exec.logs.push({ level: 'warn', text: 'Not defined: ' + built.missing.map((m) => '{{' + m + '}}').join(', ') });
              exec.request = { method: built.method, url: built.url };
              const digest = built.needs === 'digest-challenge' ? Object.fromEntries(Object.entries(core.authParams(built.auth)).map(([k, v]) => [k, core.resolve(v, core.makeScope({ environment: env.values, collection: collVars, globals }))])) : null;
              const res = await send(built, Object.assign({ jar, signal: opts.signal, digestAuth: digest }, opts.sendOpts, item.protocolProfileBehavior && item.protocolProfileBehavior.httpVersion ? { httpVersion: item.protocolProfileBehavior.httpVersion } : {}));
              summary.requests.total++;
              exec.response = { code: res.code, status: res.status, time: res.time, size: res.size.body, headers: res.headers, body: res.body != null ? res.body.slice(0, 200000) : null, contentType: res.contentType };
              summary.responseTimes.push(res.time);
              const testCode = parents.map((p) => scriptOf(p.event, 'test')).concat(scriptOf(item.event, 'test')).filter(Boolean).join('\n;\n');
              if (testCode) {
                const r = await sandbox.run(testCode, Object.assign(ctxBase(), { event: 'test', request: Object.assign({ name: item.name, id: item.id }, built), response: { code: res.code, status: res.status, headers: res.headers, body: res.body || '', time: res.time, size: res.size.body, cookies: res.cookies } }));
                if (r) {
                  exec.tests = r.tests; exec.logs.push(...r.logs); apply(r.changes, local);
                  if (r.error) { exec.error = (exec.error ? exec.error + '; ' : '') + 'Test script: ' + r.error; summary.scripts.failed++; }
                  if (r.flow && r.flow.next !== undefined) next = r.flow.next;
                }
              }
            } catch (e) { exec.error = e.message; summary.requests.failed++; summary.requests.total += exec.response ? 0 : 1; }
            for (const t of exec.tests) { summary.tests.total++; if (t.skipped) summary.tests.skipped++; else if (!t.passed) { summary.tests.failed++; summary.failures.push({ iteration: it, request: exec.path, test: t.name, message: t.error }); } }
            if (exec.error) summary.failures.push({ iteration: it, request: exec.path, test: null, message: exec.error });
            if (exec.error || exec.tests.some((t) => !t.passed && !t.skipped)) iterFailed = true;
            summary.executions.push(exec);
            emit({ type: 'request', exec });
            if (opts.bail && iterFailed) { summary.stopped = 'Stopped at the first failure (bail).'; summary.iterations.failed++; break outer; }
            if (next === null) break;
            if (typeof next === 'string') { const j = list.findIndex((x) => x.item.name === next || x.item.id === next); if (j < 0) { summary.failures.push({ iteration: it, request: exec.path, test: null, message: `setNextRequest("${next}") names no request in this run.` }); break; } idx = j - 1; }
            if (opts.delayMs) await sleep(Math.min(opts.delayMs, 600000));
          }
          if (iterFailed) summary.iterations.failed++;
        }
      } finally { if (!opts.sandbox) sandbox.stop(); }
      const rt = summary.responseTimes.slice().sort((a, b) => a - b);
      summary.timing = { finished: new Date().toISOString(), average: rt.length ? Math.round(rt.reduce((a, b) => a + b, 0) / rt.length) : 0, min: rt[0] || 0, max: rt[rt.length - 1] || 0, p95: rt.length ? rt[Math.min(rt.length - 1, Math.floor(rt.length * 0.95))] : 0 };
      delete summary.responseTimes;
      summary.variables = { environment: env.values, collection: collVars, globals };
      summary.ok = !summary.failures.length && !summary.stopped;
      return summary;
    }

    // ---------- reports ----------
    const xmlEsc = (s) => String(s == null ? '' : s).replace(/[<>&"']/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' }[c]));
    function junitReport(s) {
      const byReq = new Map();
      for (const e of s.executions) { const k = e.path; if (!byReq.has(k)) byReq.set(k, []); byReq.get(k).push(e); }
      const suites = [...byReq.entries()].map(([name, ex]) => {
        const cases = ex.flatMap((e) => (e.tests.length ? e.tests : [{ name: e.error ? 'request' : 'request sent', passed: !e.error, error: e.error }]).map((t) => `    <testcase name="${xmlEsc(t.name)}" classname="${xmlEsc(name)}" time="${((e.response && e.response.time) || 0) / 1000}">${t.skipped ? '<skipped/>' : t.passed ? '' : `<failure message="${xmlEsc(t.error)}">${xmlEsc(t.error)}</failure>`}</testcase>`));
        const fails = ex.reduce((n, e) => n + (e.tests.length ? e.tests.filter((t) => !t.passed && !t.skipped).length : e.error ? 1 : 0), 0);
        return `  <testsuite name="${xmlEsc(name)}" tests="${cases.length}" failures="${fails}">\n${cases.join('\n')}\n  </testsuite>`;
      });
      return `<?xml version="1.0" encoding="UTF-8"?>\n<testsuites name="${xmlEsc(s.collection)}" tests="${s.tests.total}" failures="${s.tests.failed}">\n${suites.join('\n')}\n</testsuites>\n`;
    }
    function cliReport(s) {
      const lines = [s.collection, ''];
      let last = -1;
      for (const e of s.executions) {
        if (e.iteration !== last) { last = e.iteration; if (s.iterations.total > 1) lines.push(`Iteration ${e.iteration + 1}/${s.iterations.total}`); }
        lines.push(`→ ${e.path}`);
        if (e.skipped) { lines.push('  skipped by the pre-request script'); continue; }
        if (e.request) lines.push(`  ${e.request.method} ${e.request.url}` + (e.response ? ` [${e.response.code} ${e.response.status}, ${e.response.size} B, ${e.response.time} ms]` : ''));
        for (const t of e.tests) lines.push(`  ${t.skipped ? '-' : t.passed ? '✓' : '✗'} ${t.name}${t.passed ? '' : ' — ' + t.error}`);
        if (e.error) lines.push(`  ! ${e.error}`);
      }
      lines.push('', `iterations ${s.iterations.total} (failed ${s.iterations.failed}) · requests ${s.requests.total} (failed ${s.requests.failed}) · tests ${s.tests.total} (failed ${s.tests.failed}, skipped ${s.tests.skipped}) · scripts failed ${s.scripts.failed}`);
      lines.push(`response time average ${s.timing.average} ms, min ${s.timing.min} ms, max ${s.timing.max} ms, p95 ${s.timing.p95} ms`);
      if (s.stopped) lines.push(s.stopped);
      if (s.failures.length) { lines.push('', 'Failures:'); s.failures.forEach((f, i) => lines.push(`${i + 1}. ${f.request}${f.test ? ' — ' + f.test : ''}: ${f.message}`)); }
      return lines.join('\n') + '\n';
    }
    function htmlReport(s) {
      const row = (e) => `<tr class="${e.error || e.tests.some((t) => !t.passed && !t.skipped) ? 'bad' : 'ok'}"><td>${e.iteration + 1}</td><td>${xmlEsc(e.path)}</td><td>${e.request ? xmlEsc(e.request.method + ' ' + e.request.url) : ''}</td><td>${e.response ? e.response.code : ''}</td><td>${e.response ? e.response.time + ' ms' : ''}</td><td>${e.tests.map((t) => (t.passed ? '✓ ' : '✗ ') + xmlEsc(t.name) + (t.passed ? '' : ' — ' + xmlEsc(t.error))).join('<br>')}${e.error ? '<br>! ' + xmlEsc(e.error) : ''}</td></tr>`;
      return `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${xmlEsc(s.collection)} run</title><style>body{font:15px system-ui,sans-serif;margin:24px;color:#1d1b20;background:#fffbfe}table{border-collapse:collapse;width:100%}td,th{border-bottom:1px solid #ddd;padding:8px;text-align:left;vertical-align:top}tr.bad td{background:#fde7e9}@media(prefers-color-scheme:dark){body{background:#141218;color:#e6e0e9}tr.bad td{background:#4a1c22}td,th{border-color:#49454f}}</style></head><body><h1>${xmlEsc(s.collection)}</h1><p>Started ${xmlEsc(s.started)} · ${s.requests.total} requests · ${s.tests.total} tests, ${s.tests.failed} failed · average ${s.timing.average} ms</p><table><thead><tr><th>#</th><th>Request</th><th>Sent</th><th>Code</th><th>Time</th><th>Tests</th></tr></thead><tbody>${s.executions.map(row).join('')}</tbody></table></body></html>`;
    }
    return { runCollection, junitReport, cliReport, htmlReport, scriptOf };
  }
  return { createRun };
});
