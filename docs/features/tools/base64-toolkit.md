# Encode or decode Base64 locally

Open Tools → Data tools → Base64 toolkit. Select text, file or data URL input and pick the variant the recipient expects.

## Try it

Round-trip a harmless sample and compare the decoded result byte for byte. For decode failures, check the alphabet, padding and any extra characters in the source.

## Limits and verification

Base64 is a representation, and anybody with the output can decode it. Keep passwords and private files out of copied or shared samples.

- [Implementation](https://github.com/Ding-Ding-Projects/material-vm-labs/blob/main/companion/renderer/shared/tools/data-tools-base64.js)
- [Focused check or fixture](https://github.com/Ding-Ding-Projects/material-vm-labs/blob/main/tests/data-tools-ipc.test.mjs)

## Related articles

- [Work with files and local services](README.md)
- [Convert a local file](file-converter.md)
