# Blind redraft 3 of six #1465 rows: each fails first at an assertion on the merge base

The release gate's `proof before` lane runs each row against the merge base's files and needs it to fail at an
assertion of its criterion, then pass on the work. Six rows of the first draft (`tests/acceptance/1465`) don't:

- Five read `crates/deep-app/pages.json` straight away, so at the merge base, where the table doesn't exist yet, they
  throw `ENOENT` before any `expect`.
- The fixture commit's row reads only git history. The lane runs the merge base's files inside a checkout whose
  history still holds the change's commits, so that row passes at the merge base and proves nothing there.

Each row here keeps its criterion, its plant and the first draft's surface (its README, "The surface": the table
`crates/deep-app/pages.json`, a page's one file `crates/deep-app/src/pages/<name>.rs`,
`node scripts/app-inventory.mjs [--check] --root <dir>`, the commit line `Fixture page: <name>`). Every row first
asserts, in its copy of `crates/deep-app`, that the table exists, lists `decided` and that `decided`'s file exists, so at
the merge base it fails at that `expect`, never at a thrown read.

## Rows and what each redrafts

| Row | Redrafts | Fails at the merge base at | Planted wrong program it fails |
| --- | --- | --- | --- |
| `ac1-fixture.test.ts` `#1465.f6b5f7d7` a page added with one table row and one file is picked up by the inventory | the first draft's same title | the table exists | a `--check` that misses `planted`; an inventory with no `planted` row |
| `ac1-fixture.test.ts` `#1465.f6b5f7d7` the fixture page's commit changes only the table, its one new file and the regenerated inventory, and its row and file alone add the page to this checkout's inventory | the first draft's git-only row | the table exists in this checkout's `crates/deep-app` (the git checks pass there, since history holds the commit) | a fixture commit touching another file; an inventory that drops the fixture row put into this checkout's table |
| `ac2-inventory.test.ts` `#1465.5af09a8d` a page whose file stays but whose row leaves the table fails --check, naming it | the first draft's same title | the table exists | a `--check` that passes with `decided`'s row gone |
| `ac5-table.test.ts` `#1465.be804db1` a planted eleventh row with no issue fails --check, naming it | the first draft's same title | the table exists | a `--check` that passes a row with no `issue` |
| `ac5-table.test.ts` `#1465.be804db1` a row with two empties fails --check, naming the page and the missing empty | the first draft's same title | the table exists | a `--check` that passes a row without `unreachable` |
| `ac5-table.test.ts` `#1465.be804db1` a page listed in neither the View menu nor ⌘K fails --check, naming it | the first draft's same title | the table exists | a `--check` that passes an empty `reach` |

The fixture commit's row, after its git checks, puts that commit's row and file into a copy of this checkout's
`crates/deep-app` and regenerates the inventory with this checkout's script, so it also asserts against the working
tree: the page must reach the inventory with no other source edit.

## How to run

```sh
node node_modules/vitest/vitest.mjs run --root tests/acceptance/1465-redraft-before-3 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/1465-redraft-before-3/tsconfig.json
```

Every plant is made in a copy of `crates/deep-app` under the system temp folder, removed after.

## Written from

Issue #1465 (Scope, criteria, Proof), the design sections it links (`node scripts/design-section.mjs --issue 1465`),
`GLOSSARY.md`, `scripts/app-inventory.mjs` at the merge base `9df3de1ee4`, the conventions of `tests/acceptance/882`,
and the first draft's README and tests at `300bf178b6`, read for reference; nothing is imported from it. No
implementation of #1465 and no other redraft was read.
