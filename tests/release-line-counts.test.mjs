import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const script = fileURLToPath(new URL('../scripts/count-lines.mjs', import.meta.url));

test('reports surviving lines from the exact tagged tree regardless of index and working files', (t) => {
  const cwd = mkdtempSync(join(tmpdir(), 'release-count-fixture-'));
  t.after(() => rmSync(cwd, { recursive: true, force: true }));
  const git = (...args) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
  const write = (name, contents) => {
    const path = join(cwd, name);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, contents);
  };
  git('init', '-q');
  git('config', 'core.autocrlf', 'false');
  git('config', 'commit.gpgsign', 'false');
  git('config', 'user.name', 'Person');
  git('config', 'user.email', 'person@example.test');
  write('src/source file.js', 'removed\r\nkept\r\n');
  write('tests/a.test.js', '');
  write('view.css', 'body {}\n');
  write('design/board.html', '<main></main>\n');
  write('node_modules/library/file.js', 'third party\n');
  write('companion/renderer/shared/schemes.js', '\n');
  write('binary.bin', Buffer.from([65, 0, 66]));
  git('add', '.');
  git('commit', '-qm', 'Initial work', '-m', 'Mentions Co-Authored-By: Claude <noreply@anthropic.com> within prose.');
  write('src/source file.js', 'kept\r\nadded');
  git('add', '.');
  git('commit', '-qm', 'Edit source', '-m', 'Co-Authored-By: Claude Fable 5.2 <noreply@anthropic.com>');
  git('tag', 'release-fixture');
  const sha = git('rev-parse', 'HEAD');

  write('later.md', 'Later change\n');
  git('add', '.');
  git('commit', '-qm', 'Follow-up');
  git('rm', '-q', 'view.css');
  write('src/source file.js', 'Unstaged change\n');
  write('staged.js', 'Staged change\n');
  git('add', 'staged.js');

  const result = JSON.parse(execFileSync(process.execPath, [script, '--json', '--revision', 'release-fixture'], { cwd, encoding: 'utf8' }));
  write('count.json', JSON.stringify(result));
  const markdown = execFileSync(process.execPath, [script, '--from-json', 'count.json'], { cwd, encoding: 'utf8' });
  assert.match(markdown, new RegExp(sha));
  assert.match(markdown, /\| \*\*Grand total of counted files\*\* \| 5 \| 5 \| 4 \| 1 \| 4 \|/);
  assert.equal(result.commit, sha);
  assert.deepEqual(result.rows.source, { files: 1, total: 2, nonBlank: 2, agent: 1, people: 1 });
  assert.equal(result.rows.tests.total, 0);
  assert.equal(result.rows['styles and markup'].total, 1);
  assert.equal(result.rows['design references'].total, 1);
  assert.equal(result.rows.generated.nonBlank, 0);
  assert.equal(result.excludedFiles, 2);
  assert.equal(result.project.total, 3);
  assert.equal(result.grand.total, 5);
  assert.equal(result.grand.agent + result.grand.people, result.grand.total);
});
