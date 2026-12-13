# Acceptance tests for #934, redraft a: the square fixtures as the terrain recipe now takes them (criteria 1 to 5)

Written blind, from issue #934 (`gh issue view 934 --repo windoliver/deepbuild`, whole; it has no comments), the design
sections it links, AGENTS.md's Proof and the base `1442390868` (main's head, "Merge pull request #5492 …") with the
first blind draft, `tests/acceptance/934/` (fcd576e7c4, 1bd1b29641), picked on top, by a job that never saw an
implementation of #934. No other branch, worktree, pull request, plan or session was read, nor `packs/tileslib*`,
`crates/deep-logic/src/tiles.rs` or `scripts/tileslib-pack.mjs`, none of which exist at the base. The implementing
agent doesn't edit these files (AGENTS.md, Proof).

## Why a redraft

The first draft was written at `850a2d2bf1`. Since then #2385 (`5e8f4a4d36`) and #5486 changed the square terrain
recipe `tiles.terrain@1`, as Mark set: atlas tiles and the As built (#2385, #5486) note of Asset job: pixel kinds now
say: on a square grid a side or a corner wants a neighbour's terrain only where `precedence` puts it before the cell's
own, and the cell's own otherwise; under `corners_and_sides` a corner wants its neighbour only where both sides beside
it want the cell's own; and the check refuses a tile no cell could take and a cell no tile fits, with no fallback. The
first draft's square grids name no `precedence` and list tiles from pixel@1's mask tables, so the recipe refuses each
of them and no right program can pass the tests built on them.

## What was read

- The issue and `node scripts/design-section.mjs --issue 934 --all` (Library interfaces; Mark set: atlas tiles; Mark
  set: hex grid; Mark set: logic columns; Pack: pixel@1 drawing on a grid; Logic: library interfaces and its As built
  sections), and the As built (#2385, #5486) note in `docs/canvas-primitives.md`'s Asset job: pixel kinds.
- The first draft, whole: README, `helpers.ts`, the five test files, `lane.json`, `BASE-FAILURE.txt`.
- At the base: `crates/deep-canvas-marks/src/terrain.rs` (what the square recipe wants, refuses and picks),
  `packs/pixel-1.0.0/pack.json` (`rules`), `tests/acceptance/536/helpers.ts` (`useRender`), `467/helpers.ts`,
  `190/helpers.ts`, `scripts/lanes.mjs` and `scripts/alone-lint.mjs` (a lane file's reason).

## What the base does

As the first draft found: `first_party` lists no pack `tileslib`, nothing names `tiles.lib@1`, a logic item's `tiles`
is unknown and `judge` has no `tiles.agree`. The recipe expands every fixture here: each test expands it first and
passes that step before it stops at the missing pack (BASE-FAILURE.txt).

## What stands in for what

| First draft (`../934/`) | Here |
|---|---|
| `ac1-agree.test.ts`, the square test | `ac1-agree.test.ts` (1) |
| `ac2-block.test.ts`, the square one-cell edit and the planted `edited_cell_only` | `ac2-block.test.ts` (2) |
| `ac3-diagonals.test.ts`, both | `ac3-diagonals.test.ts` (2) |
| `ac4-order.test.ts`, both | `ac4-order.test.ts` (2) |
| `ac5-taste.test.ts` | `ac5-taste.test.ts` (1) |

The first draft's hex tests (AC1's and AC2's) aren't disputed and stay as they are. Test count here: 1 + 2 + 2 + 2 +
1 = 8. IDs are `scripts/proof-change.mjs`'s, each test's name starting with its criterion's.

## What changed, and what didn't

Only the square fixtures (`helpers.ts`):

- **The 64 × 64 grids** are the first draft's `squareGrid` (its bands, the 5 × 5 grass around (10, 20), its track of
  1,000 edits over 600 steps) with **`precedence: [water, sand, grass]`**, the order the issue gives the hex grid, and
  the tiles `tilesForEveryWant` lists: for each terrain T, every labelling a cell of T can want, each label T or a
  terrain before T, and under `corners_and_sides` a corner other than T only where both sides beside it are T; plain
  grass in 4 variants. Under `sides`: 1 water, 16 sand, 81 + 3 grass, 101 tiles; under `corners_and_sides`: 1, 47 and
  257 + 3, 308. Every tile is one some cell can take and every cell has a tile, so the recipe refuses neither, whatever
  the edits do. They aren't read from pixel@1's tables: the recipe reads labels, not masks.
- **The 5 × 5 grid** keeps terrains [grass, water] with **`precedence: [water, grass]`**; its tiles are the 47 grass
  labellings of the pair, one plain each, and one plain water tile.

Everything else is the first draft's, imported from `../934/helpers.ts`, and its README's surface holds unchanged: the
pack listing, the item's `tiles` param (its `precedence` passed as the first draft's declaration already does), the
header at `t`, `judge`'s `tiles.agree` answer, the plants' link names, AC5's file names in `docs/evidence/934/` and
the TASTE.json shape. Each test now asks the recipe first, and where that answer makes the test able to fail a wrong
program it is asserted: AC1 expands both grids' 10 checkpoints before any bake; AC2's recipe retiles all 9 cells of the
block, so the twin's first stale neighbour is (9, 19); AC3's recipe gives (1, 1) the SE-corner tile, not the full
grass tile; AC4's recipe draws all 4 grass variants over the edited grid; AC5 expands both pictured grids.

## Run them

```sh
npm ci                                                   # once, in a fresh worktree
NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 CARGO_TARGET_DIR=target PATH=/opt/homebrew/opt/rustup/bin:$PATH \
  node scripts/throttle.mjs test --wait 120 -- npx vitest run --root tests/acceptance/934-redraft-a --testTimeout=600000 --no-file-parallelism
npx tsc -p tests/acceptance/934-redraft-a/tsconfig.json
rm -rf tests/acceptance/934-redraft-a/node_modules       # vitest's cache
```

What a run builds is the first draft's: `deep-logic`, `deep-canvas-render`, #416's assembler and, for
`ac5-taste.test.ts`, `deep-show`. `lane.json` runs the folder alone.

## The taste call

`TASTE.json` beside this file, in the first draft's shape: `{"issue": 934, "criterion": "#934.c015666a", "verdict":
"looks_right" | "looks_wrong", "who", "when" (ISO 8601), "screenshots": {<name>: <sha256>}, "note"?, "maker"}`. None,
or a call on other pictures, is INCONCLUSIVE; `looks_wrong` fails.
