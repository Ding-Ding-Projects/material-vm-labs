'use strict';
// Build logs for the standalone build app, main process only. Every line the build streams to the
// window is also appended to a plain text file under <userData>/build-logs, so the log can be opened
// in an external editor (editor-ipc.js) after or during a run. The page never names a path: it asks
// for the list of recent logs and gets back paths this module wrote.
const fs = require('node:fs');
const path = require('node:path');

const KEEP = 20;                            // newest logs kept; older ones are removed when a run starts
const MAX_BYTES = 32 * 1024 * 1024;         // one log never grows past this; a note says it was cut
const NAME_RE = /^build-\d{8}-\d{6}-(build|run|installer)\.log$/;
const ACTIONS = new Set(['build', 'run', 'installer']);

// build-20261203-141502-installer.log, from the local time the run started.
function logName(action, date) {
  if (!ACTIONS.has(action)) throw new Error('unknown build action');
  const d = date instanceof Date && !Number.isNaN(date.getTime()) ? date : new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `build-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}-${action}.log`;
}

// Names this module may list or remove: only its own log files, never anything else in the folder.
const isLogName = (n) => typeof n === 'string' && NAME_RE.test(n);

// Newest first; names sort by time because the stamp is fixed width.
function newestFirst(names) { return names.filter(isLogName).sort().reverse(); }

function createLogTap(dir, opts = {}) {
  const keep = opts.keep || KEEP;
  const max = opts.maxBytes || MAX_BYTES;
  let current = null; // { file, bytes, cut }

  function prune() {
    let names = [];
    try { names = newestFirst(fs.readdirSync(dir)); } catch { return; }
    for (const n of names.slice(keep - 1)) { try { fs.rmSync(path.join(dir, n), { force: true }); } catch { /* left for the next prune */ } }
  }
  function begin(action, date) {
    fs.mkdirSync(dir, { recursive: true });
    prune();
    const file = path.join(dir, logName(action, date));
    fs.writeFileSync(file, `# Material VM Labs build log: ${action}, started ${(date || new Date()).toISOString()}\n`);
    current = { file, bytes: 0, cut: false };
    return file;
  }
  function line(stream, text) {
    if (!current || current.cut) return;
    const s = (stream === 'err' ? '[stderr] ' : '') + String(text == null ? '' : text).replace(/[\r\n]+/g, ' ') + '\n';
    current.bytes += Buffer.byteLength(s);
    try {
      if (current.bytes > max) { fs.appendFileSync(current.file, `# The log reached ${max} bytes and was cut here; the window kept the rest.\n`); current.cut = true; return; }
      fs.appendFileSync(current.file, s);
    } catch { current.cut = true; }
  }
  function end(state) {
    if (!current) return;
    try { fs.appendFileSync(current.file, `# Finished: ${state.state || 'unknown'}, exit ${state.code == null ? 'none' : state.code}, ${state.seconds == null ? '?' : state.seconds} s\n`); } catch { /* the run result is still shown in the window */ }
    current = null;
  }
  function list() {
    let names = [];
    try { names = newestFirst(fs.readdirSync(dir)); } catch { return []; }
    return names.slice(0, keep).map((n) => {
      const file = path.join(dir, n);
      let bytes = 0; try { bytes = fs.statSync(file).size; } catch { /* removed meanwhile */ }
      const m = /-(build|run|installer)\.log$/.exec(n);
      return { name: n, path: file, bytes, action: m ? m[1] : '', running: !!(current && current.file === file) };
    });
  }
  // Wraps a window so build-ipc.js's own sends also reach the log, without changing build-ipc.js.
  function wrap(win) {
    if (!win) return win;
    return {
      isDestroyed: () => win.isDestroyed(),
      webContents: {
        send(channel, payload) {
          try {
            if (channel === 'build:state' && payload && payload.state === 'running') begin(payload.action);
            else if (channel === 'build:state' && payload) end(payload);
            else if (channel === 'build:line' && payload) line(payload.stream, payload.text);
          } catch { /* logging never stops the build from reporting */ }
          win.webContents.send(channel, payload);
        }
      }
    };
  }
  return { begin, line, end, list, wrap, dir };
}

module.exports = { createLogTap, logName, isLogName, newestFirst, KEEP };
