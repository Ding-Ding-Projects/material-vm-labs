# Playfulness level and dialog emoji

Two sliders, one for English and one for Cantonese, from 1 (fully serious) to 5 (most playful), plus a switch that adds one decorative emoji to dialogs.

Status: **In progress**. Built in the three desktop apps and on the documentation site (Tools page).

## What it does

The level changes the voice of a message, never its facts. Level 1 shows the plain text exactly.
Higher levels add a short lead-in, and level 5 also a short tail, chosen the same way every time
for the same message. Toasts, empty states and spoken narration use it. The emoji is decorative and
hidden from screen readers, so accessible names keep only the facts. Both levels start at 5 and each
can be reset on its own.

## Where it is

The **Funny level** section of the manager's Settings, and of the settings dialog in the documentation reader and build companion.

## What is not done

- On the documentation site the sliders and the emoji switch are on the Tools page (Playfulness and emoji) and are kept in that browser. Site pages are mostly fixed documentation text, so the level shows in the site's messages, tool texts and dim sum card rather than in articles.
- Only messages that go through the shared toast, empty-state and narrator helpers are styled.
- School mode removes these controls while it is on.

## How it was checked

Source reading of `companion/renderer/shared/funny.js`. No packaged run.

## Suggested articles

- [English, Cantonese and bilingual modes](language-modes.md)
- [Spoken narration](spoken-narration.md)
- [All features and their status](README.md)
