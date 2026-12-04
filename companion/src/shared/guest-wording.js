'use strict';
// The owner's applied personal wording, carried into a lab machine created for them so the guest
// Setup app uses the same words. It arrives from the renderer as JSON text, is validated here with the
// same rules as renderer/shared/vocab.js validate(), and travels only on the CLI's standard input into
// that machine's seed. It is never logged, put on a command line or written anywhere else.
const MAX = 2 * 1024 * 1024;

// Returns the canonical JSON text, or throws with a plain reason.
function normalizeGuestWording(text) {
  if (typeof text !== 'string') throw new Error('invalid wording');
  if (text.length > MAX) throw new Error('the wording file is larger than 2 MB');
  let data;
  try { data = JSON.parse(text); } catch { throw new Error('the wording is not valid JSON'); }
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('the wording must be a JSON object');
  if (data.schemaVersion !== 1) throw new Error('unsupported wording schemaVersion; expected 1');
  const e = data.entries;
  if (!e || typeof e !== 'object' || Array.isArray(e)) throw new Error('the wording needs an "entries" object');
  const keys = Object.keys(e);
  if (!keys.length) throw new Error('the wording "entries" object is empty');
  const clean = {};
  for (const k of keys) {
    const v = e[k];
    if (typeof v !== 'string') throw new Error('every wording value must be text');
    if (!k.trim()) throw new Error('a wording entry has an empty phrase');
    if (/[\u0000-\u001f]/.test(k + v)) throw new Error('a wording entry contains a control character');
    clean[k] = v;
  }
  const out = JSON.stringify({ schemaVersion: 1, entries: clean });
  if (out.length > MAX) throw new Error('the wording file is larger than 2 MB');
  return out;
}

module.exports = { normalizeGuestWording, MAX_GUEST_WORDING: MAX };
