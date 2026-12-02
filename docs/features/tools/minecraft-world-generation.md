# Check Minecraft world chunk locations

In the Minecraft tools, review the world and the generation area before running a world operation. Keep a separate copy of the original world.

## Try it

Use a small disposable test area first. Compare the resulting saved world with the requested area and preserve the source copy if verification fails.

## Limits and verification

The focused checks exercise chunk location parsing. Test actual generation on the intended server version and edition before relying on an output.

- [Implementation](https://github.com/Ding-Ding-Projects/material-vm-labs/blob/main/companion/src/shared/minecraft-chunk-locations.js)
- [Focused check or fixture](https://github.com/Ding-Ding-Projects/material-vm-labs/blob/main/companion/src/shared/minecraft-chunk-locations.test.js)

## Related articles

- [Work with files and local services](README.md)
- [Manage a local virtual disk](virtual-disk-manager.md)
