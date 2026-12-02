'use strict';

// Read one bounded JSON request from stdin. All patterns run in a disposable worker.
const { Worker, isMainThread, parentPort, workerData } = require('node:worker_threads');
const core = require('../companion/renderer/shared/tools/regex-core.js');

const LIMITS = Object.freeze({
  inputBytes: 16384, pattern: 512, subject: 2048, replacement: 1024, matches: 128,
  resultBytes: 131072, inputMs: 5000, runMs: 1000, heapMb: 32
});
const EXIT = Object.freeze({ ok: 0, invalid: 2, limit: 3, internal: 4 });
const allowed = {
  match: ['subject', 'scope'], replace: ['subject', 'replacement'], split: ['subject'], explain: ['detail']
};

function fault(message, exit) { return Object.assign(new Error(message), { exit }); }
function validate(request) {
  if (!request || typeof request !== 'object' || Array.isArray(request)) throw fault('Expected one JSON object.', EXIT.invalid);
  if (!Object.hasOwn(allowed, request.op)) throw fault('Unknown operation.', EXIT.invalid);
  const fields = new Set(['op', 'pattern', 'flags', ...allowed[request.op]]);
  for (const key of Object.keys(request)) if (!fields.has(key)) throw fault('Unexpected request field.', EXIT.invalid);
  for (const key of ['pattern', 'subject', 'replacement']) {
    if (!fields.has(key)) continue;
    if (typeof request[key] !== 'string') throw fault('Expected text for ' + key + '.', EXIT.invalid);
    if (request[key].length > LIMITS[key]) throw fault('Size limit exceeded for ' + key + '.', EXIT.limit);
  }
  const flags = request.flags === undefined ? '' : request.flags;
  if (typeof flags !== 'string' || flags.length > 8) throw fault('Invalid flags.', EXIT.invalid);
  try { new RegExp(request.pattern, flags); } catch { throw fault('The runtime rejected the pattern or flags.', EXIT.invalid); }
  if (request.scope !== undefined && !['subject','line'].includes(request.scope)) throw fault('Invalid match scope.', EXIT.invalid);
  if (request.detail !== undefined && !['summary','standard','detailed'].includes(request.detail)) throw fault('Invalid explanation detail.', EXIT.invalid);
  return { ...request, flags };
}

function perform(request) {
  const job = validate(request);
  if (job.op === 'explain') return core.explain(job.pattern, job.flags, job.detail);
  if (job.op === 'replace') {
    let count = 0, outputBytes = 0;
    const result = job.subject.replace(new RegExp(job.pattern, job.flags), (...args) => {
      if (++count > LIMITS.matches) throw fault('Match limit exceeded.', EXIT.limit);
      const named = typeof args.at(-1) === 'object' ? args.pop() : undefined;
      args.pop(); // original subject
      args.index = args.pop();
      args.groups = named;
      const tokens = core.parseTemplate(job.replacement, args.length - 1, named);
      const piece = core.expandTemplate(tokens, args, job.subject, named);
      outputBytes += Buffer.byteLength(piece);
      if (outputBytes > LIMITS.resultBytes) throw fault('Result byte limit exceeded.', EXIT.limit);
      return piece;
    });
    return { result, count };
  }
  const flags = job.op === 'split' ? core.normFlags(job.flags + 'g') : job.flags;
  const match = core.runJob({ ...job, op: 'match', flags, max: LIMITS.matches });
  if (match.truncated) throw fault('Match limit exceeded.', EXIT.limit);
  if (job.op === 'match') return match;
  const parts = job.subject.split(new RegExp(job.pattern, job.flags), LIMITS.matches + 1);
  if (parts.length > LIMITS.matches) throw fault('Split result limit exceeded.', EXIT.limit);
  return { parts };
}

function envelope(ok, fields) { return JSON.stringify({ version: 1, ok, ...fields }); }
function reply(body, code) {
  process.exitCode = code;
  process.stdout.write(body + '\n');
}
function workerMain() {
  try {
    const value = perform(workerData);
    const body = envelope(true, { engine: 'JavaScript RegExp', v8: process.versions.v8, result: value });
    if (Buffer.byteLength(body) > LIMITS.resultBytes) throw fault('Result byte limit exceeded.', EXIT.limit);
    parentPort.postMessage({ code: EXIT.ok, body });
  } catch (error) {
    const code = error.exit || (error instanceof RangeError ? EXIT.limit : EXIT.invalid);
    parentPort.postMessage({ code, body: envelope(false, { error: error.exit ? error.message : 'Request could not be evaluated within the supported syntax and limits.' }) });
  }
}
async function readInput() {
  let size = 0;
  const chunks = [];
  const timer = setTimeout(() => process.stdin.destroy(fault('Input deadline exceeded.', EXIT.limit)), LIMITS.inputMs);
  try {
    for await (const chunk of process.stdin) {
      size += chunk.length;
      if (size > LIMITS.inputBytes) throw fault('Input byte limit exceeded.', EXIT.limit);
      chunks.push(chunk);
    }
    try { return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks))); }
    catch { throw fault('Input must be one UTF-8 JSON object.', EXIT.invalid); }
  } finally { clearTimeout(timer); }
}
async function main() {
  const args = process.argv.slice(2);
  if (args.length === 1 && args[0] === '--help') {
    return reply(envelope(true, { input: 'One JSON object on stdin', operations: Object.keys(allowed), limits: LIMITS, exits: EXIT }), 0);
  }
  if (args.length) throw fault('Only --help or one JSON request on stdin is accepted.', EXIT.invalid);
  const input = await readInput();
  const worker = new Worker(__filename, { workerData: input, resourceLimits: { maxOldGenerationSizeMb: LIMITS.heapMb, maxYoungGenerationSizeMb: 8, stackSizeMb: 2 } });
  let done = false;
  function finish(code, body) {
    if (done) return;
    done = true;
    clearTimeout(timer);
    worker.unref();
    void worker.terminate();
    reply(body, code);
  }
  const timer = setTimeout(() => finish(EXIT.limit, envelope(false, { error: 'Execution deadline exceeded.' })), LIMITS.runMs);
  worker.once('message', message => finish(message.code, message.body));
  worker.once('error', error => {
    const code = error.code === 'ERR_WORKER_OUT_OF_MEMORY' ? EXIT.limit : EXIT.internal;
    finish(code, envelope(false, { error: code === EXIT.limit ? 'Worker memory limit exceeded.' : 'Worker unavailable.' }));
  });
  worker.once('exit', () => finish(EXIT.internal, envelope(false, { error: 'Worker ended without a result.' })));
}

if (!isMainThread) workerMain();
else main().catch(error => reply(envelope(false, { error: error.exit ? error.message : 'Input or worker unavailable.' }), error.exit || EXIT.internal));
