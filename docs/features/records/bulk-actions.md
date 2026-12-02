# Act on several selected records

Open the bulk controls where available and select the relevant items. Review the selection and the named action before continuing.

## Try it

After running the action, read the outcome for each item. Retry only those that failed after checking its current state.

## Limits and verification

Use a reversible action first. A batch may contain successful and unsuccessful items, so preserve the item-level outcome before retrying.

- [Implementation](https://github.com/Ding-Ding-Projects/material-vm-labs/blob/main/companion/renderer/shared/tools/manager-p1-bulk.js)
- [Focused check or fixture](https://github.com/Ding-Ding-Projects/material-vm-labs/blob/main/tests/bulk-outcomes.test.mjs)

## Related articles

- [Inspect and share records](README.md)
- [Open a receipt in an external editor](external-editor.md)
