# Built-in authenticator and QR pairing

A local two-factor code generator (TOTP and HOTP) and a pairing tool that makes a secret and a scannable QR code.

Status: **In progress**. Built in the three desktop apps and on the documentation site (Tools page).

## What it does

- **Authenticator**: TOTP and HOTP entries over HMAC-SHA-1, SHA-256 and SHA-512, sealed with AES-GCM
  under a key derived from your passphrase (PBKDF2-SHA-256, 600,000 iterations). The sealed vault is
  kept in the operating-system credential store (Electron `safeStorage`) when the main process
  reports it usable. Secrets stay in memory only while unlocked, and the vault locks when idle.
  Entries can be added from an `otpauth://` link, and from a QR image where the platform offers a
  barcode detector.
- **QR pairing**: makes a local secret, draws the QR code of its `otpauth://` link in the app (the
  QR encoder is built in, no network), shows the secret only after an explicit reveal, and asks you to
  type back a code before anything is saved.

## Where it is

**Tools → Authenticator** and **Tools → QR pairing** in each desktop app.

## What is not done

- Reading a QR image depends on the platform's barcode detector; without one, use the link or type the secret.
- On the documentation site the authenticator keeps its sealed entries in the browser's local storage, because there is no operating-system credential store to reach, and says so.
- Not checked in a packaged build.

## How it was checked

Source reading of `companion/renderer/shared/tools/safety-tools-auth.js` and
`safety-tools-core.js`, and the RFC test vectors and QR tests in `tests/safety-tools.test.mjs`. No packaged run.

## Suggested articles

- [Element locks, unlock ladder and support tickets](element-locks.md)
- [Security model](../reference/security.md)
- [All features and their status](README.md)
