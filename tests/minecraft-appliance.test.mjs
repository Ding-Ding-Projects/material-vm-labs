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
