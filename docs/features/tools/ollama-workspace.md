# Use a local Ollama model

In the Ollama tool, choose the intended service endpoint and model. Start with a harmless prompt and watch the response stream.

## Try it

Cancel a sample request and check that its output stops. If the endpoint or model is unavailable, check the service and model list before starting over.

## Limits and verification

Prompts go to the chosen endpoint. An endpoint on another machine can see the request, so check where it runs before using private data.

- [Implementation](https://github.com/Ding-Ding-Projects/material-vm-labs/blob/main/companion/src/shared/ollama-ipc.js)
- [Focused check or fixture](https://github.com/Ding-Ding-Projects/material-vm-labs/blob/main/tests/ollama-stream-lifecycle.test.mjs)

## Related articles

- [Work with files and local services](README.md)
- [Configure a Minecraft server workspace](minecraft-server-workspace.md)
