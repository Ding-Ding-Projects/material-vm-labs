// Everything remote Quick pack asks of GitHub, through the bundled `gh` tool (no shell). Output is parsed here and never
// passed on: tokens and tool output stay inside this module. The password reaches GitHub only on standard input to
// `gh secret set`, never as an argument.
import { randomBytes } from 'node:crypto';

const NAME = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/;
const REPO = /^[A-Za-z0-9-]{1,39}\/[a-z0-9-]{1,100}$/;
const ADJECTIVES = ['amber', 'brisk', 'calm', 'deft', 'eager', 'fleet', 'gentle', 'hardy', 'keen', 'lucid', 'mellow', 'nimble', 'quiet', 'rapid', 'steady', 'tidy'];
const NOUNS = ['anchor', 'beacon', 'cedar', 'delta', 'ember', 'falcon', 'grove', 'harbor', 'island', 'juniper', 'kestrel', 'lagoon', 'meadow', 'orbit', 'pebble', 'quartz'];

/** A random, neutral repository name: no file, folder, PC or person in it. */
export function neutralRepositoryName(bytes = randomBytes(6)) {
  return `pack-${ADJECTIVES[bytes[0] % 16]}-${NOUNS[bytes[1] % 16]}-${bytes.subarray(2, 6).toString('hex')}`;
}
export const NEUTRAL_DESCRIPTION = 'Temporary build workspace. Deleted automatically when the job finishes.';

export function createGithubClient({ run }) {
  // run(args, {input, timeoutMs}) -> {code, stdout, stderr}
  const gh = async (args, options = {}) => {
    const result = await run(args, options);
    if (result.code !== 0) { const error = new Error(`GitHub refused: gh ${args[0]} ${args[1] ?? ''}`.trim()); error.exitCode = result.code; error.notFound = /HTTP 404|Not Found|could not resolve/i.test(result.stderr || ''); throw error; }
    return result.stdout.trim();
  };
  const json = async (args, options) => JSON.parse(await gh(args, options) || 'null');
  return {
    async account() { const login = await gh(['api', 'user', '--jq', '.login']); if (!NAME.test(login)) throw new Error('GitHub did not name the signed-in account.'); return login; },
    async createRepository(owner, name) {
      const repo = `${owner}/${name}`;
      if (!REPO.test(repo)) throw new Error('Invalid repository name.');
      await gh(['repo', 'create', repo, '--public', '--description', NEUTRAL_DESCRIPTION, '--disable-wiki', '--disable-issues']);
      return repo;
    },
    async putFile(repo, filePath, content, message) {
      await gh(['api', '--method', 'PUT', `repos/${repo}/contents/${filePath}`, '-f', `message=${message}`, '-f', `content=${Buffer.from(content, 'utf8').toString('base64')}`]);
    },
    async setSecret(repo, name, value) {
      if (!/^[A-Z_]{1,64}$/.test(name)) throw new Error('Invalid secret name.');
      await gh(['secret', 'set', name, '--repo', repo], { input: value });
    },
    async createRelease(repo, tag, title, files) {
      await gh(['release', 'create', tag, '--repo', repo, '--title', title, '--notes', 'Encrypted parts.', ...files], { timeoutMs: 6 * 60 * 60 * 1000 });
    },
    async releaseAssets(repo, tag) { return (await json(['release', 'view', tag, '--repo', repo, '--json', 'assets'])).assets.map(asset => ({ name: asset.name, size: asset.size })); },
    async releaseExists(repo, tag) { try { await gh(['release', 'view', tag, '--repo', repo, '--json', 'tagName']); return true; } catch (error) { if (error.exitCode) return false; throw error; } },
    async download(repo, tag, directory) { await gh(['release', 'download', tag, '--repo', repo, '--dir', directory], { timeoutMs: 6 * 60 * 60 * 1000 }); },
    async dispatch(repo, inputs) {
      const args = ['workflow', 'run', 'pack.yml', '--repo', repo];
      for (const [key, value] of Object.entries(inputs)) args.push('-f', `${key}=${value}`);
      await gh(args);
    },
    async runs(repo) { return json(['run', 'list', '--repo', repo, '--workflow', 'pack.yml', '--json', 'databaseId,status,conclusion,createdAt,url', '--limit', '5']); },
    async run(repo, id) { return json(['run', 'view', String(id), '--repo', repo, '--json', 'status,conclusion,jobs,url']); },
    async cancelRun(repo, id) { await gh(['run', 'cancel', String(id), '--repo', repo]).catch(() => {}); },
    async deleteRepository(repo) { await gh(['repo', 'delete', repo, '--yes']); },
    async repositoryExists(repo) { try { await gh(['api', `repos/${repo}`, '--jq', '.full_name']); return true; } catch (error) { if (error.notFound) return false; throw error; } }
  };
}

/** Steps of the live run, as shown in the app: names and states only (step names come from the fixed workflow). */
export function runSteps(view) {
  const job = view?.jobs?.[0];
  return (job?.steps ?? []).map(step => ({ name: String(step.name).slice(0, 60), status: step.status, conclusion: step.conclusion ?? null }));
}
