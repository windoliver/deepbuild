# deep-js-list

## What it is for

The tests a Vitest, Jest or node:test file holds, read from its source with `oxc_parser` by the rules `packages/checks-command/src/listing.ts` had with the TypeScript compiler (#4481): each `test`, `it` or `fit` call with a literal name and a body, at the top of the file or of a suite's body, and whether the file focuses a test of its own. The checks command starts the `deep-js-list` binary once and sends it each file on stdin; it answers one line a file on stdout.

## Where new code goes

- The listing rules go in `src/lib.rs`; the request frames and the answer lines in `src/main.rs`.
- Tests: `tests/acceptance/4481/` lists every test file in the repo through `listSource` and `focusesTests` against the TypeScript lister it replaced; a new rule's test goes beside them, in `packages/checks-command/test/`.
- What a run does with a listing (its cache, its controls, its joiner) stays in `packages/checks-command`.

## What it may import

Extension layer: the checks command's lister. std, `memchr` and the `oxc_*` parser crates. It never imports another workspace crate, the hub, the CLI or the app.

## Deviations

None.
