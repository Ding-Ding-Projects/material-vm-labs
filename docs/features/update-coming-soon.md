# Update coming soon

While a newer build is being made, the Updates tool shows it as **Update coming soon** with its real progress.

Status: **In progress**. Shown in **Tools → Updates** in all three desktop apps.

## What it does

The manager reads the public GitHub Actions record of the release workflow. When a run for a newer
commit than yours is in flight, it shows the build number, every stage (source received, waiting its
turn, each workflow step, update feed moved) with its state, the start time and elapsed time in
24-hour time, and an estimate of the time left from the median of recent successful builds, labelled
as an estimate. It lists the commits the build will contain. When the build is published, the block
turns into the ordinary update offer.

## Build detail

Below the summary, the block shows the whole run as the public record gives it:

- **Whole-run bar.** One segment per job, then the update-feed stage, in real state colours. A
  running job's segment is filled only by its finished steps; the rest of that segment carries a
  moving wave, because GitHub reports no percentage for a job and none is invented.
- **Counts.** Chips for jobs done, running, waiting, failed and skipped.
- **Jobs and steps.** Every job with its state chip, the runner it runs on, its duration and its own
  bar (finished steps out of all steps, such as "Step 10 of 17"). Each job expands to every step with
  its number, state and duration, and can open the job on GitHub.
- **Problems.** Every error, warning and notice the run recorded (check-run annotations), newest
  first, with its job, step and line. A failed run leads with its first failure. Each problem
  expands to the log lines around it and opens the exact line on GitHub (`#step:N:L`) when the
  job's log has been read; otherwise it opens the step or the job, and says which.
- **Live console.** The selected job's log in a terminal-style view: monospace, timestamps in
  24-hour time, ANSI colours, and GitHub's group, error, warning and notice markers styled. Log text
  is always shown as text, never as markup. It follows new lines, pauses when you scroll up (or press
  Home) and resumes at the bottom (or End); the Following and Paused button does the same. Search
  uses the regex builder, with previous and next match. Copy copies the lines read so far. Jump to
  the first problem moves to the first error, or the first warning.

### What the console can and cannot show

GitHub publishes a job's log through the public record only when the job has finished. While a job
is running, the log address answers "not found", so the console says the log is not published yet,
offers to watch the job live on GitHub, and offers the finished log of the last completed job. It
never makes lines up. When a job has finished but its log is not out yet, the console says it is
delayed. If GitHub ever publishes part of a running job's log, the console reads it incrementally by
byte offset and says when the newest line is more than 30 seconds behind. It keeps the last 256 KB
and says when earlier lines were left out; a re-read stops after 8 MB.

With motion turned off, the waves, spinners and new-line fade stop and the block is a still frame.

## Honest states

A stalled build says so, a failed build says it will not be offered, a newer build replacing it says so, and offline or rate-limited reads show the progress as unknown with the reason. With no build in flight the block is absent.

## Security and limits

It never downloads, installs or restarts anything. It sends no token or account data, polls every 3 minutes while a build runs and every 30 minutes otherwise, and uses conditional requests to stay inside GitHub's anonymous limits.

The build detail is read only while the Updates tool is open and the window is visible. Each read
asks for the run's jobs (conditionally), the annotations of each finished job once, and the
selected job's log. The time to the next read spreads the remaining hourly allowance (as reported in
GitHub's rate-limit headers, keeping 8 requests back for the ordinary update check) over the time
until it resets; when the allowance is used up it waits for the reset, it honours Retry-After, and it
doubles the wait after each failure, up to 15 minutes. The detail says when it was read, when it
will be read next and how many requests are left. Links are opened by the main process from
addresses it built itself; the window only names which one.

## Status and what is left

Built and covered by tests, waiting for the same start-up wiring as automatic updates. The build
detail is covered by tests that use recorded responses, and the screens were checked in a renderer
harness with those responses. Neither the summary nor the detail has yet been watched in the
installed app against a real in-flight build from waiting to published, and a real failed run has
not yet been followed to its exact failing line.

## Suggested articles

- [Automatic updates](automatic-updates.md)
- [All features and their status](README.md)
- [Build entry points](build-entry-points.md)
