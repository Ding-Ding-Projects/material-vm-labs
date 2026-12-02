# Open a receipt in an external editor

Find the External editor tool, choose the editor, or use the supported receipt context menu. Start with an ordinary local receipt.

## Try it

If the editor is missing or the requested path is invalid, check the selection and try again after correcting it. Verify that the editor opened the intended file.

## Limits and verification

Opening a file leaves it under your editor's control. Avoid editing evidence or opening private receipts in an editor that automatically syncs them.

- [Implementation](https://github.com/Ding-Ding-Projects/material-vm-labs/blob/main/companion/src/shared/editor-ipc.js)
- [Focused check or fixture](https://github.com/Ding-Ding-Projects/material-vm-labs/blob/main/tests/editor-handoff.test.mjs)

## Related articles

- [Inspect and share records](README.md)
- [Read a live activity chart](live-activity.md)
