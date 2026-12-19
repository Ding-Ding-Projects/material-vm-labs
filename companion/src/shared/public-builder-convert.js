'use strict';
// Public builder converter (feature public-builder). Turns a private repository's GitHub Actions
// workflows into two sets of files:
//   - source side, committed to the private repository: .builder/run.cjs plus one composite action per
//     job (.builder/jN/action.yml and .builder/jN/steps.json). Every run body, job env value and
//     expression stays here.
//   - builder side, committed to a new public repository: neutral .github/workflows/build-N.yml and a
//     plain README. They check the private repository out with two secrets, run the composite action,
//     and send the build output and the logs back to a hidden draft release of the private repository.
// Pure: takes workflow text, returns file contents. No network, no file system except reading the
// runtime that goes into .builder/run.cjs.
const fs = require('fs');
const path = require('path');
const YAML = require('yaml');

const RUNTIME = path.join(__dirname, 'public-builder-runtime.cjs');

// ---------------------------------------------------------------- expression rewriting
const EXPR = /\$\{\{([\s\S]*?)\}\}/g;

class Context {
  constructor() {
    this.warnings = [];
    this.secrets = new Set();
  }
  warn(where, text) {
    const line = `${where}: ${text}`;
    if (!this.warnings.includes(line)) this.warnings.push(line);
  }
}

// Rewrites one expression body for use inside a composite action, where secrets, matrix and needs do not exist
// and github.* describes the builder, not the source.
function rewriteExpr(body, job, ctx, where) {
  let s = body;
  s = s.replace(/\bsecrets\.GITHUB_TOKEN\b/g, 'env.EPB_SRC_TOKEN');
  s = s.replace(/\bgithub\.token\b/g, 'env.EPB_SRC_TOKEN');
  s = s.replace(/\bsecrets\.([A-Za-z_][A-Za-z0-9_]*)\b/g, (_, n) => {
    ctx.secrets.add(n);
    job.secrets.add(n);
    return `env.EPB_S_${n}`;
  });
  s = s.replace(/\bmatrix\.([A-Za-z_][A-Za-z0-9_-]*)\b/g, (_, n) => {
    job.matrix.add(n);
    return `env.EPB_M_${n.replace(/-/g, '_')}`;
  });
  s = s.replace(/\bstrategy\.job-index\b/g, 'env.EPB_LEG');
  s = s.replace(/\bgithub\.repository_owner\b/g, 'env.EPB_SRC_OWNER');
  s = s.replace(/\bgithub\.repository\b/g, 'env.EPB_SRC_REPO');
  s = s.replace(/\bgithub\.sha\b/g, 'env.EPB_SRC_SHA');
  s = s.replace(/\bgithub\.ref_name\b/g, 'env.EPB_SRC_REF_NAME');
  s = s.replace(/\bgithub\.ref\b/g, 'env.EPB_SRC_REF');
  s = s.replace(/\bneeds\.([A-Za-z_][A-Za-z0-9_-]*)\.(result|outputs\.[A-Za-z0-9_-]+)/g, (m, n, what) => {
    if (!job.keptNeeds.has(n)) return what === 'result' ? "'skipped'" : "''";
    if (what === 'result') {
      job.needsResults.add(n);
      return `env.EPB_NEEDS_${n.replace(/-/g, '_')}_RESULT`;
    }
    ctx.warn(where, `job outputs of ${n} are not carried over; treated as empty`);
    return "''";
  });
  if (/\bgithub\.run_(id|number|attempt)\b/.test(s)) {
    ctx.warn(where, 'uses the run id or number; it now describes the builder run, not a source run');
  }
  if (/\bneeds\./.test(s)) ctx.warn(where, 'still refers to needs; check it by hand');
  return s;
}

function rewriteString(value, job, ctx, where) {
  if (typeof value !== 'string') return value;
  return value.replace(EXPR, (_, body) => `\${{ ${rewriteExpr(body.trim(), job, ctx, where)} }}`);
}

function rewriteDeep(value, job, ctx, where) {
  if (typeof value === 'string') return rewriteString(value, job, ctx, where);
  if (Array.isArray(value)) return value.map((v) => rewriteDeep(v, job, ctx, where));
  if (value && typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) out[k] = rewriteDeep(v, job, ctx, where);
    return out;
  }
  return value;
}

function rewriteIf(value, job, ctx, where) {
  if (value === undefined || value === null) return undefined;
  const s = String(value);
  if (s.includes('${{')) return rewriteString(s, job, ctx, where);
  return rewriteExpr(s, job, ctx, where);
}

