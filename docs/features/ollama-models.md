# Ollama models

A local model manager over Ollama's local API: install state, pull, chat, unload and delete.

Status: **In progress**. Built in the three desktop apps; not on the documentation site. There is no built-in Ollama installer.

## What it does

Everything goes through the main process to a fixed loopback endpoint; the page never reaches the
network itself. The tool says whether Ollama is installed and answering, lists the models Ollama
really reports (never invented ones), pulls a model with streamed progress, chats with a model,
unloads it from memory and deletes it. Model names are validated before they reach Ollama, and a
conservative check says whether a model is likely to fit this computer's memory.

## Where it is

**Tools → Ollama models** in each desktop app.

## What is not done

- The guided installer is not built. When Ollama is missing, **Get Ollama** opens the official
  download page in your browser; after installing it, press **Check again**.
- Not checked against a real Ollama install in a packaged build.

## How it was checked

Source reading of `companion/src/shared/ollama-core.js` and
`companion/renderer/shared/tools/system-suites-ollama.js`, and the focused tests in
`tests/system-suites.test.mjs`. No packaged run.

## Suggested articles

- [Manage a Minecraft server from the desktop studio](minecraft-server-studio.md)
- [All features and their status](README.md)
