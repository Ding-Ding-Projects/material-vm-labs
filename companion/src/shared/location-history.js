'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { execFile } = require('node:child_process');
const records = require('./location-records');
const queues = new Map();

// The command receives only a component-owned directory, a fixed filename, and the kind.
// No user folder is enumerated and no remote or network commands are available.
function attach(directory, database) {
  const marker = path.join(directory, '.git');
  const pointer = 'gitdir: ' + path.relative(directory, database).split(path.sep).join('/') + '\n';
  try { fs.writeFileSync(marker, pointer, { flag: 'wx', mode: 0o600 }); }
  catch (error) {
    if (error.code !== 'EEXIST') throw error;
    const stat = fs.lstatSync(marker);
    const legacy = 'gitdir: ' + database + '\n';
    if (!stat.isFile() || stat.nlink !== 1 || stat.size > Math.max(Buffer.byteLength(pointer), Buffer.byteLength(legacy))
      || ![pointer, legacy].includes(fs.readFileSync(marker, 'utf8'))) {
      throw new Error('An unrelated history already owns this record folder.');
    }
  }
}

async function record(historyRoot, directory, kind, bytes) {
  const empty = path.join(historyRoot, 'empty');
  const database = path.join(historyRoot, 'objects.git');
  fs.mkdirSync(empty, { recursive: true, mode: 0o700 });
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^GIT_/i.test(key)));
  Object.assign(env, {
    GIT_CONFIG_NOSYSTEM: '1', GIT_CONFIG_GLOBAL: process.platform === 'win32' ? 'NUL' : '/dev/null',
    GIT_ALLOW_PROTOCOL: '', GIT_TERMINAL_PROMPT: '0', GIT_NO_LAZY_FETCH: '1',
    GIT_AUTHOR_NAME: 'Material VM Labs', GIT_AUTHOR_EMAIL: 'history@localhost',
    GIT_COMMITTER_NAME: 'Material VM Labs', GIT_COMMITTER_EMAIL: 'history@localhost'
  });
  const base = ['-c', 'core.hooksPath=' + empty, '-c', 'gc.auto=0', '-c', 'commit.gpgSign=false', '-c', 'core.autocrlf=false', '-c', 'core.longpaths=true'];
  const options = { env, cwd: historyRoot, windowsHide: true, timeout: 10000, maxBuffer: 8192 };
  const git = (args, input) => new Promise((resolve, reject) => {
    const child = execFile('git', [...base, ...args], options, (error, stdout) => error ? reject(error) : resolve(stdout.trim()));
    child.stdin.on('error', () => {});
    child.stdin.end(input);
  });
  if (!fs.existsSync(database)) await git(['init', '--bare', '--template=' + empty, '--initial-branch=main', 'objects.git']);
  attach(directory, database);
  // Use only the validated bytes as input. Worktree attributes, filters, staged content and
  // arbitrary neighboring files are never consulted. Compare-and-swap the one owned ref.
  const filename = records.filenames[kind];
  if (!filename || bytes !== records.canonicalAppearance(JSON.parse(bytes))) throw new Error('Invalid appearance history record.');
  const work = (args, input) => git(['--git-dir=objects.git', ...args], input);
  let parent = '';
  try { parent = await work(['rev-parse', '--verify', '--quiet', 'refs/heads/main']); }
  catch (error) { if (error.code !== 1) throw error; }
  const blob = await work(['hash-object', '-w', '--stdin', '--no-filters'], bytes);
  const tree = await work(['mktree'], '100644 blob ' + blob + '\t' + filename + '\n');
  if (parent && await work(['rev-parse', parent + '^{tree}']) === tree) return;
  const commit = await work(['commit-tree', tree, ...(parent ? ['-p', parent] : []), '-m', 'Save appearance settings']);
  await work(['update-ref', 'refs/heads/main', commit, parent || '0'.repeat(commit.length)]);
}

function enqueue(root, directory, kind, bytes) {
  const previous = queues.get(root) || Promise.resolve();
  const pending = previous.catch(() => {}).then(() => record(root, directory, kind, bytes));
  queues.set(root, pending);
  pending.finally(() => { if (queues.get(root) === pending) queues.delete(root); }).catch(() => {});
  return pending;
}

module.exports = { enqueue, attach };
