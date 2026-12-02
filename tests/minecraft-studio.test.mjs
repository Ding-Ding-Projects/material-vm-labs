import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import core from '../companion/src/shared/minecraft-core.js';
import plugins from '../companion/src/shared/minecraft-plugins.js';

test('studio appliance requests accept only owned server IDs and supported image architectures', () => {
  for (const action of ['applianceHost', 'applianceExport']) {
    for (const arch of ['amd64', 'arm64']) core.validateRequest(action, { id: 'demo', arch });
    for (const request of [{ id: '../demo', arch: 'amd64' }, { id: 'demo', arch: 'x86' }, { id: 'demo', arch: 'amd64', outputPath: 'elsewhere' }]) {
      assert.throws(() => core.validateRequest(action, request));
    }
  }
  core.validateRequest('applianceInspect', { id: 'demo' });
  for (const arch of ['amd64', 'arm64']) core.validateRequest('applianceInspect', { id: 'demo', arch });
  assert.throws(() => core.validateRequest('applianceInspect', { id: 'demo', arch: 'x86' }));
  assert.throws(() => core.validateRequest('applianceInspect', { id: 'demo', bindAddress: '127.0.0.1' }));
});

test('Paper plugin installation publishes complete JARs and preserves existing files', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'mvl-plugin-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const server = path.join(root, 'server');
  await fs.mkdir(server);
  const source = path.join(root, 'example.jar');
  const bytes = core.createZip([{ name: 'plugin.yml', data: Buffer.from('name: Example') }]);
  await fs.writeFile(source, bytes);
  const result = await plugins.installPlugin(server, source);
  assert.equal(result.bytes, bytes.length);
  assert.match(result.sha256, /^[a-f0-9]{64}$/);
  assert.deepEqual(await plugins.listPlugins(server), ['example.jar']);
  await assert.rejects(plugins.installPlugin(server, source), /already uses/);
  await fs.writeFile(source, core.createZip([{ name: 'other.txt', data: Buffer.from('no descriptor') }]));
  await assert.rejects(plugins.installPlugin(server, source), /no Paper or Bukkit/);
  assert.deepEqual(await fs.readFile(path.join(server, 'plugins', 'example.jar')), bytes);
});

test('local container launch uses an immutable image, attached console and loopback-only port', async t => {
  const { containerLaunch } = await import('../companion/src/shared/minecraft-container.js');
  const directory = await fs.realpath(await fs.mkdtemp(path.join(os.tmpdir(), 'mvl-container-')));
  t.after(() => fs.rm(directory, { recursive: true, force: true }));
  const image = 'sha256:' + 'a'.repeat(64);
  const run = async (_cmd, args) => ({ code: 0, out: args.includes('context') ? 'unix:///var/run/docker.sock' : image });
  const server = { id: 'example', javaMajor: 21, memMb: 1024 };
  const launch = await containerLaunch({ server, directory, port: 25565, run });
  assert.equal(launch.executable, 'docker');
  assert.ok(launch.args.includes('127.0.0.1:25565:25565/tcp'));
  assert.ok(launch.args.includes(image));
  assert.ok(launch.args.includes('--cap-drop=ALL'));
  await assert.rejects(containerLaunch({ server, directory, port: 0, run }), /port/);
});

test('player editor keeps unknown fields and rejects stale revisions', async t => {
  const players = await import('../companion/src/shared/minecraft-players.js');
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'mvl-player-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const uuid = '00000000-0000-4000-8000-000000000001';
  await fs.writeFile(path.join(root, 'ops.json'), JSON.stringify([{ uuid, name: 'Example', level: 2, extra: 'preserved' }]));
  const { revision } = await players.read(root, 'operators');
  const request = { group: 'operators', operation: 'save', uuid, name: 'Example', level: 3, revision };
  const saved = await players.change(root, request);
  assert.equal(saved.rows[0].extra, 'preserved');
  assert.equal(saved.rows[0].level, 3);
  await assert.rejects(players.change(root, request), /changed/);
  await assert.rejects(players.change(root, { ...request, level: 5 }), /level/);
  const removed = await players.change(root, { ...request, operation: 'remove', revision: saved.revision });
  assert.deepEqual(removed.rows, []);
});

