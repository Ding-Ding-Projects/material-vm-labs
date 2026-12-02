import test from 'node:test';
import assert from 'node:assert/strict';
import mc from '../companion/src/shared/minecraft-core.js';

test('catalogue rejects ambiguous versions and mismatched metadata', () => {
  const v = { id: '1.20', url: mc.MANIFEST_URL, sha1: 'a'.repeat(40) };
  assert.throws(() => mc.parseVersionManifest({ versions: [v, v] }), /Duplicate version/);
  assert.throws(() => mc.parseVersionMeta({ id: '1.19' }, v.id), /selected version/);
  const server = { url: 'https://piston-data.mojang.com/server.jar', sha1: v.sha1, size: 5.5 };
  assert.equal(mc.parseVersionMeta({ id: v.id, downloads: { server } }, v.id).server, null);
});

test('an edit updates the effective last occurrence of a repeated property', () => {
  const doc = mc.parseProperties('motd=first\n# retained\nmotd=second\n');
  mc.setProperty(doc, 'motd', 'third');
  const saved = mc.serializeProperties(doc);
  assert.equal(saved, 'motd=first\n# retained\nmotd=third\n');
  assert.equal(mc.propsToObject(mc.parseProperties(saved)).motd, 'third');
});
