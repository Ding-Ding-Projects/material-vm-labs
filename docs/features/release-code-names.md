# Release code names

A release keeps its package version and displays its dish code name beside it. The English and Traditional Chinese names come from the public catalogue and stay unchanged in every language and humor setting. The name links to the public photo, and the link's accessible name identifies the dish in both languages.

- In the manager, open **Settings → About**. The documentation reader and build companion also show their own packaged version and code name under **Settings → About**.
- Open **Changelog** to search published build records by package version, dish name or date.
- On the documentation home page, the download section names the latest published release and links to its dish.

The release workflow selects a dish before packaging and uses the same version-and-source-bound record in the companions and the release notes. Published notes retain the dish ID for later runs. Selection skips IDs and bilingual names already used, and selects only a dish with a published image in the public catalogue releases. The site refreshes the release information after a successful publication. The companions use bundled metadata and open the photo only when you choose the link.

If release history or the catalogue cannot be read, or every published dish has already been used, the release goes out by version alone. A local build without release metadata likewise shows its version alone. No photo is copied into the repository or attached to a release.

Run `node --test tests/dim-sum-code-name.test.mjs` to check published-image selection, repeated names and IDs, missing catalogue options, and build-source binding.
