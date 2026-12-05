# Acceptance tests for #4131: deep-text's planted scope and planted vertical shaper leave the statics

Written first, blind, from issue #4131 (its opening, Scope, three acceptance criteria, Proof and Depends on), the
design's Dogfooding and "Built to be hard to get wrong" sections, AGENTS.md, and base commit `16ebe63b5`
(`16ebe63b536a8f3bcd24d0b99230e97f57a435e4`, "Merge pull request #4657", main), by a job that never saw an implementation, a diff of one, or any
other worktree, branch, stash or pull request. The implementing agent doesn't edit these files (AGENTS.md, Proof); a
dispute goes to a blind redraft of this job (design: Dogfooding).

## What was read

- The issue, live, and its criteria's IDs by `scripts/proof-change.mjs`'s rule.
- At the base, for surfaces only: `scripts/canvas-lint.mjs` (its `--root`, its scope from `cargo metadata` with
  `[package.metadata.deep] check_kinds`, its text scan of every `.rs` file under a scope crate, the line
  `<file>:<line>:<col> a static item, …` it prints for a static it doesn't accept, its PASS line and exit codes),
  `lint/canvas/accepted.json`, `crates/deep-text/src/cache.rs` and `vertical.rs` (where the two statics are), and the
  suites `tests/acceptance/856/` (`helpers.ts`, `ac4.test.ts`), `tests/acceptance/1215/` (`helpers.ts`,
  `ac1-origins.test.ts`, `ac2-orientation.test.ts`, `ac3-vert.test.ts`) and `tests/acceptance/496/helpers.ts`.

## Criteria → tests

| Criterion | Tests |
|---|---|
| AC1 `#4131.b573f706` cache.rs and vertical.rs hold no static the canvas lint names; accepted.json has no entry for either | `ac1-statics.test.ts`: accepted.json has no entry for either file; with no accepted entry for them, the lint names no static item in either, while it names a planted static beside them |
| AC2 `#4131.26b3e147` #856's planted cache per document and #1215's three planted vertical shapers still fail; each twin still passes | `ac2-cache-per-document.test.ts`: `run_per_document` fails #856's shared-label check; the run with no plant passes it. `ac2-vertical-shapers.test.ts`: `vertical_laid_horizontal`, `never_turns` and `skips_vert` each fail their #1215 check, and the same document drawn before and after each plant in the same `raster` process passes it |
| AC3 `#4131.4d1599a9` `node scripts/canvas-lint.mjs` exits 0 | `ac3-lint.test.ts`: the lint exits 0 and prints its PASS line |

## Readings where the issue leaves a choice

- AC1, "no static the canvas lint names": the lint's own judgement of the two files with no accepted entry for them.
  `helpers.ts` writes a throwaway workspace under the system temp folder: one crate named `deep-text`, put in the
  lint's scope by `check_kinds = ["probe"]`, with an empty `lib.rs`, byte copies of the tree's `cache.rs` and
  `vertical.rs` at the same paths, a planted `control_static.rs` holding one `pub static`, and no
  `lint/canvas/accepted.json`. It runs `node scripts/canvas-lint.mjs --root <that folder>` and reads the lines naming
  `crates/deep-text/src/cache.rs:` or `…/vertical.rs:` with "a static item": there must be none. The lint must name the
  planted static, or the scan never ran and the test fails. The copies are not modules of the crate, so clippy compiles
  an empty crate; the lint's text scan reads every `.rs` file under a scope crate, so it judges them as it does in the
  tree. Both files must still be in the tree.
- AC1, "no entry for either": no key of `lint/canvas/accepted.json`, normalized as a path, is either file.
- AC2, "fail their suites as before": each plant fails the same check its suite holds it to, with the same naming:
  #856's `shareFailures` (`helpers.ts`, imported) over `deep-show run --planted run_per_document` names two runs or two
  shapings; #1215's origin check names glyph 1 ("4") under `vertical_laid_horizontal`, its orientation check names the
  first `R` code point first under `never_turns`, and its vert check names each of "，", "。", "（", "）" under
  `skips_vert`. The checks are copied from #1215's test files in short (they aren't exported there); the documents,
  binaries and readers are imported from `../1215/helpers.ts` and `../496/helpers.ts`. `never_turns` draws one document
  of the first 1,000 code points the fixture font covers (#1215's first document), not #1215's whole conformance run.
- AC2, "each twin still passes": the same scenario with no plant. For #1215 the plant is one `raster` line between two
  honest lines of the same document in one process, so the line after the plant must pass too: the issue's concern is
  a switch "a run could carry into the next".
- AC3: exit status 0 and a line starting `PASS canvas-lint:`.

## Run them

Run them in a fresh clone outside any checkout whose parent folder holds a `.cargo/config.toml` (one there can make
`--locked` builds fail).

```sh
npm ci
export PATH=~/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 NO_COLOR=1
npx vitest run --root tests/acceptance/4131 --no-file-parallelism
npx tsc --noEmit -p tests/acceptance/4131
rm -rf tests/acceptance/4131/node_modules/.vite
```

`ac2-cache-per-document.test.ts` builds `cargo build --release --locked --bin deep-show` (#856's `useRelease`);
`ac2-vertical-shapers.test.ts` builds `cargo build --locked --bin deep-canvas-render` (#496's `useRender`, copied to a
temporary folder); `ac1-statics.test.ts` and `ac3-lint.test.ts` run clippy through the lint, AC3 over every crate in the
lint's scope. So the folder runs alone (`lane.json`). Nothing is timed; temporary folders are removed. Node built-ins
and vitest only.

## What the implementer keeps

The tests reach, as at the base: `node scripts/canvas-lint.mjs [--root <dir>]`, its finding lines
`<file>:<line>:<col> a static item, …`, its `PASS canvas-lint:` line and exit 0; a crate in its scope by
`[package.metadata.deep] check_kinds`; `deep-show run --planted run_per_document` and its `shaped_runs` call;
`deep-canvas-render raster` with `planted` set to `vertical_laid_horizontal`, `never_turns` or `skips_vert` on one
line, and its `texts.<item>.glyphs` rows.

## Wrong programs

- AC1: the base, whose accepted.json lists both files and whose files hold `SCOPE` (`thread_local!` and its
  `static`) and `PLANTED`.
- AC2: the plants themselves fail inside each test. These tests pass on the base: they are regression guards. A wrong
  program for the twin legs is a tree where a plant outlives its line (the `raster` line after the plant then fails)
  or where an honest run reads a planted scope.
- AC3: the lint passes on the base. A wrong program is a tree that takes the statics out but keeps their
  accepted.json entries (the lint then fails "accepts 2 of "a static item" in crates/deep-text/src/cache.rs, which is
  not what the scan finds there"), or one that moves a static elsewhere in scope without an entry.

## On the base

See `BASE-FAILURE.txt`. Observed: both AC1 tests fail for the criterion's reason. The AC2 and AC3 files were not
run on the base (BLOCKED: the disk filled under other sessions' builds before deep-canvas-render, deep-show and the
lint's clippy run could build); read from the base's code, they pass there as regression guards.
