# Blind redraft of five #1465 acceptance rows: failing first at an assertion

Redrafts these rows of `tests/acceptance/1465/` (written blind at merge base `acee732048`):

- `ac1-fixture.test.ts` "a page added with one table row and one file is picked up by the inventory..." (`#1465.f6b5f7d7`)
- `ac2-inventory.test.ts` "a page whose file stays but whose row leaves the table fails --check, naming it" (`#1465.5af09a8d`)
- `ac5-table.test.ts` "a planted eleventh row with no issue...", "a row with two empties...", "a page listed in neither
  the View menu nor ⌘K..." (`#1465.be804db1`)

## Why

The release gate's `proof before` lane runs each row at the merge base and needs it to fail at an assertion of its
criterion. There `crates/deep-app/pages.json` does not exist yet, and the first draft's rows threw `ENOENT` reading it
before any `expect`, so they were no failing-first proof. Each row here first asserts that the table exists, holds one
`decided` row, and that `crates/deep-app/src/pages/decided.rs` exists, then plants and checks as the first draft did. At
the base it fails at those assertions; on an implementation of the surface it passes; on a planted wrong program (a
`--check` that misses the plant) it fails at the `--check` assertions.

Written from issue #1465, its design sections, `GLOSSARY.md`, the code at `300bf178b6` and the first draft. Imports
nothing from it.

## The surface

Unchanged: the first draft's README, "The surface" (the table of pages and the inventory and its check).

## How to run

```sh
node node_modules/vitest/vitest.mjs run --root tests/acceptance/1465-redraft-before --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/1465-redraft-before/tsconfig.json
```

Every plant is made in a copy of `crates/deep-app` under the system temp folder, removed after.
