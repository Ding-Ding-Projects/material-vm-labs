# Live charts

A live line and area chart that only draws real readings, with keyboard scrubbing and honest stale states.

Status: **In progress**. One live chart tool exists, in the manager only. Not on the documentation site.

## What it does

The shared chart eases toward each new reading. The newest point has a live dot and shows its
direction as an arrow and in words, never by colour alone. A crosshair scrubs by pointer or arrow
keys. With reduced motion it snaps and never pulses. Nothing is interpolated into the data.

**Tools → Live activity** in the manager charts running, idle and runner-duty machines from the
manager's own machine list, read when the tool opens and every 30 seconds while it stays open, and
build run times from the saved build receipts. Readings live in memory for this window session, and
every failure is shown.

## What is not done

- The documentation reader and build companion have no live chart.
- No other screen uses the chart yet.
- The documentation site has no live chart.

## How it was checked

Source reading of `companion/renderer/shared/tools/dev-tools-chart.js` and `dev-tools-live.js`, and
the chart tests in `tests/dev-tools.test.mjs`. No packaged run.

## Suggested articles

- [All features and their status](README.md)
