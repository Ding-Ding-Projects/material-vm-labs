import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const core = require('../companion/renderer/shared/tools/safety-tools-core.js');

test('enrollment rejects truncated or ambiguous Base32 without echoing the input', () => {
  // RFC 4648 encodes the single byte 0x66 as MY. Grouping and case are accepted.
  assert.deepEqual(core.base32Decode('m-y======'), Uint8Array.of(0x66));
  for (const bad of ['MZ', 'MYA', 'MYAAAA', 'MZXW6YTBQ']) {
    assert.throws(() => core.parseOtpauth('otpauth://totp/Example?secret=' + bad), (error) => {
      assert.match(error.message, /base32/);
      assert.ok(!error.message.includes(bad));
      return true;
    });
  }
});
