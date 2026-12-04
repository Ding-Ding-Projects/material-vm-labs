# Full colour picker

One shared, continuous colour picker and translator for every colour choice in the three apps and
the documentation site: the seed colour of the whole app, drawing pens, scheduled seed rules, the
app accent, per-element backgrounds and the logo background.

Status: **In progress**. Built in the three desktop apps and on the documentation site.

## What it does

- **Any colour.** A saturation and brightness field and a hue rail (plus an opacity rail where a
  colour can be see-through), all by pointer or keyboard: arrow keys move one step, Shift moves ten,
  Home and End go to the ends, and each value is announced.
- **Any notation.** Type or paste HEX, HEX8, RGB, HSL, HSV, HWB, CIELAB, LCH, OKLab, OKLCH, CMYK or a
  CSS colour name. HEX, RGB and HSL are one tap away; the translator shows every notation with a
  copy button. The picker names the active space and the display gamut, and warns before a colour
  outside sRGB is clipped, keeping what you typed until you choose.
- **Shortcuts.** Presets, the last 8 colours, and saved favourites with names, as many as you like
  (each can be used or deleted). **Surprise me** picks a random colour; **Reset** goes back to the
  default.
- **Paste and pick from the screen.** Paste reads the clipboard and the eyedropper uses the
  system's EyeDropper. Where either is not available the button is not shown and the picker says why.
- **The animated rainbow** is one of the choices in every picker. It turns through the hue wheel at
  one shared speed (level 1 slowest to 5 fastest, set in the picker), and rests on one violet hue
  with motion off, reduced motion or Low stimulation. It is never saved into recent colours,
  favourites or the saved palette.
- **Contrast.** The picker shows contrast against white, black and the current surface.
- **Cancel** (or Escape) restores the previous colour; **Use this colour** (or Enter) keeps it.
- On a phone-width window it opens as a bottom sheet; it works in light and dark, and with motion
  off.

## Any seed colour

**Settings → Appearance** has the seven preset seeds, then **Animated rainbow** and **Custom colour**.
Custom colour opens the picker and the whole app follows live while you drag; Cancel puts the
previous seed back. The command palette has **Seed colour: Any colour** and **Seed colour: Animated
rainbow** beside the presets.

The full Material 3 light and dark scheme is made on the device from the chosen colour with
Google's Material colour engine (`@material/material-color-utilities` 0.3.0, vendored with its
digest; see `companion/renderer/vendor/material-color-utilities/provenance.json`). The seven presets
are made the same way, and the generated roles for their seeds match `schemes.js` exactly. Every
text colour keeps at least 4.5:1 contrast with the surfaces it is drawn on; if a colour would fall
short, its tone is adjusted (never its hue) and the picker says so. A custom seed is stored on the
device as its hex value (`mvl-seed`).

The **animated rainbow seed** turns the whole scheme with the same global hue as every other
rainbow: full schemes made every 10 degrees of hue are animated by the stylesheet with the one
rainbow duration, so no code repaints anything. With motion off or reduced it rests on the scheme of
the one settled violet hue.

## Drawing pens

The pen colour bar keeps its quick swatches and adds a rainbow ink. **Any** opens the shared picker
instead of the system colour dialog. A rainbow stroke walks the hue wheel along the stroke (from its
first point to its farthest point); it does not animate, so it looks the same with motion off and in
an exported PNG or SVG.

## Where it is

Settings → Appearance (seed), the command palette, **Tools → Colour picker** (accent, translator
and saved colours that export and import as a file), the drawing tool, scheduled settings rules for
the seed (**Pick any colour**), the per-element Appearance editor, the logo background, and on the
documentation site the Tools page, the Appearance editor and the seed preview on the home page.

## What is not done

- Not checked in a packaged build.
- The Colour picker tool's saved palette (exported and imported as a file) and the picker's named
  favourites are two separate lists.

## How it was checked

`tests/colour-picker.test.mjs`: the vendored engine against its pin; the seven presets regenerate
`schemes.js` exactly; 127 seeds give every role and keep text at 4.5:1 in light and dark; tone-only
adjustment; the rainbow seed keeps 4.5:1 at every stop and between stops, with one global duration;
parsing; slider keys; the rainbow sentinel never stored; persistence; Cantonese; and a browser run of
the manager (live preview, Escape restores, keyboard, Enter, a restart keeps the seed, the rainbow
turns and settles under reduced motion). Screenshots: `design/canvases/10-soft-glass/frames/colour-*.png`.
No packaged run.

## Suggested articles

- [The soft glass look](soft-glass-look.md)
- [Logo choice](logo-choice.md)
- [All features and their status](README.md)
