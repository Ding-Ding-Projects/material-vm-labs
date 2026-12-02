import test from 'node:test';
import assert from 'node:assert/strict';
import core from '../companion/renderer/shared/tools/data-tools-core.js';

function wave(channels, samples) {
  const b = Buffer.alloc(44 + samples.length * 2);
  b.write('RIFF'); b.writeUInt32LE(b.length - 8, 4); b.write('WAVEfmt ', 8);
  b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(channels, 22);
  b.writeUInt32LE(48000, 24); b.writeUInt32LE(96000 * channels, 28);
  b.writeUInt16LE(2 * channels, 32); b.writeUInt16LE(16, 34);
  b.write('data', 36); b.writeUInt32LE(samples.length * 2, 40);
  samples.forEach((value, i) => b.writeInt16LE(value, 44 + i * 2));
  return b;
}
test('mono PCM duplicates channels exactly and round trips to identical bytes', () => {
  const mono = wave(1, [-32768, 0, 32767]);
  const stereo = core.convertWaveChannels(mono, 2);
  assert.deepEqual(Buffer.from(stereo), wave(2, [-32768, -32768, 0, 0, 32767, 32767]));
  assert.equal(core.detectType(stereo, 'wrong.csv').id, 'wav');
  assert.deepEqual(Buffer.from(core.convertWaveChannels(stereo, 1)), mono);
  assert.deepEqual(Buffer.from(core.convertWaveChannels(wave(2, [-9, 3, 6, 8]), 1)), wave(1, [-3, 7]));
});
test('rejects invalid, unsupported, truncated and oversized audio', () => {
  for (const offset of [0, 4, 8, 12, 16, 20, 22, 24, 28, 32, 34, 36, 40]) {
    const b = wave(1, [1]); b[offset] ^= 0xff;
    assert.throws(() => core.convertWaveChannels(b, 2));
  }
  assert.throws(() => core.convertWaveChannels(wave(1, [5]).subarray(0, 45), 2));
  assert.throws(() => core.convertWaveChannels(wave(2, [1, 1]), 2));
  assert.throws(() => core.convertWaveChannels(new Uint8Array(core.WAV_LIMIT + 1), 2));
});
