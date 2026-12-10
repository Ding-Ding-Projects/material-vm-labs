# Accessibility tools

A ♿ button on every screen of the three desktop apps and every page of the documentation site opens
the accessibility tools. It is also inside open dialogs, and `Alt+Shift+A` opens the tools from the
keyboard.

Status: **In progress**. Not yet checked in a packaged build or at every display scale.

## What is in it

- **Text size** from 90% to 200%.
- **Contrast**: normal or high.
- **Motion**: as the system, or reduced (animations and transitions stop).
- **Stronger focus ring**: a thick, high-contrast outline on the focused control.
- **Larger targets**: buttons, links and fields at least 48 pixels.
- **Read aloud**: reads the selected text, or the open dialog or main area, with pause, resume and
  stop, a choice of the voices the system provides, and speed. Password boxes, secret-marked values,
  form fields and hidden content are never read. Where the system has no speech synthesis, the
  tools say so.
- **Keyboard** help listing the shortcuts that work everywhere.
- **Reset all**.

Every change applies at once and is kept in this app's or this browser's storage.

## Hiding the button

**Hide accessibility button…** at the bottom of the tools asks first, with **Cancel** focused, and
says where to bring the button back. Closing the tools or clicking outside never hides it. Hiding
keeps every setting. **Settings → Accessibility → Show accessibility button** brings it back at once
(on the site, on the Settings page), and **Reset accessibility settings** shows it again too.

## How it was checked

`tests/accessibility-tools.test.mjs` runs the tools in the manager page in a browser: every control,
read-aloud with a password box, a secret-marked value and hidden text present (none are read), the
hide confirmation with Cancel focused, hiding, preferences kept, the Settings switch bringing the
button back, the entry inside a modal dialog and Reset; a second test checks the settings and the
hidden state after a reload. Not checked in a packaged build or with a real screen reader.
