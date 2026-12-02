'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { verifyChunkLocations } = require('./minecraft-chunk-locations');

test('verifies every requested chunk across the zero boundary', async (t) => {
  const world = await fs.mkdtemp(path.join(os.tmpdir(), 'region-index-'));
  t.after(() => fs.rm(world, { recursive: true, force: true }));
  await fs.mkdir(path.join(world, 'region'));
  const area = { cx: -1, cz: 0, w: 2, d: 1 };
  for (const [rx, slot] of [[-1, 31], [0, 0]]) {
    const region = Buffer.alloc(3 * 4096);
    region.writeUInt32BE(513, slot * 4);
    await fs.writeFile(path.join(world, 'region', `r.${rx}.0.mca`), region);
  }
  assert.equal(await verifyChunkLocations(world, area), 2);
  await assert.rejects(verifyChunkLocations(world, { ...area, w: 3 }), /Chunk 1, 0/);
  await fs.truncate(path.join(world, 'region', 'r.-1.0.mca'), 8192);
  await assert.rejects(verifyChunkLocations(world, area), /Chunk -1, 0/);
  await assert.rejects(verifyChunkLocations(world, { ...area, w: 0 }), /Each side/);
});
