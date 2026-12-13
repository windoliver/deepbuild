# Acceptance tests for #1908: dead `pub` items go, helper copies fold, one test holds the two blend-mode lists together

Written first, from issue #1908 (its opening paragraphs, Scope, four acceptance criteria, Proof line and the owner's
comment of Nov 24 moving the hook's bullet and criterion to #3421), the two design sections it links (The canvas core;
Hook protocol (deep-hook and the hub), printed by `node scripts/design-section.mjs --issue 1908`), AGENTS.md and the
base commit `63fc64847` (main), by a job that never saw an implementation. The implementing agent doesn't edit these
files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

What was read at the base: `scripts/api-surface.mjs` (whole), `scripts/canvas-kit.mjs` (whole),
`crates/deep-canvas/src/blend.rs` (`MODES`, `index`), `crates/deep-canvas-marks/src/scene.rs` (`Blend::ALL`),
`scripts/proof-change.mjs` (`criterionId`, `isTestFile`), `scripts/lanes.mjs` (`cargoResults`, `testPaths`),
`scripts/lanes-lists.mjs` (lane.json), `scripts/twins-lint.mjs`, and the suites `tests/acceptance/2142/`, `2657/`,
`4389/`, `139/` (`apisurface.test.ts`) and `1997-redraft-golden-lint-b/` for the house form.

## Criteria to tests

Each test's name starts with its criterion's ID, `#1908.<first 8 hex digits of the SHA-256 of the criterion's text>`,
as `criterionId` in `scripts/proof-change.mjs` works it out. The tests are node:test files, so the proof lanes find
them by name (a Rust test's name can't hold `#`).

| Criterion | File | Surface | Checks |
|---|---|---|---|
| `#1908.9335b950` api-surface reports exactly the removed items | `api-surface.test.mjs` | `node scripts/api-surface.mjs --root <the change>` | The report has no `BLOCKED api:` line; no `FAIL api:` line for the extension API or for a crate lint whose name doesn't end in `_missing`; at least one removed item (`FAIL api: <crate>: <kind> <path> is gone from its public API, or changed`); exit 1; and each removed item is dead at the merge base: its name, as a word in the code files (`.rs .ts .tsx .js .mjs .cjs .wgsl`, outside `reports/` and `docs/`), occurs only inside its definition (with its doc lines and attributes) or in a `pub use` of its own crate |
| `#1908.9d7ba11e` a planted reorder of one blend-mode list fails the new test | `blend-order.test.mjs` | `cargo test --locked --no-fail-fast -p deep-canvas -p deep-canvas-marks` (and any crate with a file naming both `MODES` and `Blend::ALL`) on a copy of the change | Unplanted, then with entries 2 and 3 of `deep_canvas::blend::MODES` swapped, then with entries 2 and 3 of `deep_canvas_marks::scene::Blend::ALL` swapped. Each reorder must fail at least one test that passes unplanted and whose `fn` the merge base defines in no `.rs` file of the tree (`crates/` or `tests/`) |
| `#1908.4820c506` deep-hook's replies | none | | Moved to #3421 by the owner's comment; no test here |
| `#1908.2296f9bd` the canvas kit passes | `canvas-kit.test.mjs` | `node scripts/canvas-kit.mjs` on this checkout | The kit prints `canvas kit: PASS over ...` and exits 0. The test puts `crates/deep-show/kit-ledger.json` back as it found it, since the script rewrites it |
| `#1908.2296f9bd` the touched crates' tests pass | `touched-crates.test.mjs` | `cargo test --locked --no-fail-fast -p <each touched workspace crate>` (a crate with its own manifest, such as `crates/deep-typeset`, by `--manifest-path`) on this checkout | "Touched" is a crate folder under `crates/` holding a file that differs between the merge base and this checkout's files. At least one crate is touched (the issue deletes items from crates), and every run exits 0 |

## Readings (mine)

- **"The change".** `scripts/api-surface.mjs` compares the files at `--root` with the commit at that root's HEAD. The
  tests read the change as the merge base with `origin/main` (`git merge-base HEAD origin/main`) against this
  checkout's files, committed or not (a copy of the index given `git add -A`, written as a tree). `api-surface.test.mjs`
  and `blend-order.test.mjs` make a detached git worktree at the merge base in the system temp folder and lay that tree
  over it (`git read-tree -u --reset`), so its HEAD is the merge base and its files are the change; the worktree goes
  after the test. No environment variable picks the base. On the merge base itself the change is empty.
- **"Removed items" (AC1)** are those the issue describes: public items, each with no occurrence beyond its
  definition. The issue doesn't name them, and these tests don't either: the report names them, and the test checks
  each one was dead at the merge base by a word search. The issue counts eight in semver-checked crates "as read at
  6a6d6b4f; confirm each before changing it", so the count isn't pinned; at least one is required. A removal
  cargo-semver-checks reports with no item line (api-surface names items only from `<kind> <path>, previously in
  file` lines, so a removed method can show only as its `inherent_method_missing` lint) is accepted as a removal by
  its lint name and isn't searched. A definition search that finds nothing fails the item, naming it.
- **"No other change" (AC1)**: no extension API line and no lint but a `*_missing` one.
- **"The new test" (AC2)** is a test the merge base doesn't have: one that fails under the reorder, passes on the
  unplanted change, and whose function name is defined in no `.rs` file at the merge base (a `[[test]]` under `tests/acceptance` counts as existing). Both lists are
  planted in turn, since a test that checks they agree fails whichever moves. The plant swaps the second and third
  entry lines of the list (`multiply` and `screen` at the base). If a list is no longer a `pub const` of 28 entries, one
  a line, the test fails saying the plant can't be made.
- **"The canvas kit"** is `scripts/canvas-kit.mjs`, the `canvas kit` lane's command. It builds `deep-show` into
  `target/` of this checkout, so the test runs it without `CARGO_TARGET_DIR`.
- **"The touched crates"** are the crates the change edits. At the merge base none is, and the test fails saying so:
  an empty run proves nothing.

## Run them

```sh
node --test tests/acceptance/1908/api-surface.test.mjs
node --test tests/acceptance/1908/blend-order.test.mjs
node --test tests/acceptance/1908/canvas-kit.test.mjs
node --test tests/acceptance/1908/touched-crates.test.mjs
```

No Cargo manifest needs an edit: the tests are node files. Every cargo step and the two scripts run under
`scripts/throttle.mjs build --wait 30` with `CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0`. If no grant comes within
30 minutes, a test fails with `INCONCLUSIVE`; if git, cargo, the throttle or api-surface can't run, with `BLOCKED`.
Neither is ever a pass. `blend-order.test.mjs` and `touched-crates.test.mjs` build in `CARGO_TARGET_DIR` when it is set,
else in `target/` of this checkout. `api-surface.mjs` builds rustdoc in a temp target folder of its own and removes it.
It needs `node_modules` (API Extractor) and cargo-semver-checks; it took the time `BASE-FAILURE.txt` gives.

`lane.json` runs the folder alone: `canvas-kit.test.mjs` rewrites `crates/deep-show/kit-ledger.json` (and puts it
back) and `target/debug/deep-show`, which other suites read. Each file can take many minutes, so all four are listed
as slow.

`BASE-FAILURE.txt` holds the runs at the base.
