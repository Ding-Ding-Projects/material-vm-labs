# The soft glass look

The manager, the build app and the documentation app share one look: translucent glass panels
floating over a slowly drifting colour field. This article describes that shared layer and the
settings that change it. The design boards are in `design/canvases/10-soft-glass`.

## What you see

- **Colour field.** Behind every window, five soft colour shapes in the theme's colours drift on
  cycles of 26 to 41 seconds. In light mode the field is pale; in dark mode it is navy-black and the
  shapes glow. The field never takes clicks or keyboard focus.
- **Glass.** The navigation rail, the tab strip and every workspace panel are translucent, with a
  background blur, a one-pixel light inner edge and a soft shadow.
- **Raised glass.** Menus, sheets, dialogs, the command palette, the notification centre, setup
  cards and input fields use a more opaque glass, so text on them keeps a contrast of at least
  4.5:1. Cards inside a panel are raised glass without a second blur, so they stay crisp.
- **Shapes.** Panels have 32 px corners, cards 24 px, fields 16 px, chips 12 px and buttons are
  full pills. A pressed button squares off to 12 px with a spring and springs back.
- **Components.** Two- and three-choice pickers are connected button groups; the chosen one turns
  into a filled pill with a check. Filter chips show a check when selected. Switches carry a check
  on the handle when on. Progress bars for active stages flow through three theme colours.
- **Tabs.** Every tab is open by default. The open tab is a tonal pill with its **Close** button;
  other tabs show **Close** when you point at them or reach them with the keyboard.

## Settings that change it

| Setting | Where | Effect |
| --- | --- | --- |
| Theme | Settings → Appearance, or the command palette | System, Light or Dark. Dark uses the navy-black field. |
| Seed colour | Settings → Appearance, or the command palette (`Seed colour: …`) | Recolours the glass tints, buttons and the colour field. The default is **Lagoon** (`#0B7DA3`). Violet, Blue, Teal, Green, Amber and Rose are still available, and a colour you chose earlier is kept. |
| Reduce motion | Settings → Appearance | Stops the drifting field and the flowing progress. Every still frame still reads. |
| Animation editor | Settings, in the animation editor card | Turning motion off stops the field, the flow and every other animation. |

The system's reduced-motion setting is respected too. With the system's high-contrast (forced
colours) mode on, the colour field and the blur are removed and the system draws the surfaces.

## How it is built

The look lives in `companion/renderer/shared/glass.css`, loaded last in all three apps, on top of
the Material 3 tokens in `m3-tokens.css`. The Lagoon light and dark schemes were generated from the
seed with `@material/material-color-utilities`, the same way as the other presets in `schemes.js`.
Everything is plain CSS: no images, no network and no change to how any control behaves.

## Status

The shared layer (colour field, glass surfaces, shell, menus, palette, notifications and common
components) is built in the source. The individual screen layouts on the boards (machine cards,
detail views, runners, receipts, media, settings pages and the site) are not rebuilt yet. Checks
so far were made in headless Chrome with stubbed app data at 1440 × 1000 and 390 × 844, in light
and dark; the look has not yet been checked in the packaged Windows apps.

Status: **In progress**.
