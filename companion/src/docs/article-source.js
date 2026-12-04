'use strict';
// Finds the Markdown source of a bundled article so it can be opened in an external editor.
// The page sends only an article id (for example docs/features/README.md); this module checks it
// against the ids in the bundled docs.json and resolves it inside the source checkout, never outside.
const fs = require('node:fs');
const path = require('node:path');

const ID_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}(\/[A-Za-z0-9][A-Za-z0-9._-]{0,99}){0,5}\.md$/;

// Returns { ok: true } or { ok: false, error } for an article id sent by the page.
function checkArticleId(id, knownIds) {
  if (typeof id !== 'string' || !id || id.length > 400) return { ok: false, error: 'invalid request' };
  if (!ID_RE.test(id) || id.split('/').some((seg) => seg === '.' || seg === '..')) return { ok: false, error: 'That is not an article id.' };
  if (!knownIds || !knownIds.has(id)) return { ok: false, error: 'That article is not in this build.' };
  return { ok: true };
}

// Resolves the id inside dir. Returns { ok, path } or { ok: false, error }.
function resolveSource(dir, id) {
  if (!dir) return { ok: false, error: 'No source checkout is available, so there is no article file to open.' };
  const base = path.resolve(dir);
  const full = path.resolve(base, ...id.split('/'));
  const rel = path.relative(base, full);
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) return { ok: false, error: 'That article is outside the source checkout.' };
  let st; try { st = fs.statSync(full); } catch { return { ok: false, error: `${id} is not in the source checkout at ${base}.` }; }
  if (!st.isFile()) return { ok: false, error: `${id} is not a file.` };
  return { ok: true, path: full };
}

module.exports = { checkArticleId, resolveSource, ID_RE };
