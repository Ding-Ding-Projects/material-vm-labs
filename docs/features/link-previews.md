# Link previews

When a link to the site is shared, chat apps show a large picture of the real app.

Status: **In progress**.

## What it does

`scripts/make-social-preview.mjs` renders `social-preview.png` (1280 by 640) at the repository root
from the app icon and a real capture of the manager. The site build copies it under a name that
includes its hash, checks the copy is byte-identical, and writes Open Graph and Twitter tags into
every page: title, description, URL, type, site name, an absolute image URL with width, height and
alt text, `summary_large_image`, and `theme-color`.

## Verify the published preview

Run `npm run build:site` and then `node --test tests/link-previews.test.mjs` to check the generated
HTML and PNG copy. Set `PREVIEW_TEST_LIVE=1` to compare every generated page's preview metadata
with the deployed HTML and fetch the PNG anonymously. Set `SITE_URL` for the build and
`PREVIEW_TEST_URL` for the check to the same base URL when using an alternate deployment.

The deployed site passed the check across all 48 pages on December 1, 2026. The public image
matched the 1280 × 640 root PNG byte for byte, and the hosting origin returned HTTP 404 for
`/robots.txt`.

## Set the repository preview

GitHub reported that the repository still uses its default social preview. In the repository's
**Settings → General → Social preview**, upload `social-preview.png` from the repository root.
That upload is pending. The site and repository have independent preview settings.

## Suggested articles

- [Version and build time on the first screen](version-on-first-screen.md)
- [Phone-size PDF edition](pdf-edition.md)
- [All features and their status](README.md)
