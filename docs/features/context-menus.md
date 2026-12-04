# Context menus with shortcuts

Right-click, the Menu key, Shift+F10 or a long press opens a menu for the element under it, and every item shows its keyboard shortcut.

Status: **In progress**. Built in the three desktop apps and on the documentation site, with a filter field and regex builder.

## What it does

The menu offers what the element itself does (open or activate it), copying a selection, a field's
value or a block's text, clearing an editable field, finding the element in the command palette,
opening notifications and opening Settings, plus items the app registers for matching elements (for
example **Lock this element** and, in the manager, **Open in VS Code** on receipt cards). Password and
file fields are never copied.

## Filtering the menu

Every menu starts with a **Filter actions** field. Plain text matches an item's label or its
shortcut, ignoring case. The regex button beside the field opens the same field-local regex builder
as every other search: flags, tokens, an explanation, risk refusal and the regex workbench, matched in
a time-limited worker. An invalid pattern filters nothing and says why. A count says how many actions
are shown, and "No action matches the filter" replaces an empty list.

Keyboard: the first item has focus when the menu opens. Typing a letter while an item has focus moves
it into the filter. Down arrow in the filter moves to the first shown item, and Up arrow on the first
item returns to the filter. Escape clears a filter that has text, and otherwise closes the menu. Tab
inside the filter and its builder moves between their controls; Tab on an item closes the menu, and
focus leaving the menu closes it. The menu stays on screen while the builder changes its height, and
scrolls in a 390 px wide window.

## What is not done

- On the documentation site the same menu opens on every page (right-click, the Menu key, Shift+F10 or a long press), with Settings going to the site's Settings page.
- Whether every listed shortcut also works without the menu has not been checked on every surface.
- Not checked in a packaged build.

## How it was checked

Source reading of `companion/renderer/shared/contextmenu.js`. No packaged run.

## Suggested articles

- [Element locks, unlock ladder and support tickets](element-locks.md)
- [Open in your editor](external-editor.md)
- [All features and their status](README.md)
