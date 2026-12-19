# Public builder

Run a private repository's GitHub Actions builds on a public repository's free runners, without
putting the private code, the build steps or the logs in public. Open **Tools** (`Ctrl+Shift+T`) and
find **Public builder** under Developer tools.

Status: **In progress**. What is done and what is not is listed at the end.

## Why

Private repositories have a limited number of Actions minutes. Public repositories build for free,
but anyone can read a public repository's files, logs and uploaded files. The public builder splits
the two: the public repository holds only neutral workflows, and everything private stays private.

## The five steps

1. **GitHub account.** Sign in with the GitHub CLI's device code. The sign-in needs the `repo` and
   `workflow` scopes, so the app can create the builder, add workflows and save secrets.
2. **Private repository.** Pick one of your private repositories you can push to, the owner for the
   builder, and a neutral name. The suggested name is random syllables. A name that repeats the
   private repository's name is refused.
3. **Check the workflows.** The app reads `.github/workflows` from the default branch and converts it.
   You see each workflow, its jobs and a note for every job or step that changed or was left out.
   **Create the builder** then makes the public repository and its workflows, and adds a `.builder`
   folder to the private repository in one commit. It asks first.
4. **Secrets.** `PRIVATE_REPO` is filled in for you. `PRIVATE_REPO_TOKEN` is a fine-grained token
   for the private repository only, with Contents read and write and Metadata read. Paste it into
   the password box: it goes straight to `gh secret set` on its standard input and is never shown,
   saved or logged. Any other secret the private workflows use is listed too.
5. **Build and get the output.** Start a build, watch recent builds, and download finished output.

## How a build runs

- The public workflow checks the private repository out with the token, then runs
  `./.builder/jN`, a composite action that lives in the private repository.
- Each original `run` step lives in `.builder/jN/steps.json` and runs through `.builder/run.cjs`.
  Its output, and anything it writes to the step summary, goes to a file on the runner. The public
  log shows one neutral line per step: passed or failed, and how long it took.
- Expressions such as `${{ github.repository }}`, `${{ secrets.X }}` and `${{ matrix.os }}` are
  rewritten so they still mean the private repository inside the composite action.
- `actions/upload-artifact` steps become private collect steps. When the job ends, the built files,
  a `SHA256SUMS.txt` and the logs go to a **hidden draft release** of the private repository
  (`builder-run…`). Nothing is uploaded to the public repository. The newest 10 drafts are kept.

## What the converter leaves out

Jobs that call a reusable workflow, run on a runner group or a self-hosted runner, deploy to an
environment, or deploy GitHub Pages are skipped, with a note. Pages and `download-artifact` steps
are dropped. Job conditions are dropped. A step that uses the run id or number is noted, because it
now describes the builder's run.

## What anyone can see on the public repository

Run times, runner types, matrix values, the names and inputs of setup actions, and whether each
step passed. Command lines, command output, step summaries, file names and built files are not
shown.

## Done and not done

- Done: the converter, the step runner, the five-step tool in all three desktop apps, token entry
  through standard input, build start, build list and output download, with tests for the
  converter, the runner and the main-process checks.
- Not done: a real build of a private repository through a packaged app on Windows has not been
  run yet. Jobs cannot pass files to each other through the builder.
