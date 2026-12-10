// Makes a lab machine runner copy of a GitHub Actions workflow without touching the original.
//
// The workflow is edited line by line so comments, ordering and quoting survive exactly. Windows jobs
// move to the lab machine runner's labels; Linux and macOS jobs, jobs that pick their runner from an
// expression, and jobs that are already self-hosted keep their runner, each with the reason. Hosted
// Windows images come with Node.js, Python, .NET and Java already installed and a fresh lab machine
// does not, so a converted job that calls one of them without setting it up gets the official setup
// action as its first step. Tools that have no setup action are listed as guest requirements.
// By default the copy runs only when started by hand (workflow_dispatch), so it never runs twice
// beside the original on a push.

export const COPY_SUFFIX = '.lab-runner.yml';
export const BASE_LABELS = ['self-hosted', 'windows', 'material-vm-labs'];

const SETUP = [
  { tool: 'dotnet', version: 'v4', action: 'actions/setup-dotnet', words: ['dotnet'], with: { 'dotnet-version': "'8.0.x'" }, name: 'Set up .NET' },
  { tool: 'node', version: 'v4', action: 'actions/setup-node', words: ['node', 'npm', 'npx', 'pnpm', 'yarn', 'corepack'], with: { 'node-version': "'22'" }, name: 'Set up Node.js' },
  { tool: 'python', version: 'v5', action: 'actions/setup-python', words: ['python', 'python3', 'py', 'pip', 'pip3', 'pipx'], with: { 'python-version': "'3.12'" }, name: 'Set up Python' },
  { tool: 'java', version: 'v4', action: 'actions/setup-java', words: ['java', 'javac', 'mvn', 'gradle', 'gradlew'], with: { distribution: "'temurin'", 'java-version': "'21'" }, name: 'Set up Java' },
  { tool: 'go', version: 'v5', action: 'actions/setup-go', words: ['go'], with: { 'go-version': "'stable'" }, name: 'Set up Go' }
];
// Tools hosted Windows images include that have no setup action: the guest must have them.
const GUEST_ONLY = {
  msbuild: 'vsbuildtools', cl: 'vsbuildtools', vswhere: 'vsbuildtools', cmake: 'cmake', ninja: 'ninja', choco: 'chocolatey',
  docker: 'docker', vcpkg: 'vcpkg', wix: 'wix', candle: 'wix', light: 'wix', signtool: 'windowssdk', makensis: 'nsis', iscc: 'innosetup',
  '7z': 'sevenzip', gh: 'gh', rustc: 'rust', cargo: 'rust', rustup: 'rust', ruby: 'ruby', gem: 'ruby', bundle: 'ruby', php: 'php', composer: 'php'
};
// Ids match the in-guest installer (src/MaterialVmLabs/Guest/install-runner-tools.ps1).
export const GUEST_TOOLS = {
  vsbuildtools: 'Visual Studio Build Tools', cmake: 'CMake', ninja: 'Ninja', chocolatey: 'Chocolatey', docker: 'Docker', vcpkg: 'vcpkg',
  wix: 'WiX Toolset', windowssdk: 'Windows SDK (signtool)', nsis: 'NSIS', innosetup: 'Inno Setup', sevenzip: '7-Zip', gh: 'GitHub CLI',
  rust: 'Rust', ruby: 'Ruby', php: 'PHP', pwsh: 'PowerShell 7 (pwsh)', gitbash: 'Git for Windows (bash)'
};

