# Full colour picker

A continuous colour picker and translator that also sets the app accent colour.

Status: **In progress**. Built in the three desktop apps and on the documentation site (Tools page).

## What it does

A saturation and brightness field, hue and opacity sliders, and free entry in any notation. It
translates between named colours, HEX, HEX8, RGB, HSL, HSV, HWB, CIELAB, LCH, OKLab, OKLCH and CMYK,
names the active space and the display gamut, warns before clipping while keeping your input, and
shows contrast. Where the platform has an EyeDropper it offers one. Saved colours export and import
as a file. An animated rainbow is one of the choices; it settles on one hue when motion is reduced.
The chosen accent overrides the primary colour of the app.

## Where it is

**Tools → Colour picker** in each desktop app, and the manager's Settings.

## What is not done

- The fixed seed-colour swatches of the appearance settings still exist beside it.
- On the documentation site the picker is on the Tools page; a chosen accent also becomes the site's glass accent on every page of that browser. The per-element Appearance editor is there too, from any element's context menu.
- Not checked in a packaged build.

## How it was checked

Source reading of `companion/renderer/shared/tools/personal-color.js` and the colour tests in
`tests/personal.test.mjs`. No packaged run.

## Suggested articles

- [Logo choice](logo-choice.md)
- [All features and their status](README.md)
