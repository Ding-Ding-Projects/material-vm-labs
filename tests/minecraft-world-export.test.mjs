import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import service from '../companion/src/shared/minecraft-world-export.js';
import core from '../companion/src/shared/minecraft-core.js';

test('exports the complete stopped world and checks each selected chunk across negative coordinates', async t => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'mvl-world-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const worldRoot = path.join(dir, 'world');
  const area = {cx: -1, cz: 0, w: 2, d: 1};
  await fs.mkdir(path.join(worldRoot, 'region'), { recursive: true });
  await fs.writeFile(path.join(worldRoot, 'level.dat'), 'test metadata');
  for (const x of [-1, 0]) {
    const data = Buffer.alloc(12288);
    data.writeUInt32BE(513, (x & 31) * 4);
    await fs.writeFile(path.join(worldRoot, 'region', 'r.' + x + '.0.mca'), data);
  }
  for (const format of ['folder', 'zip']) {
    const args = { worldRoot, destination: dir, worldName: 'Example', format, area };
    const receipt = await service.exportWorld(args);
    assert.equal(receipt.storedChunks, 2);
    if (format === 'folder') assert.equal(await fs.readFile(path.join(receipt.path, 'level.dat'), 'utf8'), 'test metadata');
    else {
      const bytes = await fs.readFile(receipt.path);
      const level = core.listZip(bytes).find(entry => entry.name === 'Example/level.dat');
      assert.equal(core.readZipEntry(bytes, level).toString(), 'test metadata');
    }
    await assert.rejects(service.exportWorld(args), {code:'EEXIST'});
  }
  await assert.rejects(service.verifyArea(worldRoot, {...area, w: 3}), /1, 0/);
});
