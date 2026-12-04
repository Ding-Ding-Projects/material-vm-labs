import assert from 'node:assert/strict';
import test from 'node:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

// Every documentation article ships with a Hong Kong Cantonese twin, <name>.yue.md, beside it.
// The site, the in-app reader and the PDF edition all show the twin when it exists, so a missing
// twin means a reader in Cantonese mode silently gets English.
//
// Exceptions: list an article here only when a translation must not exist (for example a file
// that is generated or quoted verbatim), with the reason. Paths are relative to docs/ and use "/".
const NO_TWIN = new Map([
  // ['path/to/article.md', 'reason it must stay English-only'],
]);

const DOCS = fileURLToPath(new URL('../docs/', import.meta.url));

function markdown(dir) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) return markdown(full);
    return entry.name.endsWith('.md') ? [relative(DOCS, full).split(sep).join('/')] : [];
  });
}

const files = markdown(DOCS);
const articles = files.filter((f) => !f.endsWith('.yue.md'));
const twins = new Set(files.filter((f) => f.endsWith('.yue.md')));

test('every documentation article has a Cantonese .yue.md twin', () => {
  assert.ok(articles.length > 50, 'the docs folder was found and read');
  const missing = articles.filter((f) => !NO_TWIN.has(f) && !twins.has(f.replace(/\.md$/, '.yue.md')));
  assert.deepEqual(missing, [], `articles without a .yue.md twin: ${missing.join(', ')}`);
});

test('every Cantonese twin belongs to an English article and the exception list stays accurate', () => {
  const orphans = [...twins].filter((t) => !articles.includes(t.replace(/\.yue\.md$/, '.md')));
  assert.deepEqual(orphans, [], `twins without an English article: ${orphans.join(', ')}`);
  for (const [file, reason] of NO_TWIN) {
    assert.ok(articles.includes(file), `exception ${file} names an existing article`);
    assert.ok(typeof reason === 'string' && reason.length > 10, `exception ${file} says why`);
    assert.ok(!twins.has(file.replace(/\.md$/, '.yue.md')), `exception ${file} has a twin, so remove the exception`);
  }
});

test('a twin keeps the English fenced code blocks exactly', () => {
  const fences = (text) => text.match(/```[\s\S]*?```/g) || [];
  for (const article of articles) {
    const twin = article.replace(/\.md$/, '.yue.md');
    if (!twins.has(twin)) continue;
    const en = fences(readFileSync(join(DOCS, article), 'utf8'));
    const yue = fences(readFileSync(join(DOCS, twin), 'utf8'));
    assert.deepEqual(yue, en, `${twin} changes or drops a code block from ${article}`);
  }
});
