# Roadmap, design files and the HTTP API note

The project keeps its status, its designs and its interfaces in the repository where anyone can read them.

Status: **Shipped**.

## What it does

`ROADMAP.md` is a checklist that mirrors the statuses on the features page. The Material 3 design
boards live in `design/canvases/`. Material VM Labs has no HTTP API, so there is no Postman
collection.

## Where to find the interfaces

Use the [CLI reference](../reference/cli.md) to automate lab operations. The desktop tools
call local handlers through Electron IPC, and the documentation site serves static files.
The Ollama tools call Ollama's loopback API. Release checks and runner downloads use
GitHub's services. Those HTTP endpoints belong to their respective providers.

The [reference index](../reference/README.md#http-api) records why a Postman collection
does not apply. Revisit that entry if Material VM Labs starts serving its own HTTP API.

## How it was checked

The roadmap and the features index are updated in the same change as the behaviour.

## Suggested articles

- [Contributor guide and handoff notes](handoff-and-contributor-guide.md)
- [All features and their status](README.md)
- [README layout and community files](readme-and-community-files.md)
