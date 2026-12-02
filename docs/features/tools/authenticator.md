# Enroll an authenticator entry

Open the authenticator tool. Test enrollment with a disposable account, and review the displayed account name before saving.

## Try it

Use the QR or manual enrollment path the issuer supplies. Compare a generated code with that issuer's test screen while the device clock is correct.

## Limits and verification

The enrollment value can generate future codes. Never include it in screenshots or tickets. Keep the issuer's recovery codes in a separate protected location.

- [Implementation](https://github.com/Ding-Ding-Projects/material-vm-labs/blob/main/companion/renderer/shared/tools/safety-tools-auth.js)
- [Focused check or fixture](https://github.com/Ding-Ding-Projects/material-vm-labs/blob/main/tests/authenticator-enrollment.test.mjs)

## Related articles

- [Work with files and local services](README.md)
- [Review and run a local extension](extensions.md)
