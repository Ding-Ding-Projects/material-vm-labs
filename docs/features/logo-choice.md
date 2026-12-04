# Logo choice

Pick one of five built-in logos or use your own image, checked and converted on this device.

Status: **In progress**. Built in the three desktop apps; not on the documentation site.

## What it does

A custom image is checked by its real bytes (signature, declared size, animation and bounds) before
it is decoded, decoding stops after 5 seconds, and every display size from 16 to 256 pixels is made
as PNG with your fit, zoom, focal point and background. Each output is checked again before the new
logo becomes active; any failure keeps the previous logo. The image never leaves this device.

The logo is presentation only. It changes the logo marks drawn inside the app pages. Package identity,
app id, executable name, installer, update feed and data folder never change.

## Where it is

**Tools → App logo** in each desktop app, and the manager's Settings.

## What is not done

- The window, taskbar and installer icons do not change.
- The documentation site has no logo choice.

## How it was checked

Source reading of `companion/renderer/shared/tools/personal-logo.js`. No packaged run.

## Suggested articles

- [Full colour picker](colour-picker.md)
- [All features and their status](README.md)
