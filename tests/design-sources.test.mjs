import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../design/canvases/', import.meta.url));
const requiredGroups = [
  '01-material-vm-labs', '02-material-vm-labs-expressive', '03-tools',
  '04-manager-calm', '05-domain-controller', '06-domain-lab',
];

function inventory(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    const file = path.join(directory, entry.name);
    return entry.isDirectory() ? inventory(file) : [file];
  });
}

test('each preserved design board belongs to one local canvas or fragment', () => {
  const files = inventory(root);
  const boards = new Set(files.filter(file => file.endsWith('.dc.html')));
  const indexed = new Set();
  const manifests = files.filter(file => /^canvas(?:\.fragment)?\.json$/.test(path.basename(file)));
  for (const group of requiredGroups) {
    assert.ok(manifests.some(file => path.relative(root, file).split(path.sep)[0] === group),
      `Missing design collection: ${group}`);
  }
  for (const manifest of manifests) {
    const canvas = JSON.parse(readFileSync(manifest, 'utf8'));
    const names = Object.keys(canvas.boards);
    assert.ok(names.length, `Empty board collection: ${manifest}`);
    const base = manifest.endsWith('.fragment.json') ? root : path.dirname(manifest);
    for (const name of names) {
      const board = path.resolve(base, name);
      assert.ok(boards.has(board), `Missing local board: ${name}`);
      assert.ok(!indexed.has(board), `Repeated board: ${name}`);
      indexed.add(board);
    }
  }
  assert.deepEqual(indexed, boards, 'Every checked-in board must be indexed');
});
