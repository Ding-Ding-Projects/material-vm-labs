'use strict';

const fs = require('node:fs/promises');
const path = require('node:path');
const { validateArea } = require('./minecraft-core');

// Read only the location table of one Anvil region at a time.
async function verifyChunkLocations(world, area) {
  const error = validateArea(area);
  if (error) throw new Error(error);
  const endX = area.cx + area.w;
  const endZ = area.cz + area.d;
  let chunks = 0;
  for (let rz = Math.floor(area.cz / 32); rz <= Math.floor((endZ - 1) / 32); rz++) {
    for (let rx = Math.floor(area.cx / 32); rx <= Math.floor((endX - 1) / 32); rx++) {
      const file = await fs.open(path.join(world, 'region', `r.${rx}.${rz}.mca`), 'r');
      try {
        const header = Buffer.alloc(4096);
        const { bytesRead } = await file.read(header, 0, header.length, 0);
        const { size } = await file.stat();
        if (bytesRead !== 4096 || size < 8192) throw new Error('Incomplete region header.');
        for (let z = Math.max(area.cz, rz * 32); z < Math.min(endZ, (rz + 1) * 32); z++) {
          for (let x = Math.max(area.cx, rx * 32); x < Math.min(endX, (rx + 1) * 32); x++) {
            const index = 4 * ((x - rx * 32) + 32 * (z - rz * 32));
            const offset = header.readUIntBE(index, 3);
            const sectors = header[index + 3];
            if (offset < 2 || !sectors || (offset + sectors) * 4096 > size) {
              throw new Error(`Chunk ${x}, ${z} has no complete allocated region extent. Increase the wait per batch and retry.`);
            }
            chunks++;
          }
        }
      } finally {
        await file.close();
      }
    }
  }
  return chunks;
}

module.exports = { verifyChunkLocations };
