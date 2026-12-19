# Shine on the important button

The one important button of a view, sheet, wizard step or card carries a shine: a soft glow in the
accent colour breathes around it, and a bright sheen sweeps across it on a slow loop. It tells you
which button moves the task forward without reading every label.

Status: **In progress**. Built in the three desktop apps; not yet checked in a packaged build, and
not yet on the documentation site.

## Which buttons shine

| App | Button |
| --- | --- |
| Manager | **Create machine** on every page, and **Create** at the foot of the Create sheet |
| Build | **Start** in the build panel, and **Start the build** in first-run setup |
| Documentation reader | None: the reader has no main action |

Ordinary, secondary and disabled buttons never shine. Destructive buttons never shine.

## Motion

The shine is its own kind, **Button shine**, in **Settings → Animation and transitions**, with the
same on or off switch and speed as every other kind. It stops when any of these is on:

- reduced motion, from Windows or from the app's own switch;
- the **Low stimulation** focus mode;
- motion turned off in the animation editor, or the Button shine kind switched off.

While it is stopped, the button keeps a still ring in the primary colour, so it still reads as the
main action. In Windows high-contrast mode the sweep is hidden and the button gets a system-coloured
outline.

## How it is built

`companion/renderer/shared/shine.css` draws the glow and the sweep for any button with the
`mvl-shine` class. `motion.js` sets `data-motion-shine` on the page from the Button shine kind.
`tests/button-shine.test.mjs` checks that only the listed buttons carry the class and that every
stop condition turns the animation off.
