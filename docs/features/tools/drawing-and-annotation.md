# Draw or mark up a local image

Open Tools → Create → Drawing and annotation. Begin with a blank board or load a local image for annotation.

## Try it

Choose a drawing tool, then try Undo or the eraser to remove a sample mark. Save a separate SVG or PNG and open it to inspect the result.

## Limits and verification

Check exports for details in the underlying image. Drawing over private text should not be treated as verified redaction.

- [Implementation](https://github.com/Ding-Ding-Projects/material-vm-labs/blob/main/companion/renderer/shared/tools/guidance-draw.js)
- [Focused check or fixture](https://github.com/Ding-Ding-Projects/material-vm-labs/blob/main/tests/drawing-eraser.test.mjs)

## Related articles

- [Work with files and local services](README.md)
- [Use a local Ollama model](ollama-workspace.md)
