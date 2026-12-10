// Copies Installer Studio's src/ from a local clone at a given commit into
// companion/src/vendor/installer-studio, so the app embeds the reference studio
// instead of its own builder. Usage:
//   node scripts/sync-installer-studio.mjs <path-to-installer-studio-clone> [--check]
// --check only compares the vendored copy with the clone and exits 1 on any difference.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dest = path.join(root, 'companion', 'src', 'vendor', 'installer-studio');
const [clone, flag] = process.argv.slice(2);
if (!clone) { console.error('usage: node scripts/sync-installer-studio.mjs <clone> [--check]'); process.exit(2); }

const git = (...a) => execFileSync('git', ['-C', clone, ...a], { encoding: 'utf8' }).trim();
const commit = git('rev-parse', 'HEAD');
if (git('status', '--porcelain', '--', 'src', 'LICENSE')) { console.error('The clone has uncommitted changes under src/; commit them first.'); process.exit(1); }

// Every tracked file under src/ plus the licence, read from the commit itself.
const files = git('ls-files', '--', 'src', 'LICENSE').split('\n').filter(Boolean).filter((f) => f !== 'src/cli.js');
const sha = (b) => createHash('sha256').update(b).digest('hex');
const manifest = files.map((f) => {
  const body = execFileSync('git', ['-C', clone, 'show', `${commit}:${f}`]);
  return { file: f, sha256: sha(body), body };
});

if (flag === '--check') {
  const bad = manifest.filter((m) => { const p = path.join(dest, m.file); return !fs.existsSync(p) || sha(fs.readFileSync(p)) !== m.sha256; });
  if (bad.length) { for (const b of bad) console.error('differs: ' + b.file); process.exit(1); }
  console.log(`vendored copy matches ${commit}`);
  process.exit(0);
}

fs.rmSync(dest, { recursive: true, force: true });
for (const m of manifest) {
  const p = path.join(dest, m.file);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, m.body);
}
const pin = { source: 'Ding-Ding-Projects/installer-studio', commit, files: manifest.map(({ file, sha256 }) => ({ file, sha256 })) };
fs.writeFileSync(path.join(dest, 'PIN.json'), JSON.stringify(pin, null, 2) + '\n');
console.log(`vendored ${manifest.length} files at ${commit}`);
