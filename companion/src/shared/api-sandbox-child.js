'use strict';
// API running machine: the script sandbox. The parent starts this file in its own process under the
// Node permission model (--permission, reading only this file and api-pm.js), so a script from an
// imported collection cannot read or write files, start programs or start workers. It talks to the
// parent over stdin and stdout in JSON lines:
//   parent -> { type: 'run', code, ctx }           one script run
//   child  -> { type: 'send', id, request }        pm.sendRequest asks the parent to send
//   parent -> { type: 'sent', id, error, response }
//   child  -> { type: 'done', result }             tests, console lines, variable changes, flow
const vm = require('node:vm');
const util = require('node:util');
const { createRuntime } = require('./api-pm.js');

const out = (o) => process.stdout.write(JSON.stringify(o) + '\n');
const pending = new Map();
let seq = 0;
const runtime = createRuntime({
  inspect: (v, o) => util.inspect(v, o),
  sendRequest: (request) => { const id = ++seq; const p = new Promise((resolve, reject) => pending.set(id, { resolve, reject })); out({ type: 'send', id, request }); return p; },
  exec: (code, sandbox, ctx) => {
    const context = vm.createContext(sandbox, { codeGeneration: { strings: false, wasm: false } });
    const script = new vm.Script('(async () => {\n' + code + '\n})()', { filename: (ctx.event || 'script') + '.js' });
    return script.runInContext(context, { timeout: 5000 });
  },
  atob: (s) => Buffer.from(String(s), 'base64').toString('binary'),
  btoa: (s) => Buffer.from(String(s), 'binary').toString('base64')
});

let buf = '';
process.stdin.setEncoding('utf8');
process.stdin.on('data', (chunk) => {
  buf += chunk;
  let i;
  while ((i = buf.indexOf('\n')) >= 0) {
    const line = buf.slice(0, i); buf = buf.slice(i + 1);
    let msg; try { msg = JSON.parse(line); } catch { continue; }
    if (msg.type === 'run') runtime.runScript(String(msg.code || ''), msg.ctx || {}).then((result) => out({ type: 'done', result }), (e) => out({ type: 'done', result: { tests: [], logs: [], changes: [], flow: {}, error: e.message } }));
    else if (msg.type === 'sent') { const p = pending.get(msg.id); if (p) { pending.delete(msg.id); if (msg.error) p.reject(new Error(msg.error)); else p.resolve(msg.response); } }
    else if (msg.type === 'exit') process.exit(0);
  }
});
out({ type: 'ready' });
