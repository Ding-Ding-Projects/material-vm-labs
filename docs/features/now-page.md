# The Confusion page: what the app is doing right now

One page in the manager answers "what is it doing right now?". Its tab is labelled **Confusion**,
and the tooltip, the New tab catalog and the command palette call it "Confusion: what the app is doing
right now". Like every other word in the apps, a [personal vocabulary](language-modes.md) file
can rename it.

Status: **In progress**. Built in the manager; not yet in the build and documentation apps, and not
checked in a packaged build.

## What it shows

- **Running now**: every running job (create, start, stop, reset, fresh build, golden image and
  domain jobs) with where it runs, its elapsed time and its steps, each with the time the step was
  reached. Steps come only from the job's real output; a job that reports no steps says so. **Open
  the output** jumps to the job in the running operations panel, and **Cancel** stops it.
- **Waiting**: the queue in order (see [Queue instead of wait](queue-instead-of-wait.md)), with
  what each action waits for, **Run now**, **Try again** for a paused action and **Cancel**.
- **Problems**: the last ten failed jobs since the app started, each with the step that failed,
  the error, the time and the last lines of its output, with **Try again**, **Open the full output**
  and **Dismiss**.
- **Quick help**: short answers for the moments people have got stuck, such as why a button says
  Queue, why a machine is unavailable and where a closed tab went.

When nothing runs, waits or failed, each section says so; nothing is ever invented to look busy.

## How it is built

`companion/renderer/manager/now.js` builds the page from the manager's own job list, the queue and
the failed jobs. `tests/now-tab.test.mjs` checks the label, the idle text, that a running
job, a job without steps, a queued action, a paused action and a failed job each land in their own
section, escaping, and the Cantonese phrases.
