# Offline fonts

The manager, build companion, documentation reader, documentation site and PDF use locally
bundled Roboto Flex and Roboto Mono. Noto Sans HK supplies Hong Kong Cantonese glyphs with
no network or host font installation. Font files and their SIL Open Font License notices
are bundled together. The native guest setup has its own platform typography.

## Verify or update the fonts

Run `node scripts/vendor-fonts.mjs` for an offline check of the complete font inventory,
binary SHA-256 digests, variation table prerequisites, stylesheet declarations and licenses.
Documentation and companion packaging run this check automatically.

Run `node scripts/vendor-fonts.mjs --refresh` to fetch both Google Fonts requests from the
checked-in design boards and the Noto Sans HK request. The script uses a modern Chromium
user agent, requires every returned face and keeps its weight, width and Unicode ranges.
Review any upstream inventory change and license before updating the expected counts.
The Noto Sans HK license comes from `ofl/notosanshk/OFL.txt` in Google Fonts revision
`3be84ecb1cb6f259e6766badc72d86fcb28f5232`.

## Check the rendered result

Open the built documentation without network access. Check that Latin text uses Roboto Flex,
code uses the three supplied Roboto Mono weights, and Cantonese text uses Noto Sans HK.
Browser developer tools show the rendered font on a selected element. A successful build
alone cannot establish which font rendered a particular glyph.
