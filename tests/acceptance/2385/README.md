# Acceptance tests for #2385: terrain on a square grid

Written blind from issue #2385 (its Scope, Fields, eight acceptance criteria and Proof line; it has no comments), the
design sections it links (Mark set: atlas tiles; Mark set: hex grid; Pack: pixel@1 drawing on a grid; Asset job:
pixel kinds) and base commit `850a2d2bf1` ("Merge pull request #5343"). No implementation existed or was read, and no
other worktree, branch or pull request. The implementer doesn't edit these files (AGENTS.md, Proof); a dispute goes to
a blind redraft of this job (design: Dogfooding).

## What was read

- The issue (`gh issue view 2385`) and `node scripts/design-section.mjs --issue 2385`.
- AGENTS.md and `docs/adr/0001-code-carries-no-comments.md`.
- At the base, only for how surfaces are driven: the suites `536/` (README, helpers, AC2, twins.json), `467/`
  (helpers, terrain test) and `195/jobs/` (how `tiles.transitions` and `atlas.pack` run and are read), `969/` and
  `1636/` (how a timed file reads a budget); `crates/deep-canvas-marks/src/terrain.rs`,
  `crates/deep-marks-render/src/lib.rs` (`check`, its `planted` values, `timing`),
  `packages/jobs/asset-tools/pixel/run-transitions.mjs`, `packages/jobs/asset-tools/check/pixel.mjs`,
  `scripts/proof-change.mjs` (`criterionId`), `scripts/benchmark.mjs` (`judgeLimit`, `fingerprint`, `idleMark`,
  `idleSince`), `scripts/lanes-lists.mjs` (a `lane.json`'s shape) and `scripts/wait-ratchet.mjs`.

## What the base does on a square grid

`tiles.terrain@1` reads a tile's `edges` or `labels`, on a square grid in the orders the Scope states (clockwise from
the side above). It has no precedence there (every side or corner takes its neighbour's terrain), reads every corner
whatever the sides beside it hold, and where no tile matches takes any tile of the cell's terrain by hash(seed, cell)
instead of refusing. It checks no label count and keeps a tile no cell could take. `check` with `timing: true` answers
`timing.rank_ms` and nothing about the expansion. `tiles.transitions` with `sides` writes rows of `{name, pair, mask,
terrain}` with no labels, its full mask of terrain b.

So two tests pass at the base, as guards of behaviour that must not change (design: Proven on the base): AC2's two
fixtures (grass is last in precedence there, and each cell's fallback has one tile to take) and AC6's unlabelled
floor (the fallback picks by hash(seed, cell)). AC1's first test passes its `sides` and `corners` clauses at the base,
which reads those orders already, and fails on `corners_and_sides`; its twin is what holds the order. Every other test
fails at the base, each twin with `bad_input`, and AC8's hex test reads `INCONCLUSIVE:` off a reference Mac at rest.
`BASE-FAILURE.txt` is that run.

## Run them

```sh
npm ci   # once, if node_modules is missing
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/2385 --testTimeout=600000 --no-file-parallelism
```

Each file builds `deep-canvas-render` once in `beforeAll` through `../536/helpers.ts` `useRender` (`cargo build
--locked --bin deep-canvas-render`, honouring `CARGO_TARGET_DIR`; no cargo is `BLOCKED:`, never a pass) and copies it
to a temporary folder. `lane.json` runs the folder alone (`binary`) and names `ac8-budget.test.ts` as its timed and
slow file. Node built-ins, vitest, `../467/helpers.ts`, `../536/helpers.ts`, `../195/jobs/fixtures.ts` and
`scripts/benchmark.mjs`, all read only; no process is started but `cargo`, `deep-canvas-render`, `git`, `tar` and the
asset-tools job scripts, each waited for, none stopped by name or port.

## The surface under test

**No new binary or call.** Every criterion but the seventh is entered through `deep-canvas-render check {doc, look,
store, planted?, timing?}`, one JSON line in and out, as #536's suite drives it; the seventh runs the asset-tools job
scripts as #195's suite does. What's new is behaviour of those calls, one answer field (`timing.expand_ms`), the `labels`
field of a square `tiles.transitions` row and five planted names. **Every reading below that the issue or the design
doesn't give is this job's choice, the smallest the criteria need; the implementer builds exactly these, or a dispute
goes to a blind redraft.**

### Documents

#373's envelope (`{format: 1, id, profile: "figure", title, description, size, budget: {class: "figure"}, layers:
{main}, items}`), as #536's suite writes it, with one `tiles.terrain@1` item `floor`:

| Field | As written |
|---|---|
| square recipe | `{atlas: {asset, cell: [16, 16], padding: 1}, grid: {shape: "square", cell: [16, 16]}, tiles: [{tile, terrain, labels?}], cells: [[cx, cy, terrain]], rules, precedence?, seed: 2385}` |
| atlas | a PNG of 16 × 16 px cells, 16 to a row, at least one cell per listed tile, stored in `store` by its SHA-256 |
| a plain tile | `labels` written out, every entry its own terrain (AC6's floor alone gives none) |
| hex recipe (AC8) | `grid: {shape: "hex", cell: [16, 14], hex: {orient: "pointy", offset: "odd"}}`, `tiles: [{tile, terrain, edges}]`, `rules: "edges_6"` |

### What `check` must answer

- **The choice**: `expansions[].derived`, the `marks@1` set with `cx`, `cy` and `tile` columns (../467/helpers.ts
  `tilesOf`).
- **A refusal**: `ok: false` and an error issue (`severity: "error"`) that names the recipe: its `ids` hold `floor` or
  its `path` is `items/floor` or under it. What else it names is read from its own fields (all but `what`, `fix`,
  `check` and `close`, never its prose):
  - a cell: the array `[cx, cy]` anywhere in them, or a `path` of `items/floor/params/cells/<i>`, its entry;
  - the labels it wanted: one array equal to them in label order;
  - its terrain: a field `terrain` whose value is that terrain;
  - a tile: a `path` of `items/floor/params/tiles/<i>` (its place in the list) or under it, or a field `tile` whose
    value is its atlas tile;
  - a count: that number among the numbers in them;
  - a terrain a tile names: that word standing whole in them.
  The smallest form, suggested: `actual: {cell, terrain, labels}` on `path: items/floor/params/cells`, as the hex
  refusal answers at the base. A code is asserted only where a criterion names one (AC3: `ref_unresolved`).
- **The expansion's time**: with `timing: true`, `timing.expand_ms.<instance id>` (here `timing.expand_ms.floor`): the
  milliseconds the instance's expansion took, run on one thread.

### Planted programs

Each is reached only as `check`'s `"planted"` field; any other value there stays `bad_input`, as the base answers an
unknown one. Everything the row doesn't name is honest. `twins.json` maps each criterion's ID to its twin.

| Name | The wrong program | Criterion |
|---|---|---|
| `terrain_labels_counterclockwise` | Square rules read a tile's `labels` counterclockwise on screen from the right: `sides` [right, above, left, below]; `corners` [upper right, upper left, lower left, lower right]; `corners_and_sides` [right, upper right, above, upper left, left, lower left, below, lower right] | AC1 |
| `terrain_square_no_precedence` | On a square grid every side or corner with a neighbour takes the neighbour's terrain, whatever `precedence` says (the corner rule, refusals and the pick unchanged) | AC2 |
| `terrain_square_any_tile` | Where no tile fits a square cell, it takes a tile of the cell's terrain by hash(seed, cell) instead of refusing | AC3 |
| `terrain_square_every_corner` | Under `corners_and_sides` a corner takes the neighbour's terrain wherever it comes before the cell's own, whatever the sides beside it take | AC5 |
| `terrain_square_keeps_unreachable_tile` | A tile whose labels name a terrain `precedence` doesn't put before its own is kept, not refused | AC6 |

## Criteria to tests

IDs are `scripts/proof-change.mjs`'s: `#2385.` + the first 8 hex digits of SHA-256 of the criterion's text, trimmed,
white space collapsed. Each test's title starts `AC<n> #2385.<id>`. Test count: 3 + 2 + 2 + 1 + 2 + 3 + 2 + 2 = 17.

| ID | File (tests) | What it asserts |
|---|---|---|
| AC1 `#2385.e886dcf6` | `ac1-label-order.test.ts` (3) | (1) Under `sides` and `corners_and_sides` on the side-named fixture, and `corners` and `corners_and_sides` on the corner-named one, the center (1, 1) takes the grass tile whose labels run clockwise from above ([above, right, below, left]; [upper_right, lower_right, lower_left, upper_left]; [above, grass, right, grass, below, grass, left, grass]; [grass, upper_right, grass, lower_right, grass, lower_left, grass, upper_left]), never the listed tile with the same labels counterclockwise from the right, and every cell a tile of its terrain with the labels it wants. (2) Twin: the center takes the counterclockwise tile and the comparison fails naming `cell (1, 1)`. (3) The side-named fixture under `sides` with a grass tile of 5 labels first in the list (atlas tile 14): refused, an error naming the tile and 5. |
| AC2 `#2385.e0c7adad` | `ac2-precedence.test.ts` (2) | (1) The first fixture: all 64 grass cells take tile 2, all 64 water cells tile 1; the second: all water cells tile 2, all grass cells tile 0. (2) Twin on the first fixture: refused, an error naming cell (1, 0) and [water, water, water, grass]. |
| AC3 `#2385.496842dd` | `ac3-no-fit.test.ts` (2) | (1) Each fixture refused with a `ref_unresolved` error naming cell (0, 0), terrain grass and [grass, water, grass, grass]. (2) Twin: both pass, (0, 0) on a grass tile. |
| AC4 `#2385.e4cda72a` | `ac4-three-terrains.test.ts` (1) | Refused, naming cell (1, 0) and [grass, sand, grass, water]; with tile 5 of those labels added it passes and all 64 grass cells take tile 5. |
| AC5 `#2385.19556b95` | `ac5-corners.test.ts` (2) | (1) The 47 tiles and the pond field: each of the 28 grass cells takes the tile the criterion names, plain for the other 18. (2) Twin: refused, an error naming cell (2, 1). |
| AC6 `#2385.c207c065` | `ac6-plain-tiles.test.ts` (3) | (1) The unlabelled floor passes over more than one of its four tiles, and with (6, 2), (−1, 0) or (3, 5) written first every one of the 30 cells keeps its tile. (2) The grass and stone field passes with each cell on its terrain's plain tile; with grass [stone, grass, grass, grass] added it is refused, an error naming tile 2 and stone. (3) Twin: the field with that tile passes, each cell on its plain tile. |
| AC7 `#2385.7c39e356` | `ac7-transitions.test.ts` (2) | (1) `tiles.transitions` for [grass, water] with `sides` writes 16 rows, each terrain grass with four labels; each label is the class whose base pixel the tile shows an eighth of the way in from that side's midpoint; the job's own output checks pass. (2) Those 16 tiles and the water base tile, packed by `atlas.pack`, on the second criterion's first fixture with precedence [water, grass]: every grass cell takes the job's grass tile with [grass, water, grass, grass], every water cell the water base tile. |
| AC8 `#2385.d81cc81d` | `ac8-budget.test.ts` (2, timed) | (1) The 256 × 256 square map under `corners_and_sides`: `timing.expand_ms.floor` against 50 ms. (2) The 256 × 256 hex map's whole `check` against the merge base's. Both below. |

## The budgets

Criterion 8 is a timing criterion, best effort under load (AGENTS.md, Delivery). Each test takes one reading on the
debug build the suite builds (deep-canvas-marks builds at opt-level 3 there, as #160's budgets are read), checks that
the map passes with all 65,536 cells on a tile, prints the reading with the load, and asks `judgeLimit` whether this
machine can judge a timing: a reference Mac on mains power, Low Power Mode off, thermal state nominal, at least one
core idle over that reading. Where it can't, the test fails `INCONCLUSIVE:` with the reading, never PASS. Where it can:

- **Square, 50 ms on one core**: five more readings of `timing.expand_ms.floor`, each with the cores idle over it,
  judged by `judgeLimit` against 50: PASS passes, FAIL fails, anything else is `INCONCLUSIVE:`.
- **Hex, gains no time against the merge base**: the merge base is `git merge-base HEAD origin/main`, exported with
  `git archive` into `<target>/acceptance-2385-base/src-<sha12>` and built (debug) with its own target folder beside
  it. The base reports no expansion time, so each side is timed as the wall time of one `check` process on the same
  hex document, whose only item is the recipe: one of each first (the base must pass it too), then five of each,
  alternated. `judgeLimit` judges this build's five against the base's slowest: PASS when all five are within it, FAIL
  when all five are over it by more than its margin (the larger of 5% and the runs' spread), else `INCONCLUSIVE:`.

The maps: 64 lakes on a 256 × 256 grid, one in each 32 × 32 block, a seeded centre within 4 cells of the block's and a
radius of 4 to 9 cells, water inside it, sand within 2.5 cells beyond, grass elsewhere, so grass never meets water.
Precedence [water, sand, grass]. The tiles are one per distinct (terrain, labels) the map's cells want, the plain ones
in three variants each, so the pick among equal candidates runs. Both maps' tile lists are computed by the rules the
Scope states and the base's hex neighbours (E, NE, NW, W, SW, SE).

## Readings where the issue leaves a choice

- **A square tile's labels** are its `labels` field, in the orders the Scope states. A plain tile writes its labels out
  (all its own terrain); only AC6's floor gives none.
- **AC1's "3 × 3 fixture"** has nine cells. The side-named fixture has `above` at (1, 0), `right` at (2, 1), `below` at
  (1, 2), `left` at (0, 1) and grass elsewhere, precedence [above, right, below, left, grass]; the corner-named one has
  `upper_right` at (2, 0), `lower_right` at (2, 2), `lower_left` at (0, 2), `upper_left` at (0, 0) and grass
  elsewhere, precedence [upper_right, lower_right, lower_left, upper_left, grass]. `sides` runs on the first, `corners`
  on the second, `corners_and_sides` on both. **"Listing a tile for every cell"**: one tile per distinct (terrain,
  labels) any cell wants, by the Scope's rules or by the planted reading (so the twin's expansion is answered, not
  refused); the counterclockwise tile is the center's planted set. Every cell must take a tile with the labels the
  Scope gives it. **"A tile with 5 labels is refused, naming the tile and the count"** (README: What `check` must
  answer) runs on the side-named fixture under `sides`, the tile first in the list.
- **AC2**: tiles 0 plain grass, 1 plain water, 2 the transition tile. **"Both cells at a border want the other's
  terrain"** is the twin above; it keeps the refusal of a cell no tile fits.
- **AC3**: the grass tile with sand to its right is tile 2 in place of the third. **"So is the fixture with the third
  tile's labels written [water, grass, grass, grass]"** is the first fixture as AC2 writes it, precedence [water,
  grass], that tile's labels changed.
- **AC4** runs under `sides`; tiles 0 to 2 plain grass, water and sand, 3 grass [grass, grass, grass, water], 4 grass
  [grass, sand, grass, grass], 5 the one added.
- **AC5's 47 tiles** are the label sets in which water stands at a corner only between two grass sides, in ascending
  order of the mask whose bit i is set where label i is water, atlas tiles 0 to 46; the plain water tile is 47. The
  field is written row by row.
- **AC6**: the floor runs under `corners_and_sides` with `precedence` left out, its tiles 0 to 3; each added cell is
  written first, one at a time, so a pick by written order would move the others. **"A field of grass and stone"** is
  6 × 5, stone on rows 0 and 1 and grass on rows 2 to 4, under `sides` with `precedence` left out, tiles 0 plain grass
  and 1 plain stone; the third tile is tile 2, grass [stone, grass, grass, grass].
- **AC7**: a square row of `tiles.transitions` gives its labels as `labels` (the recipe's field), so `{terrain, labels}`
  drop into a recipe; for a pair [a, b] its 16 `sides` tiles are all terrain a, the full mask's too. The bases are
  #195's 16 × 16 grass and water fixtures (`basePng`, seeds 23851 and 23852), seed 2385, palette from their colours.
  **"The class whose base tile fills that side's midpoint"** is read as `tiles.transitions.edges` reads a hex edge:
  the pixel an eighth of the way from the side's midpoint toward the centre equals that class's base pixel there.
  **"By the job's own fixture"**: the job's output checks, run on the same output, pass too. **"The water base tile"**
  is the water base PNG packed beside the 16 under the name `water`, labelled [water × 4]; the atlas is `atlas.pack`'s,
  read with margin [1, 1] and separation [2, 2] as #195's suite reads it.
- **AC8**: README: The budgets.

## Not asserted, because no criterion says so

The implementer owes these a mapping or a note (AGENTS.md: review requirement → change → proof): a label count other
than 5 under `sides`, or any wrong count under `corners` and `corners_and_sides`; a no-labels tile under precedence;
`tiles.transitions` labels under `corners_and_sides`; `tiles.lib@1`'s agreement with the recipe (`tiles.agree`, #934);
the hash's spread over equal candidates beyond "more than one".
