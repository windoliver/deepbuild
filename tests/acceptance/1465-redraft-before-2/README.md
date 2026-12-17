# Blind redraft 2 of six #1465 rows, so each fails first at an assertion on the merge base

Written blind at the merge base `9df3de1ee4` from issue #1465, the design sections it links (Panel; Extension API
(TypeScript, in-process); One word per idea), `GLOSSARY.md`, `scripts/app-inventory.mjs` at the base, the conventions
of `tests/acceptance/882`, and the first draft `tests/acceptance/1465` (at `300bf178b6`), whose surface these rows keep
exactly. This job saw no implementation of #1465. The implementing agent doesn't edit these files (AGENTS.md, Proof).
The first draft's folder is unchanged; nothing here imports from it.

## Why a redraft

The release gate's `proof before` lane runs each row on the merge base's files and needs it to fail at an assertion of
its criterion, and to pass on the work. Five first-draft rows threw `ENOENT` reading `crates/deep-app/pages.json`, which
the merge base doesn't have, before any `expect`. The sixth, the fixture commit's file list, reads only git history, so
it passed on the base's files in a checkout whose history holds the change's commits.

## What each row redrafts

Every row now asserts, before it reads or plants anything, what its plant needs in the app: the table of pages exists
and holds `{"pages": [...]}` (`expectTable`), the row it changes exists (`expectRow`), and that page's one file exists
(`expectPageFile`). At the merge base the first of these fails as an assertion, because `crates/deep-app/pages.json`
doesn't exist there. The rest of each row is the first draft's, unchanged in what it plants and checks.

| Criterion | Row | Asserted first | Planted wrong program it fails |
| --- | --- | --- | --- |
| `#1465.f6b5f7d7` | `ac1-fixture`: a page added with one table row and one file is picked up by the inventory with no other source edit | the copy's table, `decided`'s row and `src/pages/decided.rs` | an inventory or `--check` that misses `planted` |
| `#1465.f6b5f7d7` | `ac1-fixture`: the fixture page's commit changes only the table, its one new file and the regenerated inventory | this working tree holds the table; then the one `Fixture page: <name>` commit is in the history of `crates/deep-app/pages.json` from HEAD | a fixture commit touching any other file, or none |
| `#1465.5af09a8d` | `ac2-inventory`: a page whose file stays but whose row leaves the table fails --check, naming it | the copy's table, `decided`'s row and its file | a `--check` that passes or doesn't name `decided` |
| `#1465.be804db1` | `ac5-table`: a planted eleventh row with no issue that requires it fails --check, naming it | the copy's table, `decided`'s row and its file | a `--check` that misses `planted` |
| `#1465.be804db1` | `ac5-table`: a row with two empties fails --check, naming the page and the missing empty | the copy's table, `decided`'s row, its file and its `unreachable` empty | a `--check` that misses the empty or doesn't name it |
| `#1465.be804db1` | `ac5-table`: a page listed in neither the View menu nor ⌘K fails --check, naming it | the copy's table, `decided`'s row, its file and a non-empty `reach` | a `--check` that misses the empty `reach` |

The fixture commit row checks the working tree first because the lane runs the base's files in a checkout that may
still hold the change's commits: a tree without the table can't be the tree the fixture page was added to, so that row
now fails on the base's files at its first `expect`, and still checks the commit's file list as the criterion says.

## The surface

The first draft's, `tests/acceptance/1465/README.md` "The surface": `crates/deep-app/pages.json` as
`{"pages": [{"name", "title", "area", "issue", "reach", "empties": {"nothing", "reading", "unreachable"}}]}`, a page's one
file `crates/deep-app/src/pages/<name>.rs`, `node scripts/app-inventory.mjs [--check] --root <dir>` over a copy of
`crates/deep-app`, inventory rows carrying `"page": <name>`, `FAIL` lines naming the page, and one commit since the
merge base with a line `Fixture page: <name>` whose files are `A crates/deep-app/src/pages/<name>.rs`,
`M crates/deep-app/pages.json` and optionally `M crates/deep-app/inventory.json`.

## How to run

```sh
node node_modules/vitest/vitest.mjs run --root tests/acceptance/1465-redraft-before-2 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/1465-redraft-before-2/tsconfig.json
```

No build is needed. Every plant is made in a copy of `crates/deep-app` under the system temp folder, removed after.
