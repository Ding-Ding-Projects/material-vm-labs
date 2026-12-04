# Focus and low-stimulation modes

Five separate switches: Focus, Low stimulation, Time awareness, One thing at a time and Momentum. Each is off by default and described by what it does, in plain, non-medical words.

Status: **In progress**. Built in the three desktop apps and on the documentation site (Tools page).

## What it does

- **Focus** dims, but never hides, everything except the section you are working in.
- **Low stimulation** stops non-essential motion, quietens colour and silences sounds for
  information-only notifications. It adds to the system reduced-motion setting and never turns it off.
- **Time awareness** shows how long the window has been open and how long since anything changed.
- **One thing at a time** keeps one next action you choose visible and remembers it.
- **Momentum** shows a short, dismissible note when nothing has changed for a set time; **Not now**
  pauses it for the period you choose.

## Where it is

**Tools → ADHD modes** in each desktop app, and the manager's Settings. Scheduled settings can switch them.

## What is not done

On the documentation site the same switches are on the Tools page (ADHD modes) and are kept in that browser; Focus dims the sections of the page you are not using. They have not been checked in a packaged build.

## How it was checked

Source reading of `companion/renderer/shared/tools/personal-adhd.js`. No packaged run.

## Suggested articles

- [Scheduled settings](scheduled-settings.md)
- [All features and their status](README.md)
