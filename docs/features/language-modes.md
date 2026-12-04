# English, Cantonese and bilingual modes

Choose English, Hong Kong Cantonese or a bilingual mode that shows both. The choice is saved on this device.

Status: **Shipped** in the three desktop apps and on the documentation site. Not yet checked in a packaged Windows build.

## What it does

The language switch rewrites visible text, `aria-label`, `title` and `placeholder` attributes from a
phrase table, follows text that appears later, and keeps the English source so English can be
restored exactly. Code, commands and text fields are never translated. In bilingual mode longer
phrases go on their own line so they stay readable in a narrow window. It works together with the
personal vocabulary file.

## Where it is

- Manager: **Settings → Language**.
- Documentation reader and build companion: the settings dialog.
- Documentation site: **Settings → Language** and the command palette (`Ctrl+Shift+F`, type *Language*).

## What is not done

Only text that is in the phrase table (`companion/renderer/shared/i18n-zh-hk.js`) is translated; any
other text stays in English. There is no automatic check that every visible string has a phrase.
School mode turns Cantonese and bilingual off while it is on.

## How it was checked

Source reading of `companion/renderer/shared/i18n.js` and the site settings page. No packaged run.

## Suggested articles

- [Playfulness level and dialog emoji](playfulness-and-emoji.md)
- [School mode](school-mode.md)
- [All features and their status](README.md)
