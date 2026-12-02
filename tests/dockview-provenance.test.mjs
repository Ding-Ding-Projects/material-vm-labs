import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const vendor = new URL('../companion/renderer/vendor/dockview/', import.meta.url);
const read = name => readFileSync(new URL(name, vendor));
const hashes = {
  'dockview.js': 'e4dcfc3648d2924533ed7ce05e97267954c95811ad0b004876d6bc912a672ac1',
  'dockview.css': 'e041da1b10c80e0ded5b2237b2d39821c904a0251e33ac99c96e00384c3cf0a9',
  'LICENCE.md': '1d56757fdc06c9b33c0f80821efe4f4b11960dd7fb6544232cff61752101f513'
};

test('vendored browser files and the upstream MIT notice match the reviewed public revision', () => {
  const record = JSON.parse(read('provenance.json'));
  assert.equal(record.revision, '020974734536782fcd1b5cf2d4b1d5200360e303');
  assert.equal(record.repository, 'https://github.com/Ding-Ding-Projects/dockview-material');
  assert.equal(record.package, 'packages/dockview-core');
  assert.deepEqual(record.hashes, hashes);
  for (const [name, hash] of Object.entries(hashes)) {
    assert.equal(createHash('sha256').update(read(name)).digest('hex'), hash, name);
  }
  const notice = read('LICENCE.md');
  const object = createHash('sha1').update('blob ' + notice.length + '\0').update(notice).digest('hex');
  assert.equal(object, '7ec9c34314180c0f160839b8fdc80f74d0c2dadd');
  assert.equal(record.licenseBlob, object);
});