const indentOf = (line) => line.length - line.trimStart().length;
const isBlankOrComment = (line) => /^\s*(#.*)?$/.test(line);
const stripComment = (v) => v.replace(/\s+#.*$/, '');
const unquote = (v) => v.trim().replace(/^(['"])(.*)\1$/, '$2');

// The [start, end) line range of a top-level key's block, or null.
function topBlock(lines, keyRe) {
  const start = lines.findIndex((l) => indentOf(l) === 0 && keyRe.test(l));
  if (start < 0) return null;
  let end = start + 1;
  while (end < lines.length && (isBlankOrComment(lines[end]) || indentOf(lines[end]) > 0)) end++;
  while (end > start + 1 && isBlankOrComment(lines[end - 1])) end--;
  return [start, end];
}

// Children of a block: each key line at the first indentation found under it, with its range.
function children(lines, start, end) {
  let ind = -1;
  for (let i = start + 1; i < end; i++) if (!isBlankOrComment(lines[i])) { ind = indentOf(lines[i]); break; }
  if (ind < 0) return { indent: -1, items: [] };
  const items = [];
  for (let i = start + 1; i < end; i++) {
    if (isBlankOrComment(lines[i]) || indentOf(lines[i]) !== ind) continue;
    const m = /^\s*(['"]?)([^'":#][^'":]*?)\1\s*:(.*)$/.exec(lines[i]);
    if (m) items.push({ key: m[2].trim(), line: i, rest: m[3] });
  }
  items.forEach((it, k) => {
    let e = k + 1 < items.length ? items[k + 1].line : end;
    while (e > it.line + 1 && isBlankOrComment(lines[e - 1])) e--;
    it.end = e;
  });
  return { indent: ind, items };
}

// Reads a runs-on value: a scalar, a flow list, a block list or a mapping (group, labels).
function readRunsOn(lines, item) {
  const inline = stripComment(item.rest).trim();
  if (inline) {
    if (inline.startsWith('[')) return { kind: 'list', values: inline.replace(/^\[|\]$/g, '').split(',').map(unquote).filter(Boolean) };
    return { kind: 'scalar', values: [unquote(inline)] };
  }
  const values = []; let mapping = false;
  for (let i = item.line + 1; i < item.end; i++) {
    const t = lines[i].trim();
    if (!t || t.startsWith('#')) continue;
    if (t.startsWith('- ')) values.push(unquote(stripComment(t.slice(2))));
    else { mapping = true; values.push(t); }
  }
  return { kind: mapping ? 'mapping' : 'list', values };
}

function classify(runsOn) {
  const all = runsOn.values.join(' ').toLowerCase();
  if (runsOn.kind === 'mapping') return { os: 'group', reason: 'it uses a runner group, which the owner chose on purpose' };
  if (/\$\{\{/.test(all)) return { os: 'expression', reason: 'it picks its runner from an expression (for example a matrix), so it is left for you to review' };
  if (/\bself-hosted\b/.test(all)) return { os: 'self-hosted', reason: 'it already runs on a self-hosted runner' };
  if (/windows/.test(all)) return { os: 'windows' };
  if (/ubuntu|linux/.test(all)) return { os: 'linux', reason: 'it is a Linux job and lab machine runners are Windows' };
  if (/macos/.test(all)) return { os: 'macos', reason: 'it is a macOS job and lab machine runners are Windows' };
  return { os: 'unknown', reason: `its runner "${runsOn.values.join(', ')}" is not a known GitHub-hosted image` };
}

// Words a job's run: scripts call, as lower-case command names.
function commandsIn(text) {
  const words = new Set();
  for (const m of text.matchAll(/(?:^|[\s;&|(`'"])\.?[\\/]?([A-Za-z0-9_.-]+?)(?:\.exe|\.cmd|\.bat)?(?=[\s;&|)`'"]|$)/gm)) words.add(m[1].toLowerCase());
  return words;
}

function jobSetup(lines, job, options = {}) {
  const body = lines.slice(job.line + 1, job.end).join('\n');
  const usesSetup = new Set([...body.matchAll(/uses:\s*['"]?([\w.-]+\/[\w.-]+)/g)].map((m) => m[1].toLowerCase()));
  const runText = [];
  for (let i = job.line + 1; i < job.end; i++) {
    const m = /^(\s*)(?:-\s+)?run:\s*(.*)$/.exec(lines[i]);
    if (!m) continue;
    const head = m[2].trim();
    if (head && !/^[|>][-+]?$/.test(head)) { runText.push(head); continue; }
    const base = indentOf(lines[i]);
    for (let j = i + 1; j < job.end && (isBlankOrComment(lines[j]) || indentOf(lines[j]) > base + (lines[i].trimStart().startsWith('- ') ? 2 : 0)); j++) runText.push(lines[j]);
  }
  const words = commandsIn(runText.join('\n'));
  const add = SETUP.filter((s) => s.words.some((w) => words.has(w)) && !usesSetup.has(s.action));
  const guest = new Set(Object.keys(GUEST_ONLY).filter((w) => words.has(w)).map((w) => GUEST_ONLY[w]));
  // Hosted Windows images have PowerShell 7 and Git Bash; a fresh lab machine has Windows PowerShell 5.1 only.
  const shells = lines.slice(job.line + 1, job.end).join('\n') + '\n' + (options.defaultsText ?? '');
  if (/shell:\s*['"]?pwsh/.test(shells) || words.has('pwsh')) guest.add('pwsh');
  if (/shell:\s*['"]?bash/.test(shells) || words.has('bash')) guest.add('gitbash');
  return { add, guest: [...guest] };
}

function setupStepLines(s, itemIndent, onlyWindows = false) {
  const pad = ' '.repeat(itemIndent);
  const out = [`${pad}- name: ${s.name} for the lab machine runner`];
  if (onlyWindows) out.push(`${pad}  if: runner.os == 'Windows'`);
  out.push(`${pad}  uses: ${s.action}@${s.version}`, `${pad}  with:`);
  for (const [k, v] of Object.entries(s.with)) out.push(`${pad}    ${k}: ${v}`);
  return out;
}

function manualTriggerLines(lines, onBlock) {
  // Keep workflow_dispatch inputs the original already declares; otherwise a bare workflow_dispatch.
  const [s, e] = onBlock;
  const kids = children(lines, s, e).items;
  const wd = kids.find((k) => k.key === 'workflow_dispatch');
  if (wd) return ['on:', ...lines.slice(wd.line, wd.end).map((l) => '  ' + l.slice(indentOf(lines[wd.line])))];
  return ['on:', '  workflow_dispatch:'];
}

// For runs-on: ${{ matrix.<key> }}: finds strategy.matrix.<key> as a flow or block list and returns
// the edits that turn each Windows image into the lab machine runner's label list.
function matrixEdits(lines, body, key, labels) {
  const strat = body.items.find((k) => k.key === 'strategy');
  if (!strat) return null;
  const mat = children(lines, strat.line, strat.end).items.find((k) => k.key === 'matrix');
  if (!mat) return null;
  const entry = children(lines, mat.line, mat.end).items.find((k) => k.key === key);
  if (!entry) return null;
  const flow = `[${labels.join(', ')}]`;
  const isWin = (v) => /^windows-[\w.]+$/i.test(unquote(v));
  const inline = stripComment(entry.rest).trim();
  if (inline.startsWith('[')) {
    const vals = inline.replace(/^\[|\]$/g, '').split(',').map((v) => v.trim()).filter(Boolean);
    if (!vals.some(isWin)) return null;
    const pad = lines[entry.line].slice(0, indentOf(lines[entry.line]));
    return { count: vals.filter(isWin).length, edits: [{ start: entry.line, end: entry.line + 1, lines: [`${pad}${entry.key}: [${vals.map((v) => (isWin(v) ? flow : v)).join(', ')}]`] }] };
  }
  if (inline) return null;
  const edits = [];
  for (let i = entry.line + 1; i < entry.end; i++) {
    const m = /^(\s*-\s+)(.*?)(\s+#.*)?$/.exec(lines[i]);
    if (m && isWin(m[2])) edits.push({ start: i, end: i + 1, lines: [`${m[1]}${flow}`] });
  }
  return edits.length ? { count: edits.length, edits } : null;
}

/**
 * Converts one workflow's text. Returns { changed, text, jobs, guest, notes }.
 * options.labels: extra runner labels; options.triggers: 'manual' (default) or 'keep';
 * options.source: the original file's path, named in the copy's header.
 */
export function convertWorkflow(text, options = {}) {
  const triggers = options.triggers ?? 'manual';
  const labels = [...new Set([...BASE_LABELS, ...(options.labels ?? [])].map((l) => String(l).trim()).filter(Boolean))];
  if (labels.some((l) => !/^[A-Za-z0-9_.-]+$/.test(l))) throw new Error('A runner label may only use letters, digits, dot, dash and underscore.');
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  let lines = text.replace(/\r\n/g, '\n').replace(/\n$/, '').split('\n');
  const notes = [];

  const onBlock = topBlock(lines, /^(['"]?)(on|true)\1\s*:/);
  const onText = onBlock ? lines.slice(...onBlock).join('\n') : '';
  if (onBlock && /workflow_call/.test(onText) && !/\b(push|pull_request|workflow_dispatch|schedule|release)\b/.test(onText)) {
    return { changed: false, text, jobs: [], guestIds: [], guest: [], notes: ['It is a reusable workflow (workflow_call only); convert the workflows that call it instead.'] };
  }
  const jobsBlock = topBlock(lines, /^jobs\s*:/);
  if (!jobsBlock) return { changed: false, text, jobs: [], guestIds: [], guest: [], notes: ['It has no jobs.'] };

  const defBlock = topBlock(lines, /^defaults\s*:/);
  const defaultsText = defBlock ? lines.slice(...defBlock).join('\n') : '';
  const jobList = children(lines, ...jobsBlock).items;
  const report = []; const guestAll = new Set(); const edits = [];
  for (const job of jobList) {
    const body = children(lines, job.line, job.end);
    const ro = body.items.find((k) => k.key === 'runs-on');
    if (!ro) { report.push({ job: job.key, converted: false, reason: 'it calls a reusable workflow or has no runs-on' }); continue; }
    const value = readRunsOn(lines, ro);
    const cls = classify(value);
    let matrix = null;
    if (cls.os === 'expression') {
      const mk = /^\$\{\{\s*matrix\.([\w-]+)\s*\}\}$/.exec(value.values.join('').trim());
      if (mk) matrix = matrixEdits(lines, body, mk[1], labels);
    }
    if (cls.os !== 'windows' && !matrix) { report.push({ job: job.key, converted: false, from: value.values.join(', '), reason: cls.os === 'expression' ? 'it picks its runner from an expression with no Windows image in a simple matrix list, so it is left for you to review' : cls.reason }); continue; }
    const { add, guest } = jobSetup(lines, job, { defaultsText });
    guest.forEach((g) => guestAll.add(g));
    const pad = ' '.repeat(body.indent);
    if (matrix) edits.push(...matrix.edits);
    else edits.push({ start: ro.line, end: ro.end, lines: [`${pad}runs-on: [${labels.join(', ')}]`] });
    const steps = body.items.find((k) => k.key === 'steps');
    if (add.length && steps) {
      const first = lines.slice(steps.line + 1, steps.end).find((l) => /^\s*-\s/.test(l));
      const itemIndent = first ? indentOf(first) : body.indent + 2;
      edits.push({ start: steps.line + 1, end: steps.line + 1, lines: add.flatMap((s) => setupStepLines(s, itemIndent, Boolean(matrix))) });
    }
    report.push({ job: job.key, converted: true, from: value.values.join(', '), to: matrix ? `${labels.join(', ')} for ${matrix.count} Windows matrix entr${matrix.count === 1 ? 'y' : 'ies'}` : labels.join(', '), setup: add.map((s) => s.action), guest: guest.map((g) => GUEST_TOOLS[g]), guestIds: guest });
  }
  if (!report.some((r) => r.converted)) return { changed: false, text, jobs: report, guestIds: [], guest: [], notes: ['No Windows job to move to a lab machine runner.'] };

  if (triggers === 'manual') {
    if (onBlock) edits.push({ start: onBlock[0], end: onBlock[1], lines: manualTriggerLines(lines, onBlock) });
    else notes.push('It had no on: block; one was not added.');
  }
  const nameIdx = lines.findIndex((l) => indentOf(l) === 0 && /^name\s*:/.test(l));
  if (nameIdx >= 0) {
    const v = unquote(stripComment(lines[nameIdx].replace(/^name\s*:/, '')));
    edits.push({ start: nameIdx, end: nameIdx + 1, lines: [`name: ${JSON.stringify(v + ' (lab machine runner)')}`] });
  }
  edits.sort((a, b) => b.start - a.start || b.end - a.end);
  for (const e of edits) lines.splice(e.start, e.end - e.start, ...e.lines);
  if (nameIdx < 0) lines.unshift(`name: ${JSON.stringify((options.workflowName ?? 'Workflow') + ' (lab machine runner)')}`);
  const header = [
    `# Copy of ${options.source ?? 'a workflow'} made by Material VM Labs for a lab machine runner.`,
    '# Edit the original, then run "mvl runner convert" again to refresh this copy.',
    triggers === 'manual' ? '# It runs only when started by hand (Actions tab, or "mvl runner convert --run").' : '# It keeps the original triggers, so it runs beside the original.'
  ];
  return { changed: true, text: [...header, ...lines].join(eol) + eol, jobs: report, guest: [...guestAll].map((g) => GUEST_TOOLS[g]), guestIds: [...guestAll], notes };
}

export function copyPathFor(file) {
  return file.replace(/\.ya?ml$/i, '') + COPY_SUFFIX;
}
