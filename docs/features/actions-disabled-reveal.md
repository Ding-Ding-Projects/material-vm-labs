# GitHub Actions disabled: the reveal

When GitHub says GitHub Actions is disabled for a user, an organization or a repository (most often
as an HTTP 422), the app plays a short drumroll that speeds up into a cymbal crash, then shows the
account on a glass card that stays until you dismiss it.

Status: **In progress**. Built in the three desktop apps; not on the documentation site, and not
yet seen against a real disabled account in a packaged build.

## The card

- **The account**: the repository (`owner/name`), the organization or your user account, taken from
  the command or the error.
- **Scope**: Repository, Organization or User account.
- **What was being done**, for example registering a runner or following a golden image build.
- **GitHub's exact message**, with anything shaped like a token or an Authorization header replaced
  before it is shown. No secret or token ever reaches the card, the log or a screenshot.
- **Open the Actions settings**, **Copy the address**, **Try again** when the job can be retried,
  and **Dismiss**. The card never closes by itself.

Only the "Actions is disabled" answer plays it. Any other 422, such as a name that is already taken,
stays an ordinary error.

## Motion

Reduced motion, the Low stimulation focus mode and motion off skip the drumroll and show the card at
once. Windows high-contrast mode gives the card a system-coloured border.

## How it is built

`companion/renderer/shared/actions-disabled.js` recognises the answer in error notifications,
failed-job takeovers and error toasts, so every place that talks to GitHub gets it.
`tests/actions-disabled.test.mjs` covers each scope, ordinary 422s, token redaction, motion and the
wiring in all three apps.
