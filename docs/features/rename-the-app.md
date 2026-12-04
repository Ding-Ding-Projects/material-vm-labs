# Rename the app

Change the name the desktop app shows you, with a one-click reset.

Status: **In progress**. Built in the three desktop apps; not checked in a packaged build.

## What it does

The name you choose replaces what the app calls itself on screen: the window title, the rail label,
About, notifications and text that introduces the app. **Reset the app name** brings back the shipped
name. Data folders, installer and package ids, the update feed and other markers come from a fixed
identity this feature never writes. Diagnostics and crash reports keep the shipped name.

## Where it is

**Tools → App name** in each desktop app, and the manager's Settings. Scheduled settings can change it.

## How it was checked

Source reading of `companion/renderer/shared/tools/personal-name.js`. No packaged run.

## Suggested articles

- [Logo choice](logo-choice.md)
- [All features and their status](README.md)
