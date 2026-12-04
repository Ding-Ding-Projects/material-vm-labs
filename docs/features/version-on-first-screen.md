# Version and build time on the first screen

Each app and the site show the running version and when it was made, with seconds and a time zone, on the first screen.

Status: **Shipped** in the three desktop apps and on the site. Not yet checked in a packaged Windows build.

## What it does

In the apps, the line comes from the build's own metadata (`generated/docs.json`, written at build
time): the version, the commit and the time, shown in your local time zone with its UTC offset and
name. On the site home page it is the version, commit and commit time the site was built from,
written into the page by the site build and shown in your local time. It never uses the launch time,
a file date or the clock. Missing metadata shows "unavailable".

When the build carries no metadata, the apps show that as a quiet notice chip with an information
icon rather than as error-coloured text, because a development build without a stamp is not a fault.

## Status and what is left

The site line is built. The app line is built and loads in every desktop app: the shared tools host
(`companion/renderer/shared/tools-host.js`) loads `records-provenance.js` in the manager, the
documentation reader and the build companion, and the line is added to each app's first screen. The
build records the commit time when Git is available, and the line then says **Updated** with that
time; without it, it says **Built** with the build time.

Not yet done: a check of the line in a packaged Windows build of each app.

## Suggested articles

- [Automatic updates](automatic-updates.md)
- [Offline documentation inside the apps](offline-documentation.md)
- [Link previews](link-previews.md)
