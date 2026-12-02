# Phone-size PDF edition

The whole documentation as a PDF with phone-size pages and a linked table of contents.

Status: **Shipped**.

## What it does

`node scripts/build-docs-pdf.mjs` renders the documentation articles into `material-vm-labs-docs.pdf`. The contents links to every English article and each reviewed Cantonese translation. A translated article and its English counterpart link to one another. Article illustrations are embedded in the file, so they remain available offline. The release workflow attaches the PDF to each normal release.

## How to use it

Download it from the latest release, or build it with `node scripts/build-site.mjs` then `node scripts/build-docs-pdf.mjs`.

## How it was checked

The builder checks every illustration and internal link in the print layout before replacing the previous PDF. A source regression checks that both language editions of the reminder article embed the original image bytes. Release verification also opens the downloadable PDF and checks its page dimensions and article destinations.

## Suggested articles

- [Offline documentation inside the apps](offline-documentation.md)
- [Link previews](link-previews.md)
- [All features and their status](README.md)