// Moves every ${{ }} out of a body into numbered environment values. run.cjs puts the values back at run time,
// exactly where they were, the way the runner itself substitutes them.
function hoist(text, counter, env, job, ctx, where) {
  return String(text).replace(EXPR, (_, body) => {
    const n = ++counter.n;
    env[`EPB_E${n}`] = `\${{ ${rewriteExpr(body.trim(), job, ctx, where)} }}`;
    return `@@EPB_E${n}@@`;
  });
}

// ---------------------------------------------------------------- job conversion
const PAGES = /^actions\/(configure-pages|upload-pages-artifact|deploy-pages)@/i;

function skipReason(job) {
  if (job.uses) return 'calls a reusable workflow';
  const runsOn = job['runs-on'];
  if (runsOn && typeof runsOn === 'object' && !Array.isArray(runsOn)) return 'runs on a runner group';
  if (Array.isArray(runsOn) ? runsOn.includes('self-hosted') : runsOn === 'self-hosted') return 'runs on a self-hosted runner';
  if (job.environment) return 'deploys to an environment';
  if (!Array.isArray(job.steps)) return 'has no steps';
  if (job.steps.some((s) => typeof s.uses === 'string' && /^actions\/deploy-pages@/i.test(s.uses))) return 'deploys GitHub Pages';
  return null;
}

function convertJob(wf, wfName, jobId, raw, key, keptIds, ctx) {
  const where = `${wfName} job ${jobId}`;
  const job = {
    key,
    secrets: new Set(),
    matrix: new Set(),
    needsResults: new Set(),
    keptNeeds: new Set([].concat(raw.needs || []).filter((n) => keptIds.has(n))),
    checkout: {},
  };
  const defaults = { ...(wf.defaults?.run || {}), ...(raw.defaults?.run || {}) };
  const counter = { n: 0 };
  const loaderEnv = {};
  const jobEnv = {};
  for (const [k, v] of Object.entries({ ...(wf.env || {}), ...(raw.env || {}) })) {
    jobEnv[k] = hoist(v === null || v === undefined ? '' : String(v), counter, loaderEnv, job, ctx, `${where} env`);
  }

  const steps = {};
  const composite = [];
  if (Object.keys(jobEnv).length) {
    composite.push({
      name: 'Load the job environment',
      shell: 'bash',
      env: loaderEnv,
      run: 'node "$GITHUB_ACTION_PATH/../run.cjs" env "$GITHUB_ACTION_PATH"',
    });
  }

  let n = 0;
  for (const s of raw.steps) {
    n++;
    const sw = `${where} step ${n}`;
    const base = {};
    if (s.id) base.id = s.id;
    if (s.if !== undefined) base.if = rewriteIf(s.if, job, ctx, sw);
    if (s['continue-on-error'] !== undefined) base['continue-on-error'] = rewriteDeep(s['continue-on-error'], job, ctx, sw);

    if (typeof s.uses === 'string') {
      const uses = s.uses.trim();
      if (/^actions\/checkout@/i.test(uses) && !(s.with && s.with.repository)) {
        for (const k of ['fetch-depth', 'submodules', 'lfs', 'persist-credentials', 'fetch-tags', 'filter', 'sparse-checkout', 'clean']) {
          if (s.with && s.with[k] !== undefined) job.checkout[k] = rewriteDeep(s.with[k], job, ctx, sw);
        }
        continue;
      }
      if (/^actions\/upload-artifact@/i.test(uses)) {
        const key2 = `s${n}`;
        steps[key2] = { kind: 'collect' };
        composite.push({
          ...base,
          name: `Step ${n}`,
          shell: 'bash',
          env: {
            EPB_ARTIFACT_NAME: rewriteString(String(s.with?.name ?? 'output'), job, ctx, sw),
            EPB_ARTIFACT_PATHS: rewriteString(String(s.with?.path ?? ''), job, ctx, sw),
            EPB_ARTIFACT_IF_NONE: String(s.with?.['if-no-files-found'] ?? 'warn'),
          },
          run: `node "$GITHUB_ACTION_PATH/../run.cjs" collect "$GITHUB_ACTION_PATH" ${key2}`,
        });
        continue;
      }
      if (PAGES.test(uses)) {
        ctx.warn(sw, 'GitHub Pages step dropped; a public builder must not publish the source site');
        continue;
      }
      if (/^actions\/download-artifact@/i.test(uses)) {
        ctx.warn(sw, 'download-artifact dropped; jobs cannot pass files through the public builder');
        continue;
      }
      if (s['timeout-minutes'] !== undefined) ctx.warn(sw, 'timeout-minutes is not supported inside a composite action; dropped');
      const step = { ...base, name: `Step ${n}`, uses };
      if (s.with) step.with = rewriteDeep(s.with, job, ctx, sw);
      if (s.env) step.env = rewriteDeep(s.env, job, ctx, sw);
      composite.push(step);
      continue;
    }

    if (typeof s.run === 'string') {
      const key2 = `s${n}`;
      const env = {};
      if (s.env) {
        for (const [k, v] of Object.entries(s.env)) env[k] = rewriteString(v === null ? '' : String(v), job, ctx, sw);
      }
      const body = hoist(s.run, counter, env, job, ctx, sw);
      steps[key2] = {
        kind: 'run',
        shell: s.shell || defaults.shell || 'default',
        body,
      };
      if (s['timeout-minutes'] !== undefined) {
        const t = Number(s['timeout-minutes']);
        if (Number.isFinite(t)) steps[key2].timeoutMinutes = t;
        else ctx.warn(sw, 'timeout-minutes is an expression; dropped');
      }
      const step = {
        ...base,
        name: `Step ${n}`,
        shell: 'bash',
        run: `node "$GITHUB_ACTION_PATH/../run.cjs" run "$GITHUB_ACTION_PATH" ${key2}`,
      };
      const wd = s['working-directory'] ?? defaults['working-directory'];
      if (wd !== undefined) step['working-directory'] = rewriteString(String(wd), job, ctx, sw);
      if (Object.keys(env).length) step.env = env;
      composite.push(step);
      continue;
    }
    ctx.warn(sw, 'step has neither run nor uses; dropped');
  }

  const inputs = {};
  const dispatch = wf.on && typeof wf.on === 'object' ? wf.on.workflow_dispatch?.inputs || {} : {};
  for (const name of Object.keys(dispatch)) inputs[name] = { description: `Value for ${name}`, required: false };

  const action = {
    name: `Builder job ${key}`,
    description: 'Converted job. Generated by public-builder-convert; edit the source workflow and convert again.',
    ...(Object.keys(inputs).length ? { inputs } : {}),
    runs: { using: 'composite', steps: composite },
  };
  return { job, action, stepsJson: { job: key, env: jobEnv, steps } };
}

