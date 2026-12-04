# Bulk actions

Select many items with click, Shift and the keyboard, review exactly what will happen, then act on them one at a time with a result for each.

Status: **In progress**. Machines and receipts in the manager; notifications and tabs in all three desktop apps; not on the documentation site.

## What it does

- Selection supports click, Shift-click ranges, select shown, select every item, invert and clear.
- A floating toolbar offers the actions. Before running, a review lists every affected item;
  destructive actions use the two-key confirmation.
- Items run one at a time and you can stop after the current one. The results list every item,
  skipped ones with their reason, and a summary notification.
- Manager machine cards: Start, Stop, Reset, Destroy and export of the selection. Receipts: copy run
  ids, fresh build and export.
- Notification centre (all three apps): search with the regex builder, multi-select, export and removal.
- **Close tabs in bulk** closes the tabs that match a search in one step.

## What is not done

- Media, runners and other lists have no bulk selection yet.
- The documentation site has no bulk actions.
- Not checked in a packaged build.

## How it was checked

Source reading of `companion/renderer/shared/tools/manager-p1-bulk.js` and `manager-p1-manager.js`,
and the focused tests in `tests/manager-p1.test.mjs`. No packaged run.

## Suggested articles

- [Settings history with undo](settings-history.md)
- [All features and their status](README.md)
