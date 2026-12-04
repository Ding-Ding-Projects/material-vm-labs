# Type generator and JSON editor

Generate typed models from JSON samples, and edit JSON as a tree, text or table. Both run on this device.

Status: **In progress**. Built in the three desktop apps; not on the documentation site.

## What it does

- **Type generator**: parses one or many JSON samples, infers one merged shape and writes types for
  TypeScript, C#, Python, Go, Rust, Java, Kotlin, Swift or JSON Schema. It runs in a worker when the
  page can start one and otherwise on the interface thread, and says which. It is written in this
  repository; it does not use the quicktype library.
- **JSON editor**: one document behind Tree, Code, Split and Table views, with labelled undo and redo,
  regex find, a JSONPath query bar, shape validation and a hand-off to the type generator. The parser
  keeps key order and reports exact error positions, with a strict and a lenient mode.

## Where it is

**Tools → Type generator** and **Tools → JSON editor** in each desktop app.

## What is not done

JSON Schema, TypeScript and GraphQL as *input* are listed in the source picker as not built yet.

## How it was checked

Source reading of `companion/renderer/shared/tools/dev-tools-typegen.js` and `dev-tools-studio.js`,
and the focused tests in `tests/dev-tools.test.mjs`. No packaged run.

## Suggested articles

- [Base64 toolkit and file converter](data-tools.md)
- [All features and their status](README.md)
