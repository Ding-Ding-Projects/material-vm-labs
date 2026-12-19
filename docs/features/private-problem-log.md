# Private problem log repository

The manager can keep a grouped log of its own failures and, only if you choose, send it once an hour
to a private GitHub repository of yours. It is off until you turn it on, and sending is a second,
separate choice.

Status: **In progress**. Built in the manager (**Tools → Private problem log**); not in the build and
documentation apps, and not yet run against a real repository in a packaged build.

## Setting it up

1. Turn on **Keep a problem log on this PC**. From then on, failed jobs and error notifications are
   grouped by kind and code, with a count, the first and last time and the app version.
2. **Sign in with GitHub**. The app runs the GitHub CLI's device sign-in: it shows a code and opens
   GitHub's own approval page in your browser. Your password never passes through the app. If the
   GitHub CLI is missing, the page says how to install it.
3. Choose where it goes: **Create it, private** makes a new private repository in your account, or
   **Check and use it** takes one you already own. A public repository is refused.
4. Turn on **Send automatically, at most once an hour**, or use **Send now**.

## What is kept and sent

Before anything is kept, the text is cleaned: file paths, web and network addresses, e-mail
addresses, tokens, keys and anything after words like password or secret are replaced, and each
example is cut to 200 characters. Raw logs, stacks and command arguments are never kept or sent.
**Show exactly what would be sent** shows the next batch as it would be written.

## Safety checks before every send

The signed-in account, the owner and repository identities, private visibility and write access are
checked before every send. A changed account, a renamed, replaced or public repository, or lost
access pauses the log with the reason and writes nothing; **Resume** goes on once it is fixed. The
app never changes a repository's visibility.

One send runs at a time, automatic sends happen at most once an hour, and each batch is one commit
of one file, `problems/<year>/<month>/<batch id>.json`. A batch keeps its id across retries and is
read back from GitHub before it counts as sent, so a lost answer never makes a duplicate. After a
problem the next try waits longer each time, up to six hours. A failed send never reports itself.
The queue, the last send and the next try are kept across restarts. **Clear the queue** asks for the
two-key confirmation.

## Not done yet

The build and documentation apps do not record into the log, so there is no shared queue between
apps yet.

## How it is built

`companion/src/shared/problem-log-core.js` holds the rules, `problem-log-ipc.js` the state file, the
GitHub CLI calls and the hourly timer, and `companion/renderer/shared/tools/problem-log.js` the Tools
page. `tests/problem-log.test.mjs` covers cleaning, bursts, the hourly limit, a lost answer, retries
with the same batch id, every pause reason, restart and the confirmation to clear.
