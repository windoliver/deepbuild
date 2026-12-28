# Acceptance tests for #1465: adding a page takes one table row and one file

Written blind at base commit `acee732048` (origin/main), where nothing of #1465 is implemented, from issue #1465 (its
Scope, five criteria and Proof, and the owner-facing comment on the `wiki` row), the design sections it links (Panel;
Extension API (TypeScript, in-process); One word per idea), `GLOSSARY.md`, and at the base `scripts/app-inventory.mjs`,
`crates/deep-app/inventory.json`, `crates/deep-app/src/{views,empties,actions}.rs`, `scripts/quiet-check.mjs`,
`scripts/glossary-lint.mjs` and the conventions of `tests/acceptance/882` and `tests/acceptance/1461`. The implementing
agent does not edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job.

## The surface

The issue names `scripts/app-inventory.mjs --check` and its inventory. Where it names no surface, these tests pin the
smallest one:

### The table of pages

- One file, `crates/deep-app/pages.json`: `{"pages": [<row>, ...]}`.
- A row: `{"name", "title", "area", "issue", "reach", "empties"}`.
  - `name`: the page's name, lowercase with `-` between words. The committed table holds exactly `ask`, `session`,
    `project`, `first-launch`, `numbers`, `index`, `agents`, `wiki`, `decided` and `document` (the tests compare names
    lowercased, with spaces and `_` read as `-`).
  - `title`, `area`: non-empty strings.
  - `issue`: a positive integer, the issue that requires the page.
  - `reach`: where a person finds it, a non-empty list of `"view"` (the View menu) and `"commands"` (⌘K).
  - `empties`: `{"nothing", "reading", "unreachable"}`, the three empties by their tree values in
    `crates/deep-app/src/empties.rs` (nothing here, not read yet, couldn't check), each a non-empty string of its words.
- A page's one file is `crates/deep-app/src/pages/<name>.rs`, its name's `-` written `_` (`first_launch.rs`).

### The inventory and its check

- `node scripts/app-inventory.mjs [--check] --root <dir>` reads the app under `<dir>/crates/deep-app` alone (the tests
  copy only that folder). Without `--check` it writes `<dir>/crates/deep-app/inventory.json`.
- Each table page has exactly one inventory row carrying `"page": <name>`, in any top-level list of the file.
- `--check` exits 1 with lines starting `FAIL` when, after the inventory was regenerated:
  - a page's file is in `src/pages/` but its row is not in the table: a line naming the page (`decided`);
  - a row has no `issue`: a line naming the row (`planted`);
  - a row lacks an empty: a line naming the page and the missing one (`unreachable` or `couldn't check`);
  - a row's `reach` is empty: a line naming the page.
- A page is added the way the tests add `planted`: a row cloned from `decided`'s and `src/pages/planted.rs` copied from
  `src/pages/decided.rs` with `decided`, `Decided` and `DECIDED` written `planted`, `Planted` and `PLANTED`. The copy is
  never compiled.

### The fixture page's commit

- One commit between the merge base and HEAD has a message line `Fixture page: <name>`. Its files are exactly
  `A crates/deep-app/src/pages/<name>.rs`, `M crates/deep-app/pages.json` and, optionally, `M crates/deep-app/inventory.json`;
  its table holds the row `<name>`. A later commit may take it out again, so the shipped table keeps its ten rows.
- At that commit, `node scripts/quiet-check.mjs --theme light --window 960x640 --out <dir>` (deep-drive, the replica's
  driver) writes a `report.json` whose `pages` include `page/<name>`.

### No visible change (AC3)

- On macOS, `node scripts/quiet-check.mjs --out <a>` at HEAD, then with the merge-base `deep-drive` it built
  (`target/quiet-base/<base>.deep-drive`) as both `--drive` and `--base` into `<b>`. A delta is each HEAD finding (its text
  before ` Fix: `) and each picture whose bytes differ from the merge base's, as
  `picture <file>: differs from the merge base's` or `picture <file>: the merge base drew no such page`.
- `docs/evidence/1465/delta.json` lists every leftover delta: `[{"delta": <text>, "why": <reason>}]`, nothing more and
  nothing less. An empty or missing list means no delta.

### The word list check (AC4)

- `node scripts/word-list.mjs [--root <dir>]`, reading `<dir>` (default the checkout). The tests' root holds copies of
  `GLOSSARY.md`, `README.md`, `AGENTS.md`, `contracts/`, `packages/contracts/`, `crates/deep-app/README.md`,
  `crates/deep-app/panel-catalog.json` and `docs/` without `evidence`, `images` and `spikes`.
- `README.md` is person-facing; `docs/extension-guide.md` is plug-in-facing.
- Clean: exit 0, no line starting `FAIL`. Each finding: a line starting `FAIL` naming `<path>:<line>` and the word, as
  `FAIL words: docs/extension-guide.md:812: surface; the glossary says page`, and exit 1.

## How to run

```sh
node node_modules/vitest/vitest.mjs run --root tests/acceptance/1465 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/1465/tsconfig.json
```

`ac1-replica.test.ts` and `ac3-unchanged.test.ts` need macOS and build deep-drive; elsewhere they fail with
`INCONCLUSIVE`. The rest need no build. Every plant is made in a copy under the system temp folder, removed after.

## Criteria, tests and planted twins

IDs are `#1465.` and the first 8 hex digits of SHA-256 of each criterion's text (`scripts/proof-change.mjs`).

| Criterion | Tests | Planted twin |
| --- | --- | --- |
| `#1465.f6b5f7d7` AC1 fixture page | `ac1-fixture.test.ts`, `ac1-replica.test.ts` | an inventory that misses `planted`; a commit touching any other file |
| `#1465.5af09a8d` AC2 inventory check | `ac2-inventory.test.ts` | `decided`'s row removed, its file kept |
| `#1465.efb79680` AC3 no visible change | `ac3-unchanged.test.ts` | a differing tree or picture not in `delta.json` |
| `#1465.a728efa9` AC4 word list | `ac4-words.test.ts` | `surface` planted in the extension guide, `slot` in the README |
| `#1465.be804db1` AC5 table rules | `ac5-table.test.ts` | an eleventh row with no issue; `decided` with two empties; `decided` with no reach |
