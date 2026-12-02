import assert from 'node:assert/strict';
import { test } from 'node:test';
import { verifyVendoredFonts } from '../scripts/vendor-fonts.mjs';

test('vendored font binaries, licenses and stylesheets match the full pinned inventory', () => {
  const { files, sources } = verifyVendoredFonts();
  assert.equal(sources, 3);
  // The provider can reuse a WOFF2 binary across weights and the two design requests.
  // The verifier independently checks the complete face counts before deduplication.
  assert.ok(files >= 127 && files <= 157);
});
