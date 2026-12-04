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

Only text that is in the phrase table (`companion/renderer/shared/i18n-zh-hk.js`, plus the
`companion/renderer/shared/tools/*-zh-hk.js` tables for the tools) is translated; any other text
stays in English. On 2026-12-03 a source scan of `companion/renderer` found 4,172 distinct visible
strings (text, `aria-label`, `title` and `placeholder`); 2,415 had no Cantonese. 2,257 phrases
and 41 rules for sentences with names or counts were added, leaving 176: product names, key names,
sample values and sentence fragments joined at run time, many of which the new rules cover once
the full sentence is shown. There is still no automatic check that every visible string has a phrase; the scan was a
one-off script, not a test. School mode turns Cantonese and bilingual off while it is on.

Every documentation article now has a Cantonese twin (`<name>.yue.md`), and
`tests/docs-cantonese-twins.test.mjs` fails when an article is added without one.

## How it was checked

Source reading of `companion/renderer/shared/i18n.js` and the site settings page, and the added
translations were looked up through the real `i18n.js` lookup in a script. No packaged run, and the
translations were not reviewed on screen in each window.

## Suggested articles

- [Playfulness level and dialog emoji](playfulness-and-emoji.md)
- [School mode](school-mode.md)
- [All features and their status](README.md)
