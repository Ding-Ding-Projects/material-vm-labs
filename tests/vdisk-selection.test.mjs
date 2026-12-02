import test from 'node:test';
import assert from 'node:assert/strict';
import disk from '../companion/src/shared/vdisk-core.js';

test('file selection requires unambiguous local image paths', () => {
  for (const file of ['C:\\data\\AUX.vhdx', 'D:\\a.\\b.vhd', 'E:\\folder/../image.vhd', 'D:\\a\\.\\data.vhd']) {
    assert.notEqual(disk.validPath(file, disk.ALL_EXT), '');
  }
  assert.equal(disk.validPath('D:\\data\\auxiliary.vhdx', disk.ALL_EXT), '');
});

test('create and pack verify image association and blank disk before initialization', () => {
  const path = 'D:\\new.vhdx';
  const create = { path, type: 'dynamic', sizeBytes: 128 * 1024 ** 2, init: { style: 'GPT', fs: 'NTFS', label: 'New', letter: false } };
  const pack = { path, sources: ['D:\\source.txt'] };
  for (const [op, args] of [['create', create], ['quickpack', pack]]) {
    const script = disk.build(op, args, { hyperv: true }).body;
    const preflight = script.slice(0, script.indexOf('Initialize-Disk'));
    for (const required of ['$img | Get-Disk', '$targets.Count -ne 1', '$disk.Number -ne $img.Number', '$disk.IsBoot', '$disk.IsSystem', '"RAW"', '"File Backed Virtual"']) {
      assert.ok(preflight.includes(required), required);
    }
  }
});
