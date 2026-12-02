import { pathToFileURL } from 'node:url';

export const maxWordBytes = 2 * 1024 * 1024;

export function parseGoldenWords(json) {
  if (Buffer.byteLength(json, 'utf8') > maxWordBytes) throw new Error('The wording file is larger than 2 MB.');
  let value;
  try { value = JSON.parse(json.replace(/^\uFEFF/, '')); } catch { throw new Error('That is not a valid JSON file.'); }
  if (!value || (value.schemaVersion !== undefined && value.schemaVersion !== 1) || !value.entries || typeof value.entries !== 'object') {
    throw new Error('The wording file must contain a supported entries map.');
  }
  const entries = Array.isArray(value.entries) ? value.entries.map((entry) => [entry?.from, entry?.to]) : Object.entries(value.entries);
  if (!entries.length || entries.length > 1024) throw new Error('The wording file must contain 1 to 1024 entries.');
  const seen = new Set();
  for (const [from, to] of entries) {
    if ([from, to].some((text) => typeof text !== 'string' || !text.trim() || text.length > 120 || /\p{Cc}/u.test(text)) ||
        seen.has(from.toLowerCase())) throw new Error('The wording file contains an invalid or duplicate entry.');
    seen.add(from.toLowerCase());
  }
  return entries.sort(([a], [b]) => b.length - a.length);
}

export async function readLocalInput(input, maxBytes = maxWordBytes) {
  const chunks = [];
  let bytes = 0;
  for await (const chunk of input) {
    bytes += chunk.length;
    if (bytes > maxBytes) throw new Error('The local viewer input is too large.');
    chunks.push(chunk);
  }
  return new TextDecoder('utf-8', { fatal: true }).decode(Buffer.concat(chunks));
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const packed = await readLocalInput(process.stdin, Math.ceil(maxWordBytes / 3) * 4);
    const text = new TextDecoder('utf-8', { fatal: true }).decode(Buffer.from(packed, 'base64'));
    process.stdout.write(String(parseGoldenWords(text).length));
  }
  catch (error) { console.error(error.message); process.exitCode = 1; }
}
