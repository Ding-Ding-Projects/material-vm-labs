import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { inspectAppliance, exportAppliance, hostAppliance } = require('../companion/src/shared/minecraft-appliance');
const importer = fileURLToPath(new URL('../appliance/import.py', import.meta.url));
const python = process.platform === 'win32' ? 'python' : 'python3';

async function fixture(t, arch = 'amd64') {
  const userData = await fs.mkdtemp(path.join(os.tmpdir(), 'mvl-appliance-'));
  t.after(() => fs.rm(userData, { recursive: true, force: true }));
  const version = '1.21.1';
  const directory = path.join(userData, 'minecraft-appliances', version, arch);
  const disk = Buffer.alloc(8 * 512);
  disk[450] = 0x83;
  disk.writeUInt32LE(1, 454);
  disk.writeUInt32LE(7, 458);
  disk.writeUInt16LE(0xaa55, 510);
  const receipt = { arch, version, format: 'raw', bytes: disk.length, sha256: createHash('sha256').update(disk).digest('hex') };
  await fs.mkdir(directory, { recursive: true });
  await fs.writeFile(path.join(directory, 'server.img'), disk);
  await fs.writeFile(path.join(directory, 'image.json'), JSON.stringify(receipt));
  return { input: { id: 'test', userData, version, arch, outputPath: path.join(userData, 'export.img') }, directory, disk, receipt };
}

for (const arch of ['amd64', 'arm64']) {
  test(arch + ' raw export verifies transferred bytes and preserves an existing output', async t => {
    const { input, disk, receipt } = await fixture(t, arch);
    assert.equal((await inspectAppliance(input)).state, 'image-verified');
    const results = await Promise.all([exportAppliance(input), exportAppliance(input)]);
    assert.equal(results.filter(x => x.ok).length, 1);
    assert.equal(results.find(x => x.ok).outputs[0].sha256, receipt.sha256);
    assert.deepEqual(await fs.readFile(input.outputPath), disk);
    assert.equal((await fs.readdir(input.userData)).filter(x => x.endsWith('.tmp')).length, 0);
  });
}

test('damaged disk refuses export and omits the destination', async t => {
  const { input, directory, disk } = await fixture(t);
  disk[800] = 22;
  await fs.writeFile(path.join(directory, 'server.img'), disk);
  assert.equal((await exportAppliance(input)).ok, false);
  await assert.rejects(fs.stat(input.outputPath), { code: 'ENOENT' });
  disk.writeUInt32LE(123456, 458);
  await fs.writeFile(path.join(directory, 'server.img'), disk);
  assert.match((await inspectAppliance(input)).error, /partition/);
});

test('compressed import validates length and digest before exposing an image', async t => {
  const { input, directory, receipt } = await fixture(t);
  execFileSync(python, ['-c', 'import lzma,pathlib,sys; p=pathlib.Path(sys.argv[1]); (p/"server.img.xz").write_bytes(lzma.compress((p/"server.img").read_bytes()))', directory]);
  const dest = path.join(input.userData, 'import destination');
  execFileSync(python, [importer, directory, dest]);
  assert.equal((await inspectAppliance({ ...input, userData: dest })).ok, true);
  await fs.writeFile(path.join(directory, 'image.json'), JSON.stringify({ ...receipt, sha256: '0'.repeat(64) }));
  const bad = path.join(input.userData, 'bad');
  assert.throws(() => execFileSync(python, [importer, directory, bad], { stdio: 'pipe' }));
  await assert.rejects(fs.stat(path.join(bad, 'minecraft-appliances', input.version, input.arch)), { code: 'ENOENT' });
});

test('hosting requires a managed server and its own explicit EULA decision', async t => {
  const { input } = await fixture(t);
  const serverDirectory = path.join(input.userData, 'minecraft', 'servers', input.id);
  await fs.mkdir(serverDirectory, { recursive: true });
  await fs.writeFile(path.join(serverDirectory, 'mvl-server.json'), JSON.stringify({
    id: input.id, version: input.version, flavour: 'vanilla', javaMajor: 21
  }));
  const result = await hostAppliance({ ...input, serverDirectory });
  assert.equal(result.ok, false);
  assert.match(result.error, /Accept the Minecraft EULA/);
  await assert.rejects(fs.stat(path.join(input.userData, 'minecraft-appliance-instances')), { code: 'ENOENT' });
});