// ---------------------------------------------------------------- public workflow
function publicWorkflow(wf, wfIndex, converted, opts) {
  const dispatch = wf.on && typeof wf.on === 'object' ? wf.on.workflow_dispatch?.inputs || {} : {};
  const inputs = {
    ref: { description: 'Source branch, tag or commit to build', type: 'string', required: false, default: opts.ref },
  };
  for (const [name, def] of Object.entries(dispatch)) {
    if (name === 'ref') continue;
    const input = { description: `Value for ${name}`, required: Boolean(def?.required) };
    if (def?.type) input.type = def.type;
    if (def?.default !== undefined) input.default = def.default;
    if (def?.type === 'choice' && Array.isArray(def.options)) input.options = def.options;
    inputs[name] = input;
  }

  const jobs = {};
  for (const c of converted) {
    const { job, raw } = c;
    const env = {
      EPB_SRC_REPO: '${{ secrets.PRIVATE_REPO }}',
      EPB_SRC_TOKEN: '${{ secrets.PRIVATE_REPO_TOKEN }}',
      EPB_KEEP: String(opts.keep),
      EPB_LEG: '${{ strategy.job-index }}',
    };
    for (const m of job.matrix) env[`EPB_M_${m.replace(/-/g, '_')}`] = `\${{ matrix.${m} }}`;
    for (const s of job.secrets) env[`EPB_S_${s}`] = `\${{ secrets.${s} }}`;
    for (const n of job.needsResults) env[`EPB_NEEDS_${n.replace(/-/g, '_')}_RESULT`] = `\${{ needs.${c.idMap.get(n)}.result }}`;

    const checkoutWith = {
      repository: '${{ secrets.PRIVATE_REPO }}',
      token: '${{ secrets.PRIVATE_REPO_TOKEN }}',
      ref: '${{ inputs.ref }}',
      ...job.checkout,
    };

    const withInputs = {};
    for (const name of Object.keys(dispatch)) withInputs[name] = `\${{ inputs.${name} }}`;
    const buildStep = { name: 'Build', id: 'build', uses: `./.builder/${job.key}` };
    if (Object.keys(withInputs).length) buildStep.with = withInputs;

    const j = {
      name: `Build ${job.key}`,
      if: `github.repository == '${opts.builderRepo}'`,
      'runs-on': raw['runs-on'],
    };
    const needs = [].concat(raw.needs || []).filter((x) => c.idMap.has(x)).map((x) => c.idMap.get(x));
    if (needs.length) j.needs = needs;
    if (raw['timeout-minutes'] !== undefined) j['timeout-minutes'] = raw['timeout-minutes'];
    if (raw.strategy) j.strategy = raw.strategy;
    if (raw['continue-on-error'] !== undefined) j['continue-on-error'] = raw['continue-on-error'];
    if (raw.container) j.container = raw.container;
    if (raw.services) j.services = raw.services;
    j.permissions = { contents: 'read' };
    j.env = env;
    j.steps = [
      {
        name: 'Check the secrets',
        shell: 'bash',
        run: [
          'set -euo pipefail',
          '[ -n "$EPB_SRC_TOKEN" ] || { echo "Secret PRIVATE_REPO_TOKEN is not set."; exit 1; }',
          '[[ "$EPB_SRC_REPO" =~ ^[A-Za-z0-9-]+/[A-Za-z0-9._-]+$ ]] || { echo "Secret PRIVATE_REPO must be owner/name."; exit 1; }',
          'echo "::add-mask::${EPB_SRC_REPO#*/}"',
          'echo "EPB_SRC_OWNER=${EPB_SRC_REPO%%/*}" >> "$GITHUB_ENV"',
          'echo "EPB_LOGS=$RUNNER_TEMP/epb-logs" >> "$GITHUB_ENV"',
          'echo "EPB_OUT=$RUNNER_TEMP/epb-out" >> "$GITHUB_ENV"',
          'mkdir -p "$RUNNER_TEMP/epb-logs" "$RUNNER_TEMP/epb-out"',
        ].join('\n'),
      },
      { name: 'Check out the source', uses: 'actions/checkout@v4', with: checkoutWith },
      {
        name: 'Pin the source',
        shell: 'bash',
        env: { EPB_INPUT_REF: '${{ inputs.ref }}' },
        run: [
          'set -euo pipefail',
          'echo "EPB_SRC_SHA=$(git rev-parse HEAD)" >> "$GITHUB_ENV"',
          'ref="$EPB_INPUT_REF"',
          'if git show-ref --verify --quiet "refs/remotes/origin/$ref"; then echo "EPB_SRC_REF=refs/heads/$ref" >> "$GITHUB_ENV"; else echo "EPB_SRC_REF=$ref" >> "$GITHUB_ENV"; fi',
          'echo "EPB_SRC_REF_NAME=$ref" >> "$GITHUB_ENV"',
          '[ -f .builder/run.cjs ] || { echo "The source has no converted builder files on this ref."; exit 1; }',
        ].join('\n'),
      },
      buildStep,
      {
        name: 'Send the output and logs back to the source',
        if: 'always()',
        shell: 'bash',
        env: { EPB_JOB_STATUS: '${{ steps.build.outcome }}' },
        run: [
          'if [ -f .builder/run.cjs ]; then node .builder/run.cjs deliver ' + job.key + '; else echo "Nothing to send back."; fi',
          'rm -rf "$RUNNER_TEMP/epb-logs" "$RUNNER_TEMP/epb-out" "$RUNNER_TEMP/epb-scripts"',
        ].join('\n'),
      },
    ];
    jobs[job.key] = j;
  }

  return {
    name: `Build ${wfIndex}`,
    on: { workflow_dispatch: { inputs } },
    permissions: { contents: 'read' },
    concurrency: { group: `build-${wfIndex}-\${{ inputs.ref }}`, 'cancel-in-progress': false },
    jobs,
  };
}

