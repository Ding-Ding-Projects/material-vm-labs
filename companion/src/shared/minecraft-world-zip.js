'use strict';

const fs = require('node:fs/promises');
const { createReadStream } = require('node:fs');
const { crc32 } = require('node:zlib');
const { createHash } = require('node:crypto');
const path = require('node:path');

// Stored ZIP members stream directly from disk. Region records already contain compressed chunks.
async function writeVerifiedZip(temp, root, worldName, files) {
  if (files.size >= 65535) throw new Error('The file count requires ZIP64. Choose Folder output.');
  const archive = await fs.open(temp, 'wx+');
  const directory = [];
  let offset = 0;
  async function write(buffer) {
    if (offset + buffer.length >= 0xffffffff) throw new Error('The world requires ZIP64. Choose Folder output.');
    for (let done = 0; done < buffer.length;) {
      const {bytesWritten} = await archive.write(buffer, done, buffer.length - done, offset);
      if (!bytesWritten) throw new Error('Incomplete ZIP write.');
      offset += bytesWritten;
      done += bytesWritten;
    }
  }
  try {
    for (const [name, info] of files) {
      const filename = Buffer.from(worldName + '/' + name);
      if (filename.length > 65535 || info.size >= 0xffffffff) throw new Error('This world requires ZIP64. Choose Folder output.');
      const start = offset;
      const local = Buffer.alloc(30);
      local.writeUInt32LE(0x04034b50);
      local.writeUInt16LE(20, 4);
      local.writeUInt16LE(0x808, 6);
      local.writeUInt16LE(33, 12);
      local.writeUInt16LE(filename.length, 26);
      await write(local);
      await write(filename);
      const dataStart = offset;
      let crc = 0;
      for await (const chunk of createReadStream(path.join(root, name))) {
        crc = crc32(chunk, crc);
        await write(chunk);
      }
      if (offset - dataStart !== info.size) throw new Error('A staged file changed during export.');
      const descriptor = Buffer.alloc(16);
      descriptor.writeUInt32LE(0x08074b50);
      descriptor.writeUInt32LE(crc, 4);
      descriptor.writeUInt32LE(info.size, 8);
      descriptor.writeUInt32LE(info.size, 12);
      await write(descriptor);
      const central = Buffer.alloc(46);
      central.writeUInt32LE(0x02014b50);
      central.writeUInt16LE(20, 4);
      central.writeUInt16LE(20, 6);
      central.writeUInt16LE(0x808, 8);
      central.writeUInt16LE(33, 14);
      descriptor.copy(central, 16, 4);
      central.writeUInt16LE(filename.length, 28);
      central.writeUInt32LE(start, 42);
      directory.push({central,filename,dataStart,info});
    }
    const directoryStart = offset;
    for (const {central,filename} of directory) {
      await write(central);
      await write(filename);
    }
    const end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50);
    end.writeUInt16LE(files.size, 8);
    end.writeUInt16LE(files.size, 10);
    end.writeUInt32LE(offset - directoryStart, 12);
    end.writeUInt32LE(directoryStart, 16);
    await write(end);
    await archive.sync();
    for (const {dataStart,info} of directory) {
      const hash = createHash('sha256');
      if (info.size) {
        for await (const chunk of createReadStream(temp, {start:dataStart,end:dataStart + info.size - 1})) hash.update(chunk);
      }
      if (hash.digest('hex') !== info.hash) throw new Error('Export verification failed.');
    }
  } finally { await archive.close(); }
}

module.exports = { writeVerifiedZip };
