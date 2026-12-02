# Phone-size PDF edition

Read the documentation and bundled wiki guides offline in a PDF laid out for a phone.

Status: **Shipped**.

## What it does

`node scripts/build-docs-pdf.mjs` renders the same reviewed documentation and wiki guides used by the documentation site, including available Cantonese translations. The release workflow attaches `material-vm-labs-docs.pdf` to each normal release.

## How to use it

Download the PDF from the latest release. Tap an article or its Cantonese entry in Contents. The link at the end of each article returns to Contents. To build a local copy after installing the site’s Node packages and Playwright Chromium, run `npm run build:pdf`.

## How it was checked

The print build checks for duplicate destinations and unreachable links. For release verification, open the generated PDF, check the page size and test the contents and cross-references against the source article and wiki inventory.

## Suggested articles

- [Offline documentation inside the apps](offline-documentation.md)
- [Link previews](link-previews.md)
- [All features and their status](README.md)
