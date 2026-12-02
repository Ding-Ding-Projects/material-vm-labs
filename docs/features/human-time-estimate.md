# Line counts and the human effort estimate

The release notes show the size of the project and the estimated effort for one person to recreate
its product code by hand. Build 31 published the first paired figures in the current README.
[Build 31 release notes](https://github.com/Ding-Ding-Projects/material-vm-labs/releases/tag/v0.1.0-build00031-build.31)

## How the estimate works

The release workflow counts one source commit and saves the result as JSON. It reads that same
record to render the line table and calculate the effort range. The estimate uses non-blank
product source, test, and markup lines regardless of who wrote them. Documentation and other
files can appear in the line table but contribute no estimated hours. Design references and
generated files are separate from the product count. Dependencies and build output are excluded.

The model assumes 40/20 source, 80/40 test, and 120/60 markup lines per hour for faster and slower
work respectively, including time to write, review and verify. It divides each line count by its
rate, adds the three results at each end of the range and uses 40-hour working weeks. The model
uses no multiplier. Workflow elapsed time is a separate measurement of the release run.

## Reproduce a release calculation

Check out the full commit shown in the release notes and run the following in PowerShell. The
JSON contains that source commit and the category counts used for both outputs.

```powershell
node scripts/count-lines.mjs --json | Set-Content -Encoding utf8 lines.json
node scripts/count-lines.mjs --from-json lines.json
node scripts/human-time-estimate.mjs lines.json
```

For build 31, use the scripts at that release's commit. Its estimator included design canvases
in markup. The current model uses product markup only, so the two estimates cover different work.

## Suggested articles

- [README layout and community files](readme-and-community-files.md)
- [Build entry points](build-entry-points.md)
- [All features and their status](README.md)
