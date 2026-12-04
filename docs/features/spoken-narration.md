# Spoken narration

An optional narrator that reads app messages aloud, with a voice picker per language, rate and pitch.

Status: **In progress**. Built in the three desktop apps and on the documentation site (Tools page).

## What it does

The narrator is off by default. When it is on, messages are read in English, Cantonese or both
(English first, then Cantonese). Lines wait in one queue, a newer line of the same kind replaces an
older waiting one, and errors go first. Each language has a picker that lists the voices this
computer really has and says which voice will speak; the choice is saved by the voice's stable
identity. A voice that needs the network is labelled as such. Without speech synthesis the control
says so and every control is disabled. **Stop reading aloud** is in the command palette.

## Where it is

The **Read messages aloud** section of the manager's Settings, and of the settings dialog in the documentation reader and build companion.

## What is not done

- The narrator does not detect a running screen reader, so it does not go quiet on its own while one
  is in use. Turn it off in Settings when you use a screen reader.
- On the documentation site the narrator uses the browser's Web Speech API, so its voice pickers list the voices that browser and system provide; a browser without speech synthesis gets a disabled control that says why.

## How it was checked

Source reading of `companion/renderer/shared/narrator.js`. No packaged run.

## Suggested articles

- [Playfulness level and dialog emoji](playfulness-and-emoji.md)
- [English, Cantonese and bilingual modes](language-modes.md)
- [All features and their status](README.md)