function readme(workflows, secrets, opts) {
  const extra = [...secrets].sort();
  return `# Builder

This repository runs builds for another repository on GitHub-hosted runners. It holds no source code.

## How it works

1. A run is started by hand (Actions tab, Run workflow) or with \`gh workflow run\`.
2. The workflow checks out the source repository named by the \`PRIVATE_REPO\` secret, using the
   \`PRIVATE_REPO_TOKEN\` secret.
3. The build steps come from the source repository itself (\`.builder/\`), and each one writes its output to
   a file on the runner. The public log shows only step results.
4. Built files and the logs go back to the source repository as a hidden draft release. Nothing is
   uploaded to this repository, and the newest ${opts.keep} drafts are kept.

## Secrets

| Secret | Value |
| --- | --- |
| \`PRIVATE_REPO\` | The source repository as \`owner/name\`. |
| \`PRIVATE_REPO_TOKEN\` | A fine-grained token for that repository: Contents read and write, Metadata read. |
${extra.map((s) => `| \`${s}\` | Passed to the build steps that use it. |`).join('\n')}

## Workflows

${workflows.map((w) => `- \`${w.file}\`: ${w.jobs} job${w.jobs === 1 ? '' : 's'}`).join('\n')}

Run one:

\`\`\`sh
gh workflow run build-1.yml -R ${opts.builderRepo} -f ref=${opts.ref}
\`\`\`

## What anyone can see here

Run times, runner types, step names, the names and versions of setup actions, and whether each step passed.
Command lines, command output, step summaries, file names and built files are not shown.

This repository is generated. Do not edit the workflows by hand; regenerate them from the source.
`;
}


