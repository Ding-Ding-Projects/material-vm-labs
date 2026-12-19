# Material VM Labs wiki

Use these field guides when you need to choose a lab, confirm a build result, or recover a disposable machine. They are the same reviewed wiki pages prepared for the separate GitHub wiki. Publication to the GitHub wiki is pending.

- [Wiki home](pending/Home.md): choose the guide for the stage you are in.
- [Prepare a disposable lab](pending/Prepare-a-disposable-lab.md): choose the guest and network and verify the baseline.
- [Verify a build from its receipt](pending/Verify-a-build.md): match the source, environment and results to your acceptance criteria.
- [When a job is busy or fails](pending/When-a-job-is-busy-or-fails.md): see what is running, queue instead of waiting, and read a failure.

Maintainers can run `node scripts/build-wiki-bundle.mjs <new-output-directory>` from the repository checkout. Review the manifest alongside the generated `wiki/` directory. Only the contents of `wiki/` belong in the separate wiki repository. Preserve existing wiki pages and compare the stored files with the manifest after publishing. The exporter makes no network requests.
