# School mode

One shared switch that keeps every desktop app in plain English and takes the playful extras out until it is turned off again with a local PIN or password.

Status: **In progress**. Built in the three desktop apps and on the documentation site (Tools page).

## What it does

While School mode is on, Cantonese, bilingual mode, playfulness levels, the personal vocabulary and
every dim sum feature behave as not installed: their controls are removed from the page, not just
hidden. The on/off state, the name you give the mode and a PBKDF2 hash of the one unlock PIN or
password are kept in one record shared by the three apps. It is a comfort setting, not a security
boundary, and the control says so.

## Where it is

**Tools → School mode** in each desktop app, the command palette, and the manager's Settings.

## What is not done

- Passkey unlock is not available: the apps load from local files, which have no WebAuthn relying
  party to register a passkey with. The control says so and offers PIN or password.
- On the documentation site School mode is on the Tools page and applies to that browser only: the site cannot reach the record the apps share, and says so. While it is on, the header language buttons and the Language and Vocabulary settings are taken out. To reset a forgotten PIN there, clear the site's data in the browser.

## How it was checked

Source reading of `companion/renderer/shared/tools/personal-school.js`. `tests/data-locations.test.mjs`
checks that a new workspace reads the shared School mode state. No packaged run.

## Suggested articles

- [English, Cantonese and bilingual modes](language-modes.md)
- [Dim sum surprise](dim-sum-surprise.md)
- [All features and their status](README.md)
