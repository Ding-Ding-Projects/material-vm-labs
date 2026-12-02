#!/usr/bin/env node
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { extname } from 'node:path';

const git = (args) => execFileSync('git', ['--no-replace-objects', '--literal-pathspecs', ...args], {
  encoding: 'buffer',
  maxBuffer: 1 << 28,
});
const gitText = (args) => git(args).toString('utf8');
const EXCLUDED = [
  /(^|\/)(node_modules|vendor|third_party|dist|out|_site|bin|obj)\//i,
  /(^|\/)(package-lock\.json|npm-shrinkwrap\.json|pnpm-lock\.yaml|yarn\.lock)$/i,
  /\.(woff2?|ttf|otf|png|ico|jpe?g|gif|webp|svg|pdf|zip|exe|dll|nupkg|mp[34])$/i,
  /^design\/canvases\/.*\/frames\//,
];
const GENERATED = /^companion\/renderer\/shared\/(schemes\.js|m3-tokens\.css)$/;
const SOURCE = new Set(['.ps1', '.psm1', '.js', '.mjs', '.cs', '.bat', '.cmd', '.sh']);
const STYLE = new Set(['.css', '.html', '.xaml', '.xml']);
const order = ['source', 'tests', 'styles and markup', 'documentation', 'other', 'design references', 'generated'];
const outsideProject = new Set(['design references', 'generated']);
const blankRow = () => ({ files: 0, total: 0, nonBlank: 0, agent: 0, people: 0 });

function kind(file) {
  if (GENERATED.test(file)) return 'generated';
  if (file.startsWith('design/')) return 'design references';
  if (/^tests\/|\.test\.(js|mjs|ps1)$/.test(file)) return 'tests';
  const ext = extname(file).toLowerCase();
  if (SOURCE.has(ext)) return 'source';
  if (STYLE.has(ext)) return 'styles and markup';
  if (ext === '.md') return 'documentation';
  return 'other';
}

function add(target, row) {
  for (const key of Object.keys(target)) target[key] += row[key];
}

function count(revision) {
  const commit = gitText(['rev-parse', '--verify', '--end-of-options', `${revision}^{commit}`]).trim();
  if (gitText(['rev-parse', '--is-shallow-repository']).trim() === 'true') {
    throw new Error('Full Git history is required for surviving-line attribution.');
  }

  const agentIdentity = /^(?:Claude(?: Fable [\d.]+)? <noreply@anthropic\.com>|github-actions\[bot\] <\d+\+github-actions\[bot\]@users\.noreply\.github\.com>)$/i;
  const agentCommits = new Set();
  const history = gitText(['log', '--no-show-signature', '-z', '--format=%H%x00%an <%ae>%x00%(trailers:key=Co-Authored-By,valueonly,unfold)', commit]).split('\0');
  for (let i = 0; i + 2 < history.length; i += 3) {
    const [sha, author, trailers] = history.slice(i, i + 3);
    if (agentIdentity.test(author) || trailers.split('\n').some((trailer) => agentIdentity.test(trailer.trim()))) {
      agentCommits.add(sha);
    }
  }

  const rows = {};
  const generatedFiles = [];
  const files = gitText(['ls-tree', '-r', '-z', commit]).split('\0').filter(Boolean);
  let excludedFiles = 0;
  for (const entry of files) {
    const separator = entry.indexOf('\t');
    const [mode, type, oid] = entry.slice(0, separator).split(' ');
    const file = entry.slice(separator + 1);
    if (type !== 'blob' || !mode.startsWith('100') || EXCLUDED.some((pattern) => pattern.test(file))) {
      excludedFiles++;
      continue;
    }

    const blob = git(['cat-file', 'blob', oid]);
    if (blob.includes(0)) {
      excludedFiles++;
      continue;
    }
    const text = blob.toString('utf8');
    const lines = text.split('\n');
    if (lines.at(-1) === '') lines.pop();
    const row = { ...blankRow(), files: 1, total: lines.length, nonBlank: lines.filter((line) => line.trim()).length };
    if (row.total) {
      const blame = gitText(['-c', 'blame.ignoreRevsFile=', 'blame', '--line-porcelain', commit, '--', file]);
      for (const match of blame.matchAll(/^([\da-f]{40}|[\da-f]{64}) \d+ \d+(?: \d+)?$/gm)) {
        row[agentCommits.has(match[1]) ? 'agent' : 'people']++;
      }
      if (row.agent + row.people !== row.total) throw new Error(`Line attribution differs from the blob count for ${file}`);
    }
    const category = kind(file);
    if (category === 'generated') generatedFiles.push(file);
    rows[category] ??= blankRow();
    add(rows[category], row);
  }

  const project = blankRow();
  const grand = blankRow();
  for (const [category, row] of Object.entries(rows)) {
    if (!outsideProject.has(category)) add(project, row);
    add(grand, row);
  }

  const excluded = EXCLUDED.map(String);
  return { commit, rows, project, grand, generatedFiles, excludedFiles, excluded };
}

function render({ commit, rows, project, grand, excludedFiles }) {
  const tableRow = (label, row) => {
    const values = [row.files, row.total, row.nonBlank, row.agent, row.people];
    return `| ${label} | ${values.map((value) => value.toLocaleString('en-US')).join(' | ')} |`;
  };
  const out = [
    `Line count at \`${commit}\`, reproduced with \`node scripts/count-lines.mjs --revision ${commit}\`.`,
    '', '| Kind | Files | Lines | Non-blank | Agent lines | People lines |',
    '| --- | ---: | ---: | ---: | ---: | ---: |',
  ];
  for (const category of order) {
    if (!rows[category]) continue;
    const label = outsideProject.has(category) ? `${category} (outside the project total)` : category;
    out.push(tableRow(label, rows[category]));
  }
  out.push(tableRow('**Project total**', project), tableRow('**Grand total of counted files**', grand));
  out.push(
    `| Excluded entries (not counted) | ${excludedFiles.toLocaleString('en-US')} | | | | |`,
    '',
    'Excluded: third-party and dependency directories, build output, package lockfiles, fonts, images, PDFs, archives, design frames, binary blobs, symbolic links and submodules. These are not project-authored text.',
    'Attribution: surviving lines are assigned using Git blame at the release commit. Known Claude and GitHub Actions identities count as agents when recorded as the author or in an actual Co-Authored-By trailer. All other lines count toward people under this rule.',
  );
  console.log(out.join('\n'));
}

const args = process.argv.slice(2);
if (args.length === 2 && args[0] === '--from-json') {
  render(JSON.parse(readFileSync(args[1], 'utf8').replace(/^\uFEFF/, '')));
} else {
  const json = args[0] === '--json';
  if (json) args.shift();
  if (args.length && (args.length !== 2 || args[0] !== '--revision' || !args[1])) {
    throw new Error('Usage: node scripts/count-lines.mjs [--json] [--revision <commit-or-tag>] or --from-json <file>');
  }
  const result = count(args[1] ?? 'HEAD');
  if (json) console.log(JSON.stringify(result, null, 2));
  else render(result);
}
