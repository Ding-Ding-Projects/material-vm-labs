# Configure a Minecraft server workspace

Open the Minecraft tools and choose the intended server edition and target. Review the version and service paths before attempting setup.

## Try it

Check status from the chosen target before assuming the server started. When comparing another target, inspect its own prerequisites and status independently.

## Limits and verification

Use infrastructure you control and review access before exposing a service. The focused checks cover management inputs; a live server start is separate proof.

- [Implementation](https://github.com/Ding-Ding-Projects/material-vm-labs/blob/main/companion/src/shared/minecraft-core.js)
- [Focused check or fixture](https://github.com/Ding-Ding-Projects/material-vm-labs/blob/main/tests/minecraft-management-inputs.test.mjs)

## Related articles

- [Work with files and local services](README.md)
- [Check Minecraft world chunk locations](minecraft-world-generation.md)
