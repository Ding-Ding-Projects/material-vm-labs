import { readdirSync, readFileSync } from 'node:fs';
import { join, posix } from 'node:path';

export function articleTitle(id, md) {
  const title = /^#\s+(.+)$/m.exec(md);
  return title ? title[1].replace(/[*_`]/g, '').trim()
    : posix.basename(id).replace(/\.\w+$/, '').replace(/[-_]+/g, ' ').replace(/\b\p{L}/gu, c => c.toUpperCase());
}

// Read the original article tree independently of the generator's selected inputs.
export function verifyArticles(repo, docs) {
  const rows = new Map();
  for (const doc of docs) {
    if (rows.has(doc.id)) throw new Error('Duplicate bundled article: ' + doc.id);
    rows.set(doc.id, doc);
  }
  function visit(dir) {
    for (const entry of readdirSync(join(repo, dir), { withFileTypes: true })) {
      const id = posix.join(dir, entry.name);
      if (entry.isDirectory()) visit(id);
      else if (entry.isFile() && /\.(md|markdown)$/i.test(id)) {
        const doc = rows.get(id);
        if (!doc) throw new Error('Missing bundled article: ' + id);
        const title = articleTitle(id, readFileSync(join(repo, id), 'utf8').replace(/^\uFEFF/, ''));
        if (doc.title !== title) throw new Error('Bundled article title mismatch: ' + id);
        rows.delete(id);
      }
    }
  }
  visit('docs');
  for (const id of rows.keys()) {
    if (id.startsWith('docs/')) throw new Error('Unknown bundled article: ' + id);
  }
}
