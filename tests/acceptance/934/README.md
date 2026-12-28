# Acceptance tests for #934: tiles.lib@1, run-time autotiling that agrees with the recipe (criteria 1 to 5)

Written first, blind, from issue #934 (`gh issue view 934 --repo windoliver/deepbuild`: its opening paragraph, Scope,
five acceptance criteria, Proof and Oracle lines and Depends on; it has no comments), the design sections it links and
the base commit `850a2d2bf1` ("Merge pull request #5343 …"), by a job that never saw an implementation; none existed,
and no other branch, worktree, pull request, plan or session was read. The implementing agent doesn't edit these files
(AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

## What was read

- The issue, whole. Its spellings are kept: the pack `tileslib@1`, the interface `tiles.lib@1`, its exports `retile`
  and `fill`, the reference library `tiles.masks`, the check `tiles.agree`, the arrays `tile` and `flip`, `grid.size`,
  the rules `sides`, `corners`, `corners_and_sides` and `edges_6` with `precedence`, hash(seed, cell key).
- `node scripts/design-section.mjs --issue 934 --all`: Library interfaces (technical-design); Mark set: atlas tiles; Mark
  set: hex grid; Mark set: logic columns; Pack: pixel@1 drawing on a grid; Logic: library interfaces with its As built
  sections (#1255, #1181, #3604, #939, #945). AGENTS.md.
- At the base, for surfaces only: `tests/acceptance/953/` (README, helpers, programs, tests), `1255/` (README: the
  surface, kind rules, twins, lane.json), `547/` (README, helpers, programs: ranges, checkpoints, seeks), `532/` (README:
  seeks and step hashes), `535/` (helpers, fixtures, the taste test, TASTE.json), `536/` (helpers, the terrain test, the
  taste test), `467/` and `1653/` helpers, `190/` and `416/interfaces/` helpers and `wat.ts`, `959/` (taste test,
  lane.json); `crates/deep-canvas-marks/src/terrain.rs` and `pixel.rs` (`canonical`), `packs/pixel-1.0.0/pack.json`
  (`rules`), `packs/circuit-2.0.0/pack.json` (an interface's `rules`, `twins` and `plants`), `crates/deep-logic/src/`
  (`lib.rs`: calls, bake, seeks; `judge.rs`; `interfaces.rs`: fixture failures, planted check, kit; `bake.rs`: ranges and
  step records; `world.rs` and `world/world_impl.rs`: checkpoints and step hashes), `scripts/proof-change.mjs`
  (`criterionId`), `scripts/lease`.

## What the base does

At the base `first_party` lists no pack `tileslib` and nothing names `tiles.lib@1`; a logic item's `tiles` field is
unknown and `judge` has no `tiles.agree`. The terrain recipe `tiles.terrain@1` expands at check as #467 and #536 built
it, and every fixture of this suite expands under it (the base run reaches the recipe first where a test can, then
stops at the missing pack: BASE-FAILURE.txt).

## Run them

```sh
npm ci                                                   # once, in a fresh worktree
NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 PATH=/opt/homebrew/opt/rustup/bin:$PATH \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/934 --testTimeout=600000 --no-file-parallelism
npx tsc -p tests/acceptance/934/tsconfig.json
rm -rf tests/acceptance/934/node_modules                 # vitest's cache
```

What a run builds, honoring `CARGO_TARGET_DIR`: `deep-logic` (#190's `logicBin`), `deep-canvas-render` (#536's
`useRender`, BLOCKED without cargo), #416's assembler (`../416/interfaces/wat.ts`) and, for `ac5-taste.test.ts`,
`deep-show` (#535's `binOf('full')`, built inside the test once its documents are made). `lane.json` runs the folder
alone. Each test passes #190's 90-minute timeout. Nothing needs Docker, Chrome or a GPU.

## The surface

The issue names the pack, the interface, its two exports by what they read and write, the reference library, the
check and what it compares, but no WebAssembly signature, memory, encoding, document key, call or reply. **Every
signature, layout, encoding, key, call field, reply field and planted name below is this job's invention**: the
smallest the criteria need, in the design's spellings where it has them, after #1255's and #1181's interfaces. The
implementer builds exactly these, or a dispute goes to a blind redraft. `deep-logic`'s calls stay as #190's, #416's,
#531's, #532's, #547's and #1255's READMEs define them.

### The pack, the interface and the reference library

`{"call": "first_party"}` lists a first-party pack named **`tileslib`**, version 1.x, `origin: "first_party"`, its
objects and fixtures among the reply's `assets`. Its `interfaces` hold **`tiles.lib@1`** (#416's entry: `exports`,
`fixtures`, `planted`, `digest`) with:

- `exports`, exactly: `{"name": "fill", "params": ["i32"], "results": []}` and `{"name": "retile", "params": ["i32",
  "i32", "i32"], "results": []}`;
- `"rules": {"tiles.agree": {}}`, the check as the interface's kind rule, read by `judge` as #1255's rules are;
- **`"plants": {"ignores_diagonals": <sha>, "edited_cell_only": <sha>, "counter_variants": <sha>}`**, each one of its
  `planted` libraries (README: Planted twins), as circuit@2's entry names its plants;
- `fixtures`, worked from the recipe's expansion, never from a library (the issue's Scope), the **first** of them the
  5 × 5 grid of criterion 3 (below).

Its `libs` hold the reference library **`tiles.masks@<version>`** (the tests take the entry whose name starts with
`tiles.masks@`), `implements: ["tiles.lib@1"]`. A program imports the exports as `lib:tiles.lib@1.fill` and
`.retile` and links `tiles.masks@<version>` by name and hash; a library linked by its own name `<name>@1` is imported
as `lib:<name>` (#190).

### A logic item's `tiles`

```text
LogicParams gain "tiles": {
  "grid":       {"shape": "square" | "hex", "size": [cols, rows], "hex"?: {"orient", "offset"}},
  "rules":      "sides" | "corners" | "corners_and_sides" | "edges_6",
  "precedence"?: [terrain],                       (edges_6 only)
  "seed":       number,
  "terrains":   [terrain],                        (a terrain value v names terrains[v])
  "tiles":      [{"tile", "terrain", "labels": [terrain]}]   (square)  |  [{"tile", "terrain", "edges": [terrain] × 6}] (hex)
}
```

- The recipe's own fields (`rules`, `precedence`, `seed`, `tiles` with `labels` or `edges` in the rule's neighbour
  order) and Mark set: logic columns' `grid.size`; `terrains` is mine: **a terrain value is an i32 index into
  `terrains`**. Cell i sits at (i mod cols, ⌊i ÷ cols⌋), its key (cx, cy).
- The item writes **`terrain`, `tile` and `flip`, each `i32` × cols × rows**, by those names; tiles.agree reads them.
- **The check builds the item's asset 0 from `tiles`**, copied after its u32 length to `assets_at` ahead of the assets
  the item names, as #981's lane graph and #1255's table are. Its bytes, and how they hold pixel@1's mask tables by
  hash, are the check's and the library's to agree on; no test reads them.

### The exports

`t` is the address of a header in the caller's memory: the program writes its first 16 bytes before its first call and
never changes them; the 65,536 bytes from `t` are the library's own past those 16, zero before its first call, and a
library keeps no state anywhere else (#190). Little-endian u32: `+0` the address of asset 0's bytes, `+4` the terrain
array's, `+8` the tile array's, `+12` the flip array's.

| Export | Does |
|---|---|
| `fill(t)` | writes `tile` and `flip` for every cell from the terrain array, as the recipe expands that terrain |
| `retile(t, cells, n)` | `cells` is the address of n i32 cell indices, the cells whose terrain the step changed, each once; writes `tile` and `flip` for each of them and its neighbours (the 3 × 3 block on a square grid, the cell and its six neighbours on a hex grid) and no other cell, so every cell's tile and flip are again the recipe's |

"As the recipe expands it" is the recipe as the build has it, read over the terrain array: every cell is a recipe cell
`[cx, cy, terrains[terrain[i]]]`, and the recipe's choice among equal candidates is its hash(seed, cell key). Its flip
is 0 for a cell whose expanded set has no `flip` column (as built, none has).

### `tiles.agree`

`{"call": "judge", "piece", "track", "steps"}` (#981's, #1255's) runs the piece as a bake does and, for each logic item
with `tiles`, answers `items.<id>.rules["tiles.agree"]`:

```text
{"verdict": "PASS" | "FAIL", "checkpoints": [c], "fails": [Fail]}
Fail = {"checkpoint": c, "step": c − 1, "cell": [cx, cy], "count": n,
        "library": {"tile", "flip"}, "recipe": {"tile", "flip"}}
```

- `checkpoints`: every checkpoint c ≥ 1 the run takes (`checkpoint.every`), ascending. At each it expands the recipe
  over the item's `terrain` as step c − 1 left it and compares `tile` and `flip` cell for cell. It reads arrays, never
  a picture.
- `fails`: one for each checkpoint where any cell differs, ascending: the first such cell by index (row y × cols + x),
  `count` the cells that differ there, the library's and the recipe's tile and flip at it. PASS with none.

### What the tests' own program does

`helpers.ts`'s `driver` is an ordinary logic program, a relocatable object importing `fill` and `retile` from
`lib:tiles.lib@1` (or a library's own name): memory 64 pages, `reads_at` 0, `writes_at` 65,536, the header at
131,072, its cursor at 196,608, the changed cells at 196,624, `assets_at` 262,144. Its one asset is a script (i32
words: the cell count, each cell's initial terrain, then for each step its edit count and the edits, an edit being
cell × 4 + terrain). `init` copies the initial terrain, writes the header and calls `fill`; each step applies its edits
to `terrain` and calls `retile` once with the cells it changed. Items: `budget.fuel` 10,000,000, `checkpoint.every`
60 (1 for the one-edit and 5 × 5 grids), seed 934. The track of edits is this script: the edits are the logic's own, as
a level breaking apart is, so the bakes take an empty input track.

## Fixtures

All worked from the recipe and first principles (`helpers.ts`), terrains `water`, `sand`, `grass` (values 0, 1, 2):

- **Square tile sets** as pixel@1's transitions name them, by pair and mask: for each terrain A, its plain tile (all
  labels A; grass in 4 variants) and, for each other terrain B and each mask of pixel@1's table for the rule but 0
  (`sides` 16, `corners_and_sides` 47, read from `packs/pixel-1.0.0/pack.json`), the tile whose label i is B where bit
  i is set, A elsewhere, bit order the rule's label order (N, NE, E, SE, S, SW, W, NW). A neighbourhood no tile's
  labels match takes the recipe's own fallback, whatever the build's recipe does there.
- **The hex tile set** under precedence [water, sand, grass]: for each terrain T every labelling whose edges are T or a
  terrain before T (1 water, 64 sand, 729 grass, plain grass in 4 variants), so no cell is refused.
- **The 64 × 64 grids**: seeded bands of water, sand and grass (14 bumps, 30 % water, 25 % sand), the 5 × 5 around (10,
  20) grass. **The 32 × 32 hex grid**, pointy, offset odd, the same way. **The track**: 1,000 edits of 1,000 distinct
  cells, each to a seeded other terrain, over 600 steps (400 of two edits, 200 of one), seed 941; distinct cells, so
  the reversed track ends in the same terrain.
- **The 5 × 5 grid**: terrains `grass`, `water`, every cell grass, step 0 edits (2, 2) to water; its tiles are the
  grass/water pair under the 47 masks, one plain tile each.
- An atlas PNG (8 px cells, 32 a row) draws each tile's terrain with its other-terrain labels as border patches.

## Criteria to tests

IDs are `scripts/proof-change.mjs`'s. Each test's name starts with its criterion's ID.

| ID | File (tests) | What it asserts, and the wrong program each fails on |
|---|---|---|
| 1 `#934.1989be19` | `ac1-agree.test.ts` (2) | On each 64 × 64 grid (`sides`, `corners_and_sides`) and the 32 × 32 hex grid (`edges_6`), the reference library's `tile` and `flip` at checkpoints 60, 120, …, 600 equal the recipe's expansion (`deep-canvas-render check`) over the terrain as step c − 1 left it, cell for cell, and `judge` answers tiles.agree PASS on exactly those 10 checkpoints. The reference links through tiles.lib@1 with every fixture PASS. #536 and #547 are on the base, so the hex clause is tested, never INCONCLUSIVE. Fails: the base, a library off the recipe's rules or its hash, a check that reads no checkpoint |
| 2 `#934.7ff981be` | `ac2-block.test.ts` (3) | The one edit at (10, 20) (grass to water) at step 1: the cells whose tile or flip differ between steps 0 and 1 hold 1,290 and lie in rows 1,225–1,227, 1,289–1,291, 1,353–1,355, and every changed range the bake hands over for `tile` at step 1 lies in them. On the hex grid, one edit at (10, 11) changes the cell and at most its six neighbours, 7 cells. `edited_cell_only` (from the pack's plants) fails tiles.agree, its first fail at checkpoint 2, step 1, at the first neighbour by index whose recipe tile the edit changes, naming the stale tile and the recipe's; the reference passes on the same piece. Fails: a library that rewrites a cell outside the block, or retiles only the edited cell |
| 3 `#934.89646ef2` | `ac3-diagonals.test.ts` (2) | The reference gives (1, 1), (3, 1), (1, 3) and (3, 3) the tiles whose SE, SW, NE and NW corners are water (first principles, and the recipe's) and tiles.agree passes. `ignores_diagonals` gives (1, 1) the full grass tile, fails tiles.agree naming checkpoint 1, step 0, (1, 1) and both tiles, and, linked as `planted_tiles@1` claiming tiles.lib@1, is `link_refused` naming tiles.lib@1, its first fixture (the 5 × 5 grid under corners_and_sides), array `tile`, index 6, the fixture's full grass tile against its SE-corner tile. Fails: a library that ignores corners |
| 4 `#934.5b086e09` | `ac4-order.test.ts` (2) | With 4 plain grass variants, the 1,000 edits reversed end in the `tile` and `flip` arrays the edits in order give; a seek to each checkpoint 0, 60, …, 540 restores it and gives the straight run's step hashes (which hash the arrays) through the next checkpoint and its full-state hash. `counter_variants` ends in other tiles reversed and fails tiles.agree, its first fail the first checkpoint and cell where its arrays differ from the recipe's. Fails: variants from a counter or anything but the hash, a seek that differs from playing |
| 5 `#934.c015666a` | `ac5-taste.test.ts` (1) | `deep-show run` presents the 64 × 64 `corners_and_sides` grid (an atlas tile set whose `tile` and `flip` read the item's arrays, linked to the reference library) and the 5 × 5 grid; `eval` at step 600 and at step 10 (each a time `step ÷ 60` s), and 30 frames from step 0, give `grid-64-after-edits.png`, `grass-5-water.png` and `grid-64-retiling.apng` in `docs/evidence/934/`, hashes printed. TASTE.json: none or a call on other pictures is INCONCLUSIVE, `looks_wrong` fails, `looks_right` on exactly these passes. It judges no picture |

Test count: 2 + 3 + 2 + 2 + 1 = 10.

## Planted twins

Each is one of tiles.lib@1's `planted` libraries, named in its entry's `plants`, the reference library with one change
and nothing else different; each must also fail one of the interface's fixtures (#416's rule). The tests link each by
its own name, `tiles_<plant>@1`, from a pack `tilesplants@1.0.0` of their own (origin installed) with a fixture of its
own any tiles.lib@1 library passes: a 3 × 3 grass grid under `sides` with one tile, `tile` and `flip` all 0 at step 0.

| Plant | Criterion | The wrong library |
|---|---|---|
| `edited_cell_only` | 2 | `retile` writes tile and flip of the cells in `cells` alone, none of their neighbours |
| `ignores_diagonals` | 3 | under `corners_and_sides` reads every corner neighbour as the cell's own terrain, in `fill` and `retile` |
| `counter_variants` | 4 | among n > 1 equal candidates takes candidate c mod n, c a u32 counter in its state that each such pick adds 1 to (`fill` picking in index order), in place of hash(seed, cell key) |

## Readings where the issue leaves a choice

- **"The recipe's expansion"** is the build's `tiles.terrain@1` through `deep-canvas-render check`, one document a
  terrain, so the tests hold the library to the recipe whatever the recipe does with a neighbourhood no tile's labels
  match (as built, a square cell falls back to a hash-picked tile of its terrain). "pixel@1 keeps the mask tables … so
  the recipe and the library use one table": if the change makes the recipe read the tables, these tests follow it.
- **"A 600-step track of 1,000 seeded one-cell edits"**: the edit list per step, carried in the driver's script; one
  edit is one cell set to another terrain. The edits touch 1,000 distinct cells, so the reversed order ends in the same
  terrain, which "end in equal tile arrays" needs.
- **"All 10 checkpoints"**: `checkpoint.every` 60 over 600 steps takes checkpoints 0, 60, …, 600; the 10 after edits
  are 60 to 600. Checkpoint 0 holds only `fill`'s work, which checkpoint 60 holds too.
- **"Changed row ranges"**: #547's bake `ranges` `{step, array, start, end, values}`, end exclusive (one value a row).
- **"Writes only cells of its 3 × 3 block"** and **"writes at most 7 cells"**: as the criterion reads them, the cells
  whose tile or flip differ before and after the step, and the bake's ranges.
- **"A seek from each checkpoint gives the arrays a straight run gives"**: #532's seek to a checkpoint c below the last;
  its step hashes cover the item's arrays (`world.rs`'s step hash), so equal hashes are equal arrays.
- **"Naming the first such neighbor and the step"**, **"naming (1, 1)"**, **"naming the first cell"**: `fails[0]`.
- **"The interface's fixture"** in criterion 3: tiles.lib@1's first fixture, which holds one full grass tile.
- **"Square grids under each rule set"** (Scope's fixtures): the interface's, not these tests'; `corners` is in no
  criterion and these tests never use it.
- **"Shown to you … with a recording of edits retiling the grid"**: 30 frames from step 0, one or two edits each.
  "Attached to the PR and shown to you in the session" is the implementing agent's; no test can see it.

## The taste call

`TASTE.json` beside this file, as #535's and #536's: `{"issue": 934, "criterion": "#934.c015666a", "verdict":
"looks_right" | "looks_wrong", "who", "when" (ISO 8601), "screenshots": {<name>: <sha256>}, "note"?, "maker"}`.

## Not covered, because no criterion reaches it

`deep_kinds`' listing of the interface, its library and tiles.agree (Scope, no criterion); the `corners` rule; tiles
that span cells, heights, 3D tiles, atlases whose labels change (not in this task); the asset 0 table's bytes and how
it reads pixel@1's tables by hash; the interface's fixtures other than the first; the kind kit (`twins`), which the
issue doesn't ask for.
