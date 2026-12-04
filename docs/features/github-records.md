# Discussions, release announcements and the project board

How the repository's running record lives in GitHub Discussions and a linked GitHub Project, and how to check it.

Status: **Waiting on the owner**.

## What it does

- **Rolling progress.** Each active task keeps one Discussion in the General category and posts
  every milestone (started, blocked, merged, pushed, workflow result) as a comment on it. The
  `.github/DISCUSSION_TEMPLATE/general.yml` form asks for the goal, branch and plan.
- **Release announcements.** Each build or release gets exactly one Discussion in Announcements,
  with the release tag in its title. Later pushes, workflow verdicts and files for the same release
  are comments on it. The `.github/DISCUSSION_TEMPLATE/announcements.yml` form asks for the tag,
  commit, run, changes and anything not verified. The newest announcement is pinned; an older pin
  the owner made by hand is left alone.
- **Project board.** One GitHub Project is linked to this repository. Each task has one item, moved
  to In Progress when work starts and to Done only when it is merged and the pushed result is
  confirmed. If Projects cannot be used, that is noted once and never blocks other work.
- **The check.** `node scripts/check-github-records.mjs` reads (never writes) through the GitHub CLI
  and reports PASS or FAIL for: Discussions on, the Announcements and General categories, exactly
  one announcement for each recent release, the newest announcement pinned, and an open linked
  Project. It exits 3 with "Waiting" when `gh` is missing or not signed in.

## Status and what is left

The templates, the procedure and the check are in the repository and the check's rules are tested
offline. Nothing has been created on GitHub: turning on Discussions, creating the categories,
creating and linking the Project, posting announcements for existing releases and running the check
with a signed-in account are waiting on the owner.

## Suggested articles

- [Roadmap, design files and the HTTP API note](repository-records.md)
- [Handoff and contributor guide](handoff-and-contributor-guide.md)
- [All features and their status](README.md)
