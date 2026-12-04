# Context menus with shortcuts

Right-click, the Menu key, Shift+F10 or a long press opens a menu for the element under it, and every item shows its keyboard shortcut.

Status: **In progress**. Built in the three desktop apps; not on the documentation site.

## What it does

The menu offers what the element itself does (open or activate it), copying a selection, a field's
value or a block's text, clearing an editable field, finding the element in the command palette,
opening notifications and opening Settings, plus items the app registers for matching elements (for
example **Lock this element** and, in the manager, **Open in VS Code** on receipt cards). Password and
file fields are never copied.

## What is not done

- The documentation site has no custom context menu.
- Whether every listed shortcut also works without the menu has not been checked on every surface.
- Not checked in a packaged build.

## How it was checked

Source reading of `companion/renderer/shared/contextmenu.js`. No packaged run.

## Suggested articles

- [Element locks, unlock ladder and support tickets](element-locks.md)
- [Open in your editor](external-editor.md)
- [All features and their status](README.md)
