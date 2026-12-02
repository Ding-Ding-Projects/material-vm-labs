# Pause access to selected controls

Open the element lock controls and apply a lock to a harmless test element. Check that the intended control shows its locked state.

## Try it

Use the supported unlock flow to restore access. Test with a keyboard and confirm that the target control can be reached again.

## Limits and verification

Element locks are a convenience for the local interface. Use account and operating-system controls for security-sensitive access.

- [Implementation](https://github.com/Ding-Ding-Projects/material-vm-labs/blob/main/companion/renderer/shared/tools/safety-tools-locks.js)
- [Focused check or fixture](https://github.com/Ding-Ding-Projects/material-vm-labs/blob/main/tests/element-lock-accessibility.test.mjs)

## Related articles

- [Navigate and operate the workspace](README.md)
- [Run commands from the keyboard](command-palette.md)
