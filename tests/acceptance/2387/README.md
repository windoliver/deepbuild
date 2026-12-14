# Acceptance tests for #2387: a tile keeps its number when its atlas is packed again

Written first, blind, from issue #2387, the design and base commit `cf269a7496`, by a job that never saw an
implementation; none existed, and no other worktree, branch or pull request was read. The implementing agent doesn't
edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

## What was read

- The issue as saved for this job: Scope, Fields, six criteria, Proof.
- `docs/canvas-primitives.md`: Asset job: pixel kinds; Mark set: atlas tiles; Check input: pixel kinds; Pack: pixel@1
  drawing on a grid. `docs/technical-design.md`: How we know version 0 works (Criteria to tests, Wrong programs,
  Dogfooding) and Failing on an assertion. AGENTS.md.
- At the base, for surfaces only: `packages/jobs/asset-tools/{index.ts,pixel/run-atlas.mjs,pixel/common.mjs}`,
  `crates/deep-marks-render/src/lib.rs` (`check` and `raster` lines, `store`), `crates/deep-canvas/src/document/`
  (`check.rs`'s answer with `lowered`, `mod.rs`'s issue fields), `crates/deep-canvas-marks/src/check.rs` (a row named
  from 0), and the suites `195/jobs`, `2390`, `1653`, `467`, `3569`, `2386`, `535`.

## Run it

```sh
npm ci && npm run build --workspaces
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/2387 \
  --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
npx tsc -p tests/acceptance/2387
```

The pack runs by Node from the plug-in's folder, through `../195/jobs`' `runTool`. `ac4`, `ac5` and `ac6` build
`deep-canvas-render` or `deep-show` through #3569's `binary`; `ac3`'s cache-hit test starts a hub through #3569's
`openHub`. The folder runs alone (`lane.json`); `ac6-budget.test.ts` is its timed file.

## Criteria to tests

| Criterion | File | Tests |
|---|---|---|
| AC1 `#2387.902f651c` | `ac1-keep.test.ts` | a00 to a39 get 0 to 39; with a05b and `keep` the first index, the 40 keep their numbers, a05b is 40, the 40 ringed cells equal the first atlas's; twin `pack_ignores_keep` fails at `a06: 7, not 6` |
| AC2 `#2387.1e15ce77` | `ac2-retired.test.ts` | third pack: `retired` is `{a10: 10}`, cell 10 and its ring alpha 0, the rest unchanged; fourth pack: a00b is 41; twin `pack_lowest_free_number` fails at `a00b: 10, not 41` |
| AC3 `#2387.45835d77` | `ac3-bytes.test.ts` | each index's `atlas` and `kept` by hash; ten sprites in `size: 64` refused naming 10 and 9; through `deep_job` each pack misses then hits, and the Linux x86_64 bytes (INCONCLUSIVE without them) |
| AC4 `#2387.26aeb2d0` | `ac4-index-check.test.ts` | `atlas.index_mismatch` naming both hashes, with a matching control; `atlas.retired_tile` naming row 1, 10 and a10, with a control; twin `check_ignores_index` passes both and fails at the refusal |
| AC5 `#2387.72708545` | `ac5-names.test.ts` | [a06, a05b, a39] through the second index draws cells 6, 40, 39 and lowers to them; against the first index refused naming row 1 and a05b; twin `names_by_name_order` fails at `row 0 (a06): draws a07's tile, cell 7, not cell 6` |
| AC6 `#2387.6d481b87` | `ac6-budget.test.ts` | the budget tasks and one reading here, INCONCLUSIVE by design; per frame, a set naming an index runs no more operators and allocates no more than the same set by number |

`twins.json` names the four planted programs; each is the implementer's `twins/<name>/lines.json`.

## Readings where the issue leaves a form open

- **`keep`** is a param, the SHA-256 of the earlier index, and that index's bytes are the job input `keep` (one file),
  as a palette asset's ID is read from the job input `palette` (#2376).
- **The index** stays #195's JSON object of name → number at its top level and gains three top-level keys: `atlas`
  (64-hex string), `kept` (64-hex string, absent or null without `keep`) and `retired` (an object name → number). A
  retired name is under `retired` and not among the top-level names. The tests read a name's number as a top-level
  key with a number value.
- **"Packed again with a05b"**: the inputs are a00 to a39 and a05b; size 128, cell 16 px, padding 1 (seven cells a row).
  Cells sit where #195 puts cell k: x = p + (k mod C)(w + 2p), y = p + ⌊k ÷ C⌋(h + 2p), C = ⌊(size + p) ÷ (w + 2p)⌋.
  A cell "with its padding ring" is the (w + 2p) square around it.
- **Sprites**: `../195/jobs`' `spritePng(k)`, a00 to a39 as k 0 to 39, a05b as 40, a00b as 41, each with its own solid
  signature color 2 px in from each edge, which is how a drawn row's tile is told.
- **A refusal "naming 10 and 9"**: the tool's `refused` text holds 10 and 9 as whole numbers.
- **The tile set** reads `atlas.index` from the same `store` as its atlas: a folder of files named by their bare
  SHA-256 (`deep-canvas-render check` and `raster`). A `tile` column of names is a `str` column
  `{dtype: 'str', len, data: [name]}`. The lowered form is the check's `lowered.items.tiles.params.columns.tile`.
- **What a check issue names** is read from the issue's own JSON, never its prose alone: `atlas.index_mismatch` names
  both hashes when the set's `atlas.asset` and the index's `atlas` both appear in it; `atlas.retired_tile`'s `row`,
  `tile` and `name` are fields of the issue, top level or under `actual`. A row is numbered from 0, as the base's row
  issues number it, so "the second row" is row 1. The unknown-name refusal has no code in the issue: an error naming
  row 1 (a `row` field of 1, or a path ending `/columns/tile/1`) whose JSON holds a05b as a word.
- **"A set that names an index gains no work per frame"**: in one `deep-show run`, 60 frames of a film whose set names
  the second index with a names column, against the same set by number with no index; each frame's `ran` and
  `allocs` no more than the other's, as #195's suite reads per-frame work. The film declares the index among its
  `assets` beside the atlas.
- **The budgets**: `benchmarks/budgets.json` holds a task naming `#2387.6d481b87` whose command is
  `node tests/acceptance/2387/budget-run.mjs pack` (200 tiles of 16 px packed with `keep`, the keep index made from
  the first 199), and at least one more task naming it for the 65,536-name check; the latter's command is the
  implementer's. The verdict is the reference Mac's against the merge base.

## Not covered here

- The second machine's bytes: `ac3-bytes.test.ts` writes the four jobs to `$TMPDIR/deep-2387-proof/` and reads a
  Linux x86_64 `deep job export` folder named by `DEEP_2387_X64_LINUX_EXPORT`; without it the test is INCONCLUSIVE.
- deep_kinds' lines for `atlas.pack` and the tile set (Scope) and a retired name carried into later indexes: no
  criterion names them.
