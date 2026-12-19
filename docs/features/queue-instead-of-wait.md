# Queue instead of wait

A machine that is busy with one job no longer greys out its other buttons. **Start**, **Stop** and
**Reset** become **Queue start**, **Queue stop** and **Queue reset**, say which job they wait for,
and start by themselves as soon as that job ends.

Status: **In progress**. Built for the machine cards and machine pages of the manager; other waits
(for example updates during a build) are not swept yet, and it is not checked in a packaged build.

## How it behaves

- **Confirm now, run later.** Stop and Reset ask for the two-key confirmation when you queue them,
  so the queued action never stops to ask later.
- **Runs after.** The machine card shows "Queued: Start proof-1 runs after Reset proof-1 · 1st in
  line" with **See the queue** and **Cancel**. The [Confusion page](now-page.md) lists the whole queue.
- **One at a time.** When the job ends well, the first queued action for that machine starts; the
  next one then waits for it.
- **When the job fails.** Every action waiting for it pauses with the reason and **Try again** (run
  the failed job again and wait for it once more), **Run now** and **Cancel**.
- **After a restart.** The queue is kept on this device. An action that was waiting when the app
  closed comes back paused, because the job it waited for ended with the app; it never runs by
  itself after a restart.

## How it is built

`companion/renderer/shared/queue.js` keeps the queue; the manager gives it the actions it may run
(start, stop and reset of a named machine). `tests/queue-instead-of-wait.test.mjs` covers queue and
run, one at a time, a failed blocker, Try again, Run now, Cancel, reload, a damaged record and the
manager's buttons.
