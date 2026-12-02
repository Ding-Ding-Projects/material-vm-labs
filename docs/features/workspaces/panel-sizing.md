# Fit panels inside the workspace

Open an app panel or popup and resize the viewport. Use panel resizing where the surface provides a resize handle.

## Try it

Check that long content scrolls within the panel and that its close control remains reachable. Reopen the same panel to check saved geometry where supported.

## Limits and verification

Use keyboard navigation at narrow and wide sizes. Panel sizing logic has focused tests, with surface-by-surface keyboard review a separate check.

- [Implementation](https://github.com/Ding-Ding-Projects/material-vm-labs/blob/main/companion/renderer/shared/panels.js)
- [Focused check or fixture](https://github.com/Ding-Ding-Projects/material-vm-labs/blob/main/tests/panel-width.test.mjs)

## Related articles

- [Navigate and operate the workspace](README.md)
- [Hide filters without losing your place](collapse-filters.md)