function convert({ workflows, builderRepo, ref = 'main', keep = 10, sourceName = '' }) {
  if (!/^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/.test(String(builderRepo || ''))) throw new Error('The builder repository must be owner/name.');
  const opts = { builderRepo, ref, keep };
  const ctx = new Context();
  const sourceFiles = new Map();
  const builderFiles = new Map();
  const summary = [];
  const skipped = [];
  let jobCounter = 0;
  let wfIndex = 0;

  for (const { name: file, text } of workflows) {
    let wf;
    try { wf = YAML.parse(text, { merge: true, maxAliasCount: -1 }); } catch (e) { ctx.warn(file, `could not be read: ${e.message.split('\n')[0]}`); skipped.push(file); continue; }
    if (!wf || typeof wf !== 'object' || !wf.jobs) { ctx.warn(file, 'has no jobs; skipped'); skipped.push(file); continue; }
    const on = wf.on;
    const triggers = typeof on === 'string' ? [on] : Array.isArray(on) ? on : Object.keys(on || {});
    if (triggers.length === 1 && triggers[0] === 'workflow_call') { ctx.warn(file, 'is only a reusable workflow; skipped'); skipped.push(file); continue; }
    const kept = [];
    for (const [jobId, raw] of Object.entries(wf.jobs || {})) {
      const reason = skipReason(raw || {});
      if (reason) ctx.warn(`${file} job ${jobId}`, `skipped because it ${reason}`);
      else kept.push(jobId);
    }
    if (!kept.length) { ctx.warn(file, 'has no job the builder can run; skipped'); skipped.push(file); continue; }
    wfIndex++;
    const keptIds = new Set(kept);
    const idMap = new Map();
    for (const id of kept) idMap.set(id, `j${++jobCounter}`);
    const converted = [];
    for (const id of kept) {
      const raw = wf.jobs[id];
      if (raw.if !== undefined) ctx.warn(`${file} job ${id}`, `job condition dropped: ${String(raw.if).trim()}`);
      const key = idMap.get(id);
      const c = convertJob(wf, file, id, raw, key, keptIds, ctx);
      converted.push({ ...c, raw, idMap });
      sourceFiles.set(`.builder/${key}/action.yml`, YAML.stringify(c.action, { lineWidth: 0 }));
      sourceFiles.set(`.builder/${key}/steps.json`, `${JSON.stringify(c.stepsJson, null, 2)}\n`);
    }
    const out = publicWorkflow(wf, wfIndex, converted, opts);
    const name = `build-${wfIndex}.yml`;
    builderFiles.set(`.github/workflows/${name}`, `# Generated. Regenerate from the source instead of editing.\n${YAML.stringify(out, { lineWidth: 0 })}`);
    summary.push({ source: file, file: name, jobs: kept.length, map: [...idMap].map(([a, b]) => `${a} -> ${b}`) });
  }

  sourceFiles.set('.builder/run.cjs', fs.readFileSync(RUNTIME, 'utf8'));
  sourceFiles.set('.builder/README.md', `# Public builder files\n\nGenerated from \`.github/workflows\` by the Material VM Labs public builder. The public builder\nrepository checks this repository out and runs these composite actions, so they must stay in sync with the\nworkflows: convert again after changing a workflow.\n\n${summary.map((s) => `- \`${s.source}\` -> builder \`${s.file}\` (${s.map.join(', ')})`).join('\n')}\n`);
  sourceFiles.set('.builder/.gitattributes', '* text eol=lf\n');
  builderFiles.set('README.md', readme(summary, ctx.secrets, opts));

  // The builder must never name the source repository.
  const leaks = [];
  const needle = String(sourceName || '').split('/').pop().toLowerCase();
  for (const [f, text] of builderFiles) if (needle.length > 2 && text.toLowerCase().includes(needle)) leaks.push(f);

  return {
    workflows: summary, skipped, warnings: ctx.warnings, leaks,
    secrets: ['PRIVATE_REPO', 'PRIVATE_REPO_TOKEN', ...[...ctx.secrets].sort()],
    sourceFiles: Object.fromEntries(sourceFiles), builderFiles: Object.fromEntries(builderFiles),
  };
}

module.exports = { convert, rewriteExpr, RUNTIME };
