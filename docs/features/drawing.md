# Drawing and annotation

Draw on a blank board or on an image you open, with seven pens, an eraser, undo and redo, and SVG or PNG export.

Status: **Shipped** in the three desktop apps. Not on the documentation site. Not checked in a packaged build.

## What it does

Seven pens with their own width behaviour: Pencil, Pen and Brush thin as the stroke speeds up;
Fineliner and Highlighter keep one width; Fountain Pen varies with direction. The area eraser removes
only the part of a stroke it touches. Hold Shift to lock a stroke to the nearest of eight directions.
Colours, sizes, undo and redo that survive a restart, a guarded clear and up to ten saved versions.
Exports are SVG and PNG at 1x to 3x, drawn by the same code as the screen. The toolbar switches
between pens, palette, sliders and a minimised disc. Strokes stay on this device. The tool follows the
Drawesome toolset but is built in this repository.

## Where it is

**Tools → Drawing and annotation** in each desktop app. Open a PNG, JPEG or WebP image to draw on it.

## What is not done

There is no screen capture: take a screenshot with your system tools first, then open it.

## How it was checked

Source reading of `companion/renderer/shared/tools/guidance-draw.js`. There is no automated test for
this tool and no packaged run yet.

## Suggested articles

- [All features and their status](README.md)
