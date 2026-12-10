// Copies the remote Quick pack engine from Material File Encryptor (the reference implementation) at
// a given commit into companion/src/vendor/remote-pack, with a PIN.json of file hashes. Usage:
//   node scripts/sync-remote-pack.mjs <path-to-material-file-encryptor-clone> [--check]
// The engine is ES modules; the folder's own package.json marks it so. Material File Encryptor is
// GPL-3.0, so its licence travels with the copy.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dest = path.join(root, 'companion', 'src', 'vendor', 'remote-pack');
const [clone, flag] = process.argv.slice(2);
if (!clone) { console.error('usage: node scripts/sync-remote-pack.mjs <clone> [--check]'); process.exit(2); }
const FILES = [
  'LICENSE',
  'src/features/virtual-disks/quick-pack.js', 'src/features/virtual-disks/limits.js',
  'src/features/virtual-disks/remote-pack/github.js', 'src/features/virtual-disks/remote-pack/huisrc.js', 'src/features/virtual-disks/remote-pack/limits.js',
  'src/features/virtual-disks/remote-pack/parts.js', 'src/features/virtual-disks/remote-pack/password.js', 'src/features/virtual-disks/remote-pack/service.js',
  'src/features/virtual-disks/remote-pack/workflow.js', 'src/features/virtual-disks/remote-pack/zip.js', 'src/features/virtual-disks/remote-pack/runner/pack.ps1',
  'src/main/split-storage/github-sign-in.js',
];
const commit = execFileSync('git', ['-C', clone, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
const sha = (b) => createHash('sha256').update(b).digest('hex');
const manifest = FILES.map((f) => { const body = execFileSync('git', ['-C', clone, 'show', `${commit}:${f}`]); return { file: f, sha256: sha(body), body }; });
if (flag === '--check') {
  const bad = manifest.filter((m) => { const p = path.join(dest, m.file); return !fs.existsSync(p) || sha(fs.readFileSync(p)) !== m.sha256; });
  if (bad.length) { for (const b of bad) console.error('differs: ' + b.file); process.exit(1); }
  console.log(`vendored copy matches ${commit}`); process.exit(0);
}
fs.rmSync(dest, { recursive: true, force: true });
for (const m of manifest) { const p = path.join(dest, m.file); fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, m.body); }
fs.writeFileSync(path.join(dest, 'package.json'), JSON.stringify({ type: 'module', private: true, description: 'Remote Quick pack engine, vendored from Material File Encryptor (GPL-3.0)' }, null, 2) + '\n');
fs.writeFileSync(path.join(dest, 'PIN.json'), JSON.stringify({ source: 'Ding-Ding-Projects/material-file-encryptor', commit, license: 'GPL-3.0', files: manifest.map(({ file, sha256 }) => ({ file, sha256 })) }, null, 2) + '\n');
console.log(`vendored ${manifest.length} files at ${commit}`);
