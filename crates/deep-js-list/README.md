# deep-js-list

## What it is for

The tests a Vitest, Jest or node:test file holds, read from its source with oxc_parser (#4481): each `test` or `it` call with a literal name and a body, at the top of the file or of a `describe` callback's body, as `packages/checks-command/src/listing.ts` lists them for a command check, and whether a Vitest file focuses one. The `deep-js-list` binary is the long-lived process `listSource` and `focusesTests` start once and ask over stdin and stdout; the library is what the Rust hub (#4376) calls in process.

## Where new code goes

- `src/lib.rs`: the listing rules, `Lister::list` and `Lister::focuses`.
- `src/text.rs`: what the rules read of the text itself (a body's `skip(`, a file's `.only`, line numbers) and the JSON strings the binary writes.
- `src/main.rs`: the binary's requests. A request is one header line, `list <node 0|1> <focus 0|1|2> <file> <joiner> <source>` or `focuses <file> <source>` with each field after the command a byte length, then those bytes; the answer is one JSON line.
- Tests: the listing is held to the TypeScript lister it replaced by `tests/acceptance/4481`, and to the tools' own listings by `packages/checks-command/test/regressions.test.ts`.

## What it may import

Extension layer, beside checks-command: oxc_parser with its allocator, AST and span crates, memchr, and std. It never imports the hub, the app or another workspace crate.

## Deviations

- None.
