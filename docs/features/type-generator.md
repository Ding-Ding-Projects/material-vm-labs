# Type generator and JSON editor

Generate typed models from JSON samples, a JSON Schema, TypeScript declarations or a GraphQL schema,
and edit JSON as a tree, text or table. Both run on this device.

Status: **Shipped** in the three desktop apps; not on the documentation site.

## What it does

- **Type generator**: parses one or many JSON samples, infers one merged shape and writes types for
  TypeScript, C#, Python, Go, Rust, Java, Kotlin, Swift or JSON Schema. It runs in a worker when the
  page can start one and otherwise on the interface thread, and says which. It is written in this
  repository; it does not use the quicktype library.
- **Typed sources**: pick **Source kind** to read a JSON Schema, TypeScript or a GraphQL schema
  instead of samples. Nothing is inferred; the declared shape is read as written and written in the
  same nine languages.
  - JSON Schema: `type` (including `["string", "null"]`), `properties`, `required`, `items`,
    `additionalProperties` (a map), `enum`, `const`, `anyOf`, `oneOf`, `allOf` of objects, `format`
    (date-time, date, time, uuid, uri, email), `nullable`, and local `$ref` to `$defs` or
    `definitions`. A reference to another file or URL is refused with its reason.
  - TypeScript: `interface` (with `extends`), `type` aliases of object literals, unions and
    intersections, `enum`, optional members, `string | null`, string literal unions as enums, `T[]`,
    `Array<T>`, `Record<K, V>`, `Map<K, V>` and `Date`. Methods are skipped because they are not data.
  - GraphQL: `type`, `input`, `interface`, `enum`, `union` and `scalar`, with `[T!]!` lists and
    non-null markers; `String`, `ID`, `Int`, `Float`, `Boolean` and common date, UUID and URL
    scalars. `Query`, `Mutation` and `Subscription` are skipped.
  - A source that cannot be read shows the line, the column and the reason under it. Each kind has
    a **Use the example** button, and the chosen kind and its text are remembered.
- **JSON editor**: one document behind Tree, Code, Split and Table views, with labelled undo and redo,
  regex find, a JSONPath query bar, shape validation and a hand-off to the type generator. The parser
  keeps key order and reports exact error positions, with a strict and a lenient mode.

## Where it is

**Tools → Type generator** and **Tools → JSON editor** in each desktop app.

## What is not done

Only one typed source is read at a time, and JSON Schema references to other files or URLs are not
followed.

## How it was checked

Source reading of `companion/renderer/shared/tools/dev-tools-typegen.js` and `dev-tools-studio.js`,
and the focused tests in `tests/dev-tools.test.mjs` and `tests/typegen-sources.test.mjs` (every
source kind into every language, errors with line and column, and the panel in a browser). No
packaged run.

## Suggested articles

- [Base64 toolkit and file converter](data-tools.md)
- [All features and their status](README.md)