test('only hosting accepts loopback or an explicit private IPv4 selection', () => {
  for (const bindAddress of ['127.0.0.1','10.0.0.1','172.31.255.254','192.168.1.2']) {
    core.validateRequest('applianceHost', { id: 'demo', arch: 'amd64', bindAddress });
    assert.throws(() => core.validateRequest('applianceExport', { id: 'demo', arch: 'amd64', bindAddress }));
  }
  for (const bindAddress of ['0.0.0.0','::','localhost','127.0.0.2','8.8.8.8','172.32.0.1','192.168.0.256','192.168.01.2']) {
    assert.throws(() => core.validateRequest('applianceHost', { id: 'demo', arch: 'amd64', bindAddress }));
  }
});

test('Bedrock catalogue binds versions to official platform and channel paths', async () => {
  const bedrock = await import('../companion/src/shared/minecraft-bedrock.js');
  const source = 'https://www.minecraft.net/bedrockdedicatedserver/bin-win/bedrock-server-1.26.66.1.zip';
  const raw = JSON.stringify({ result: { links: [
    { downloadType: 'serverBedrockWindows', downloadUrl: source },
    { downloadType: 'serverBedrockWindows', downloadUrl: source.replace('www.minecraft.net', 'example.test') },
    { downloadType: 'serverBedrockPreviewWindows', downloadUrl: source }
  ] } });
  assert.deepEqual(bedrock.parseCatalogue(raw,'win32','x64'), [{ channel:'stable',version:'1.26.66.1',platform:'win32',source }]);
  assert.deepEqual(bedrock.parseCatalogue(raw,'win32','arm64'), []);
  assert.throws(() => core.validateRequest('bedrockCreate', { name:'Example',version:'1.26.66.1',channel:'stable',personAccepted:false }));
});

test('Bedrock extraction requires a platform executable, verifies entries and confines paths', async t => {
  const bedrock = await import('../companion/src/shared/minecraft-bedrock.js');
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'mvl-bedrock-'));
  t.after(() => fs.rm(root, { recursive:true, force:true }));
  const contents = [{name:'bedrock_server.exe',data:Buffer.from('inert fixture, never launched')},{name:'server.properties',data:Buffer.from('server-port=19132')}];
  const result = await bedrock.unpack(core.createZip(contents),root,'win32');
  assert.equal(result.binary,'bedrock_server.exe');
  assert.match(result.sha256,/^[a-f0-9]{64}$/);
  assert.equal(await fs.readFile(path.join(root,'server.properties'),'utf8'),'server-port=19132');
  for (const name of ['../outside','folder/con.txt','mvl-server.json','server.properties','unsafe:ads']) {
    await assert.rejects(bedrock.unpack(core.createZip([...contents,{name,data:Buffer.alloc(1)}]),root,'win32'),/unsupported path/);
  }
  await assert.rejects(bedrock.unpack(core.createZip(contents.slice(1)),root,'win32'),/missing/);
});

test('live operator actions produce edition-specific literal player commands', async () => {
  const players = await import('../companion/src/shared/minecraft-players.js');
  assert.equal(players.operatorCommand('bedrock','allow','Example Player'), 'allowlist add "Example Player"');
  assert.equal(players.operatorCommand('paper','grantOperator','Player_1'),'op Player_1');
  assert.equal(players.operatorCommand('vanilla','disallow','Player_1'),'whitelist remove Player_1');
  for (const player of ['@a','Player\nstop','"Other"']) assert.throws(() => players.operatorCommand('bedrock','grantOperator',player));
  assert.throws(() => players.operatorCommand('vanilla','removeOperator','Name with space'));
  assert.throws(() => players.operatorCommand('bedrock','unknown','Example'));
});
