'use strict';
let binding;

const engineVersion = 'PCRE2 10.49 (pcre2-wasm 10.49.3)';
let instance;
async function execute(job) {
  if (typeof job.pattern !== 'string' || job.pattern.length > 512) throw new RangeError('The PCRE2 pattern limit is 512 UTF-16 units.');
  if (typeof job.subject !== 'string' || job.subject.length > 2048) throw new RangeError('The PCRE2 test subject limit is 2,048 UTF-16 units.');
  if (typeof job.flags !== 'string' || !/^[imsxuUAD]*$/.test(job.flags) || new Set(job.flags).size !== job.flags.length) throw new TypeError('Use distinct PCRE2 flags from i, m, s, x, u, U, A and D.');
  if (!job.pattern.isWellFormed() || !job.subject.isWellFormed()) throw new TypeError('PCRE2 takes UTF-8 input. Replace unpaired surrogates first.');
  binding ||= import('./vendor/pcre2-wasm/js/pcre2.js');
  const { createPCRE2, parseFlags } = await binding;
  instance ||= await createPCRE2();
  const start = performance.now();
  const match = instance.match(job.pattern, job.subject, parseFlags(job.flags), { matchLimit: 30000, depthLimit: 250 });
  return { engine: engineVersion, ms: performance.now() - start, match };
}
async function handle(job, post) {
  try { post({ id: job.id, ok: true, result: await execute(job) }); }
  catch (error) { post({ id: job.id, ok: false, error: String(error.message || error).slice(0, 400) }); }
}
if (typeof self !== 'undefined') self.onmessage = event => handle(event.data, data => self.postMessage(data));
else {
  const { parentPort } = require('node:worker_threads');
  parentPort.on('message', job => handle(job, data => parentPort.postMessage(data)));
}
