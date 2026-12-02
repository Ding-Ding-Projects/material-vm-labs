# Windows release workflow

A push to `main` or a manual dispatch from `main` builds the Windows distribution and publishes one normal release for that workflow run. Tag pushes and dispatches from other refs do not publish. The run number identifies the version and tag, including when the same run is retried. An existing release is accepted only if its tag and hosted asset inventory match. If rebuilt files differ from an existing release, the workflow reports the mismatch and leaves the published files intact.

The publisher checks that the checked-out commit belongs to `main` and resolves the published tag to that exact commit. Builds whose source is already behind `main` at publication time do not become the update feed's latest release. The release carries the portable ZIP, all three standalone companions, the phone-sized documentation PDF, the unsigned Squirrel.Windows setup executable, `RELEASES`, and the full and any generated delta packages. The workflow compares release asset names, sizes and SHA-256 digests reported by GitHub against the built files.

The release workflow runs no tests or lint. Release notes identify the source commit and list the files and their digests. Missing build output, upload errors or conflicting GitHub metadata leave the run incomplete. Review the run log and compare its expected file list with the GitHub release before retrying.

Run the publisher's local fixtures with `pwsh -NoProfile -File tests/release-publisher.test.ps1`. The fixtures exercise release metadata and tag validation without publishing.
