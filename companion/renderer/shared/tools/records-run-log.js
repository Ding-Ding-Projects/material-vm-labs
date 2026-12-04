'use strict';
// Pure helpers for the "Update coming soon" live console: GitHub Actions log lines, their markers
// and ANSI colour codes. Nothing here builds HTML: the console turns the segments into elements with
// textContent, so a log line can never inject markup. Loaded in the renderer as window.MVLRunLog
// and by the Node tests through module.exports.
(function (root) {
  // The 16 basic colours are returned as palette indexes (0-15) and styled by CSS classes, so light
  // and dark themes can tune them. 256-colour and true-colour codes become rgb() strings built only
  // from numbers clamped to 0-255.
  const clamp = (n) => Math.max(0, Math.min(255, Number(n) | 0));
  const rgb = (r, g, b) => `rgb(${clamp(r)}, ${clamp(g)}, ${clamp(b)})`;
  function color256(n) {
    n = clamp(n);
    if (n < 16) return n;
    if (n < 232) { const v = n - 16; const s = [0, 95, 135, 175, 215, 255]; return rgb(s[Math.floor(v / 36)], s[Math.floor(v / 6) % 6], s[v % 6]); }
    const g = 8 + (n - 232) * 10; return rgb(g, g, g);
  }
  const fresh = () => ({ fg: null, bg: null, bold: false, dim: false, italic: false, underline: false, inverse: false });

  // Applies one SGR parameter list ("1;31", "38;5;208", "") to a style and returns the new style.
  function applySgr(style, params) {
    const s = { ...style };
    const p = params === '' ? [0] : params.split(/[;:]/).map((x) => (x === '' ? 0 : Number(x)));
    for (let i = 0; i < p.length; i++) {
      const c = p[i];
      if (!Number.isFinite(c)) continue;
      if (c === 0) Object.assign(s, fresh());
      else if (c === 1) s.bold = true;
      else if (c === 2) s.dim = true;
      else if (c === 3) s.italic = true;
      else if (c === 4) s.underline = true;
      else if (c === 7) s.inverse = true;
      else if (c === 22) { s.bold = false; s.dim = false; }
      else if (c === 23) s.italic = false;
      else if (c === 24) s.underline = false;
      else if (c === 27) s.inverse = false;
      else if (c >= 30 && c <= 37) s.fg = c - 30;
      else if (c >= 90 && c <= 97) s.fg = c - 90 + 8;
      else if (c === 39) s.fg = null;
      else if (c >= 40 && c <= 47) s.bg = c - 40;
      else if (c >= 100 && c <= 107) s.bg = c - 100 + 8;
      else if (c === 49) s.bg = null;
      else if (c === 38 || c === 48) {
        const key = c === 38 ? 'fg' : 'bg';
        if (p[i + 1] === 5 && i + 2 < p.length) { s[key] = color256(p[i + 2]); i += 2; }
        else if (p[i + 1] === 2 && i + 4 < p.length) { s[key] = rgb(p[i + 2], p[i + 3], p[i + 4]); i += 4; }
      }
    }
    return s;
  }

  // Splits one line into [{ text, fg, bg, bold, dim, italic, underline }]. SGR sequences change the
  // style; every other escape sequence (cursor moves, erase, OSC titles and links) is dropped, and so
  // are stray control characters. `start` carries the style over from the previous line.
  function parseAnsi(line, start) {
    const s = String(line == null ? '' : line);
    const out = [];
    let style = start ? { ...start } : fresh();
    let buf = '';
    const flush = () => { if (buf) { out.push({ text: buf, ...style }); buf = ''; } };
    for (let i = 0; i < s.length; i++) {
      const ch = s[i];
      if (ch === '\u001b') {
        const next = s[i + 1];
        if (next === '[') {
          // CSI: parameter bytes 0x30-0x3F, intermediate bytes 0x20-0x2F, one final byte 0x40-0x7E.
          let j = i + 2;
          while (j < s.length && s.charCodeAt(j) >= 0x30 && s.charCodeAt(j) <= 0x3f) j++;
          const params = s.slice(i + 2, j);
          let k = j;
          while (k < s.length && s.charCodeAt(k) >= 0x20 && s.charCodeAt(k) <= 0x2f) k++;
          const code = s.charCodeAt(k);
          if (!(code >= 0x40 && code <= 0x7e)) { i += 1; continue; } // malformed: drop the escape only
          if (s[k] === 'm' && k === j && /^[0-9;:]*$/.test(params)) { flush(); style = applySgr(style, params); }
          i = k; // any other CSI sequence is dropped whole
          continue;
        }
        if (next === ']') { // OSC: up to BEL or ESC backslash
          let j = i + 2;
          while (j < s.length && s[j] !== '\u0007' && !(s[j] === '\u001b' && s[j + 1] === '\\')) j++;
          i = s[j] === '\u001b' ? j + 1 : j;
          continue;
        }
        i += 1; // a two-character escape
        continue;
      }
      if (ch === '\t') { buf += '    '; continue; }
      if (ch < ' ' || ch === '\u007f') continue;
      buf += ch;
    }
    flush();
    return { segments: out, end: style };
  }
  const stripAnsi = (line) => parseAnsi(line).segments.map((x) => x.text).join('');

  // GitHub's workflow markers at the start of a line.
  const MARKERS = [
    ['group', /^##\[group\]/], ['endgroup', /^##\[endgroup\]/], ['error', /^##\[error\]/], ['warning', /^##\[warning\]/],
    ['notice', /^##\[notice\]/], ['debug', /^##\[debug\]/], ['command', /^##\[command\]/], ['section', /^##\[section\]/], ['command', /^\[command\]/]
  ];
  function classify(text) {
    const t = String(text == null ? '' : text);
    for (const [kind, re] of MARKERS) { const m = re.exec(t); if (m) return { kind, body: t.slice(m[0].length) }; }
    return { kind: 'plain', body: t };
  }

  // A full log line: "2026-12-04T02:34:32.8545150Z text" (the very first line may start with a BOM).
  function parseLine(raw) {
    const s = String(raw == null ? '' : raw).replace(/^﻿/, '').replace(/\r$/, '');
    const m = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z) ?(.*)$/.exec(s);
    const ts = m ? Date.parse(m[1].replace(/(\.\d{3})\d+Z$/, '$1Z')) : null;
    const c = classify(m ? m[2] : s);
    return { ts: Number.isFinite(ts) ? ts : null, kind: c.kind, body: c.body };
  }
  // The whole log, keeping at most the last `max` lines. ANSI style carries across lines, as in a
  // terminal. Each line: { n, ts, kind, body, plain, segments }.
  function parseLog(text, max) {
    const raw = String(text || '').split('\n');
    if (raw.length && raw[raw.length - 1] === '') raw.pop();
    const from = max && raw.length > max ? raw.length - max : 0;
    const out = [];
    let style = null;
    for (let i = from; i < raw.length; i++) {
      const l = parseLine(raw[i]);
      const p = parseAnsi(l.body, style);
      style = p.end;
      out.push({ n: i + 1, ts: l.ts, kind: l.kind, body: l.body, plain: p.segments.map((x) => x.text).join(''), segments: p.segments });
    }
    return { lines: out, dropped: from };
  }
  const firstProblem = (lines) => {
    const i = lines.findIndex((l) => l.kind === 'error');
    return i >= 0 ? i : lines.findIndex((l) => l.kind === 'warning');
  };

  const api = { parseAnsi, applySgr, stripAnsi, classify, parseLine, parseLog, firstProblem, color256 };
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.MVLRunLog = api;
})(typeof window !== 'undefined' ? window : null);
