# Quick pack on a GitHub-hosted runner

Quick pack can pack on a GitHub-hosted Windows runner instead of this PC, for when this PC cannot or
should not pack: no administrator rights, little free space or a slow disk. The result is the same as
packing here: one new VHDX beside the items, sized automatically, every file checked by SHA-256, and
nothing overwritten, moved or deleted.

Status: **In progress**. It has not packed a real job on GitHub from Material VM Labs yet.

## How to use it

1. Open **Tools**, then **Virtual disks**, then **Quick pack**, and add files or folders.
2. Under **Or pack on a GitHub-hosted runner**, sign in to GitHub if asked. The panel shows a one-time
   code to copy and a link to `https://github.com/login/device`; you approve only on GitHub's own page.
   It asks only for `repo`, `workflow` and `delete_repo`, and says why each is needed.
3. Tick the box that names your account, read the limits table, and choose **Pack on GitHub…**.
   The two-key confirmation follows, because the temporary repository is public until it is deleted.

## What happens

The files are zipped and encrypted on this PC (AES-256-GCM in 1 MiB chunks, the HUISRC1 format) with
a password made from a random seed kept in Windows protected storage, then cut into parts of at most
1.5 GiB. A temporary public repository with a random neutral name receives the packing workflow, the
password as an Actions secret and the parts. The runner checks its free space, decrypts, makes the
VHDX, reads every file back by SHA-256, encrypts the VHDX and uploads it in parts. This PC checks
every part, rejoins, decrypts, checks every file against the hashes taken here, places the VHDX
under a free name and deletes the repository, reading back that it is gone.

## Safety

- The password is never shown, logged, written in the clear or put on a command line; it reaches
  GitHub only as a secret on the temporary repository, set through standard input.
- Logs on the public runner print only counts, sizes, stages and timings.
- Only repositories this app created and recorded are ever deleted. Without `delete_repo` it shows
  the repository's settings page so you can delete it.
- The limits table compares what the job needs with the runner's work drive, release file limits
  and this PC's free space, and the job cannot start over a limit.

## Cancel, failure and restart

**Cancel** stops the run, deletes the repository and removes the job's files. A failure names the
stage, with **Retry from this stage** and **Clean up**. A job interrupted by closing the app waits
for Retry.

## Where it comes from

The engine is Material File Encryptor's remote Quick pack, copied at a pinned commit into
`companion/src/vendor/remote-pack` by `scripts/sync-remote-pack.mjs`, with its GPL-3.0 licence.
Material File Encryptor's own tests run against the copy here. The GitHub CLI (`gh`) must be
installed; when it is missing the panel says so and names `winget install --id GitHub.cli`.

## Done and not done

- Done: the engine, the sign-in, the plan with limits, start with two keys, stages, cancel, retry and
  clean-up, in all three desktop apps; the engine's tests and a bridge test pass here.
- Not done: a real round trip through a public runner from Material VM Labs.
