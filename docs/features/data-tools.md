# Base64 toolkit and file converter

Two local data tools: a Base64 toolkit and a file converter. Nothing is uploaded.

Status: **In progress**. Both are built in the three desktop apps; neither is on the documentation site.

## Base64 toolkit

Encode and decode text, files and `data:` URLs, with standard, URL-safe and MIME line-wrapped forms,
text encodings and line endings you choose. Each result shows its SHA-256 and is checked with a
SHA-256 round trip before it shows as done. File results can be saved in the same folder as the
source. A local history keeps recent work with undo and redo.

## File converter

A searchable catalogue of conversions. Only adapters that work offline with what the app already has
are enabled: images through the built-in decoders, text and structured data, Base64, hex and binary
text, ZIP and gzip. Every output is checked (signature, parse or round trip) before it is offered,
and sources are never changed.

Every other known conversion is listed as unavailable with the exact missing adapter, for example
PDF and office documents (no bundled PDF or office engine), audio and video (no bundled codec such as
FFmpeg), HEIC, TIFF, AVIF output, animated GIF, SVG to PNG, ICO, RAR, 7z, TAR, bzip2, xz and encrypted
ZIP.

## Where they are

**Tools → Base64 toolkit** and **Tools → File converter** in each desktop app.

## How it was checked

Source reading of `companion/renderer/shared/tools/data-tools-*.js` and the focused tests in
`tests/data-tools.test.mjs` and `tests/data-tools-ipc.test.mjs`. No packaged run.

## Suggested articles

- [Type generator and JSON editor](type-generator.md)
- [All features and their status](README.md)