test('ambiguous EULA and unselected host addresses cannot launch', async t => {
  const { input } = await fixture(t);
  const serverDirectory = path.join(input.userData, 'minecraft', 'servers', input.id);
  await fs.mkdir(serverDirectory, { recursive: true });
  await fs.writeFile(path.join(serverDirectory, 'mvl-server.json'), JSON.stringify({
    id: input.id, version: input.version, flavour: 'vanilla', javaMajor: 21
  }));
  await fs.writeFile(path.join(serverDirectory, 'eula.txt'), 'eula=true\neula=false\n');
  assert.match((await hostAppliance({ ...input, serverDirectory })).error, /Accept the Minecraft EULA/);
  await fs.writeFile(path.join(serverDirectory, 'eula.txt'), 'eula=true\n');
  const result = await hostAppliance({ ...input, serverDirectory, bindAddress: '0.0.0.0' });
  assert.equal(result.ok, false);
  assert.match(result.error, /available private IPv4/);
  await assert.rejects(fs.stat(path.join(input.userData, 'minecraft-appliance-instances')), { code: 'ENOENT' });
});

test('a retry verifies the owned VM and reads version-specific Minecraft status over TCP', async t => {
  const { input, directory } = await fixture(t);
  await fs.rm(directory, { recursive: true }); // An already provisioned VM has its own system disk.
  const net = require('node:net');
  const { promisify } = require('node:util');
  const { randomUUID } = require('node:crypto');
  const uuid = randomUUID();
  let reportedVersion = input.version;
  const listener = net.createServer(socket => socket.once('data', request => {
    assert.deepEqual([...request.subarray(-2)], [1, 0]);
    const json = Buffer.from(JSON.stringify({ version: { name: reportedVersion }, players: { max: 20 } }));
    socket.end(Buffer.concat([Buffer.from([json.length + 2, 0, json.length]), json]));
  }));
  await new Promise(resolve => listener.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => listener.close(resolve)));
  const port = listener.address().port;
  const bindAddress = '127.0.0.1';
  const serverDirectory = path.join(input.userData, 'minecraft', 'servers', input.id);
  const instance = path.join(input.userData, 'minecraft-appliance-instances', input.id);
  const name = 'mvl-minecraft-' + uuid;
  const config = path.join(instance, name, name + '.vbox');
  await fs.mkdir(instance, { recursive: true });
  await fs.mkdir(serverDirectory, { recursive: true });
  await fs.writeFile(path.join(instance, 'instance.json'), JSON.stringify({ uuid, id: input.id, version: input.version, port, bindAddress }));
  await fs.writeFile(path.join(serverDirectory, 'mvl-server.json'), JSON.stringify({
    id: input.id, version: input.version, flavour: 'vanilla', javaMajor: 21
  }));
  await fs.writeFile(path.join(serverDirectory, 'eula.txt'), 'eula=true\n');
  const fake = () => { throw Error('unexpected direct executable call'); };
  fake[promisify.custom] = async (_exe, args) => {
    if (args[0] === '--version') return { stdout: 'test' };
    assert.deepEqual(args, ['showvminfo', uuid, '--machinereadable']);
    return { stdout: ['name="' + name + '"', 'UUID="' + uuid + '"', 'CfgFile="' + config + '"',
      'VMState="running"', 'Forwarding(0)="minecraft,tcp,127.0.0.1,' + port + ',,25565"'].join('\n') };
  };
  const child = require('node:child_process');
  const canonical = require.resolve('../companion/src/shared/minecraft-appliance');
  const cached = require.cache[canonical];
  const original = child.execFile;
  child.execFile = fake;
  delete require.cache[canonical];
  let subject;
  try { subject = require(canonical); } finally { require.cache[canonical] = cached; child.execFile = original; }
  const healthy = await subject.hostAppliance({ ...input, serverDirectory, bindAddress });
  assert.equal(healthy.health, 'minecraft-status-verified', healthy.error);
  assert.equal(healthy.address, bindAddress + ':' + port);
  assert.equal(healthy.lanPeerVerified, false);
  reportedVersion = 'wrong';
  const wrong = await subject.hostAppliance({ ...input, serverDirectory, bindAddress });
  assert.equal(wrong.ok, false);
  assert.equal(wrong.health, 'unverified');
});
