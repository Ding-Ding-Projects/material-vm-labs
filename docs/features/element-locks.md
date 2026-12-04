# Element locks, unlock ladder and support tickets

Just-for-fun locks on any element with a PIN, password or authenticator code, a playful unlock ladder and a local support desk. Clearly not a security feature.

Status: **In progress**. Built in the three desktop apps; not on the documentation site.

## What it does

- Lock any element from its context menu (**Lock this element**) or with `Ctrl+Alt+L`. A non-modal
  wizard picks one of six lock policies and makes that lock's own credentials.
- A locked element is marked unavailable to assistive technology, and pointer, touch, keyboard,
  programmatic clicks, typing, paste, drop and drag into it are stopped. Activating it opens its unlock prompt.
- After too many wrong tries the lock waits, and the wait doubles up to a cap. The **unlock ladder**
  (a dim sum quiz, sums and a whack-a-mole round) can clear the wait, at most three times an hour
  across all locks; winning never unlocks anything, you still need the credential. The attempt
  budget, the clock and the grading run in the main process
  (`companion/src/shared/safety-engine.js`), so the page never grades its own answers.
- **Support Tickets** (Tools, or **Help: Support Tickets** in the command palette) is a local help
  desk. Every lock says it is just for fun and names deleting the application-data folder as the reset.

## What is not done

- The documentation site has no element locks.
- Not checked in a packaged build.

## How it was checked

Source reading of `companion/renderer/shared/tools/safety-tools-locks.js` and the engine, and the
focused tests in `tests/safety-tools.test.mjs`. No packaged run.

## Suggested articles

- [Built-in authenticator and QR pairing](authenticator.md)
- [Context menus with shortcuts](context-menus.md)
- [All features and their status](README.md)
