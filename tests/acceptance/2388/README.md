# Acceptance tests for #2388: tile map cells in every stored form and layout

Written first, blind, by a job that never saw an implementation of #2388, a diff of one, a pull request, or another
worktree, branch or stash. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a
blind redraft of this job.

## What was read

- Issue #2388 as saved for the job: its opening, Scope, eight acceptance criteria, Proof and Depends on.
- `node scripts/design-section.mjs --issue 2388`: Asset job: imports (with its "As built (#515)" paragraph), Mark set:
  atlas tiles, Mark set: hex grid, Media asset.
- The surface brief the job was handed (the job, the fragment's sets, the receipt, the planted importers).
- At base commit `c228d141b`, for surfaces and the world only: `tests/acceptance/515-redraft/` (its world, plants,
  fixtures and budget test, copied here, never imported), `tests/acceptance/2386/` (`draw` and `anchor`),
  `packages/jobs/import/README.md`, `packages/jobs/import/deepbuild.json` and `packages/jobs/import/index.ts` (the
  registered descriptor's `run: {dir, entry}`), `crates/deep-canvas-marks/src/data.rs` and `atlas.rs` (how a column
  and `frame_rate` are written). No file under `packages/jobs/import/tilemap/` was read.

Every expected value comes from the issue's numbers and the design's formulas, never from a receipt.

## Files

| File | Criterion | Tests |
|---|---|---|
| `ac1-forms.test.ts` | `#2388.9b7c0a82`: six stored forms, one hash; `lz4` refused naming it, nothing written; planted `base64_high_byte_first` | 2 |
| `ac2-order.test.ts` | `#2388.a07071a1`: two tile set orders, one table and atlas hash; the color key at alpha 0 and in `converted`; planted `keeps_file_numbers` | 2 |
| `ac3-chunks.test.ts` | `#2388.cba06554`: chunks at (−16, −16) and (0, 0), the cell (−1, −1) kept; planted `moves_corner_to_origin` | 2 |
| `ac4-stagger.test.ts` | `#2388.f696d032`: staggered isometric, odd and even rows; planted `reads_stagger_as_square` | 3 |
| `ac5-hex.test.ts` | `#2388.4478e2d5`: pointy and flat hex grids, cells and centers; a 120° turn and a skewed map refused; planted `swaps_stagger_axis` | 3 |
| `ac6-tall.test.ts` | `#2388.d510d99f`: `draw` and `anchor` on tall tiles, each box where the file draws it; two tall sizes in a layer refused; planted `leaves_draw_out` | 3 |
| `ac7-animation.test.ts` | `#2388.53497fc1`: 8 cells at 10 a second, the frame at four times; 1,000 cells refused; planted `mean_frame_time` | 3 |
| `ac8-budget.test.ts` | `#2388.d4d3609f`: each fixture under 5 s judged once with its load; the perf lane's no-import task | 2 |
| `helpers.ts` | the world (hub, deep mcp, cli socket), the import, readers of tables, sets, centers, boxes and the atlas, the plants, the judge | |
| `fixtures.ts` | every fixture map and tile set PNG; `node tests/acceptance/2388/fixtures.ts <folder>` writes them and prints their hashes | |
| `plant/` | the planted importers' entry (`plant.mjs.fixture`) and plug-in (`index.ts.fixture`) | |
| `twins.json`, `lane.json`, `tsconfig.json` | each criterion's ID to its plants; the folder runs alone; the typecheck | |
| `BASE-FAILURE.txt` | the suite run once at the base | |

## Run them

```sh
npm ci                                   # once, if node_modules is missing
npm run build --workspaces               # the hub runs packages/cli/dist/main.js
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 sh scripts/lease cargo build --locked -j 6 -p deep-hook --bin deep-hook
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 sh scripts/lease cargo build --locked -j 6 -p deep-evidence
NO_COLOR=1 node scripts/throttle.mjs test --wait 180 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/2388 --no-file-parallelism --testTimeout=600000 --hookTimeout=180000
node node_modules/typescript/bin/tsc -p tests/acceptance/2388/tsconfig.json
```

## Safety

The hub won't run without the debug `deep-hook` and `deep-evidence` (`target/debug`); no other binary is used, as every criterion reads
the job's outputs. Each file starts its own hub in a temp home under `/tmp/dh2388-*`, deletes it after, and stops every process it started
by its PID. Node built-ins and vitest only: no network, no model, no GPU, no app. The folder runs alone (`lane.json`):
its files start real hubs, install plug-ins and run job tools; `ac8-budget.test.ts` is timed. Nothing missing passes: a
hub that doesn't start or a plug-in that doesn't install fails with `BLOCKED:`; a timing off a fit reference Mac fails
with `INCONCLUSIVE:`.

## The surface under test

As the brief and #515: kind `import` from `packages/jobs/import`, one listed tool matching
`^tilemap[a-z0-9_-]*@\d+\.\d+\.\d+$` (its version not pinned). A run gives the map as `file`, each tile set PNG as an
`image` input, and params `{from: "tilemap", images: {<source> → <sha256>}}`. Outputs are read by hash from the evidence
store:

- `tables`: JSON, layer name → that layer's CSV text, header `cx,cy,cell` first; `cell` an i32, low 28 bits the tile's
  number (0 empty), bits 31, 30, 29 and 28 h, v, diagonal and hex turn.
- `fragment`: `items` → `marks@1` sets, each named after its layer, with `params.grid`, `params.atlas` (`asset`, `cell`,
  `margin`, `separation`, `draw?`, `anchor?`) and `params.columns` (`cx`, `cy`, `tile`, `flip`, and `frames` and
  `frame_rate` on an animated set; typed base64, a `str` array, or `const`).
- `atlas`: a PNG; a set's atlas is its `atlas.asset`, resolved through the fragment's `assets` to a SHA-256 where it is
  an id there.
- `report.converted`: a list.
- A refusal: `{status: "refused" | "failed", reason}`, no outputs, and the evidence store holds the same files after.

Centers are the design's formulas from a set's `grid` and a row's `cx, cy` (square `(cx·w, cy·h)`, isometric and hex as
Mark set: atlas tiles and Mark set: hex grid write them); a row's box is `draw` (or the grid's cell) placed with its
`anchor` (or [0.5, 0.5]) on that center. "Where the file draws it" is the tile's box from the bottom left of its
cell's bounding box, moved by the tile set's offset.

## Choices where the brief left room

The least each criterion needs:

- Criterion 1's six forms are six layers of one map, `forms.tmx`, named `elements`, `csv`, `base64`, `gzip`, `zlib`,
  `zstd`; "one hash" is the SHA-256 of each layer's CSV text. The `csv` layer's table must also hold every cell with its
  flip bits.
- A table's tile numbers aren't fixed by the issue, only that they don't depend on the file's order. Tables are checked
  for each cell's place and flip bits, and for one number a source tile, a tile a number (`cellsDiffer`). A row whose
  `cell` is 0 where the map is empty is allowed, as #515's tables write one.
- Criterion 2's color key is checked on one stone cell's atlas cell, texel for texel: the key's texels alpha 0, every
  other texel the source's. `converted` must hold an entry with `stone` and `ff00ff`.
- Criterion 4 identifies the file's cells by their flip bits (none, h, v, h and v), as the map has no other mark.
- Criterion 5 asserts no `draw` absence on the pointy map; the skewed map's orientation is written `oblique` with
  `skewx`, and its refusal must name `oblique`.
- Criterion 6's 16 × 32 tiles with and without the offset are two layers of one map, `trees` and `posts`.
- Criterion 7 reads the frame a row shows at t from its columns, `tile + ⌊t × frame_rate⌋ mod frames`, and compares the
  atlas cell with the source frame's tile texel for texel; no renderer call.
- Criterion 8 times every fixture map, done or refused, once each in a hub of its own, a cache miss. "A document with no
  import gains no work" is the perf lane's: `benchmarks/budgets.json` must hold a task whose `criteria` name
  `#2388.d4d3609f` and whose reason says it measures a document with no import, valid against the merge base's file.

## The planted importers

The judge is the kind's qualification at `deep install`. `helpers.ts` `plant()` copies the tilemap tool's folder into a
plug-in made at test time, registered under the tool's own descriptor with its `tool` renamed and its `run.entry`
`deep-2388-plant.mjs`, which runs the tool's own entry with **`DEEP_2388_PLANT=<plant name>`** in its environment,
sealed with `packageDigest`. `runs-as-is@1.0.0` sets nothing and must install and be listed. **What the implementer
adds**: the tool, seeing `DEEP_2388_PLANT`, goes wrong exactly as named and nothing else; and the kind's qualification
holds this suite's fixture maps and PNGs byte for byte (`node tests/acceptance/2388/fixtures.ts <folder>`), so each
refusal names what the table says. A cell is named as `(cx, cy)`, as #515's qualification names a row.

| Plant (`twins.json`) | Tool | Goes wrong | Criterion | Its refusal must name |
|---|---|---|---|---|
| `base64_high_byte_first` | `base64-high-byte-first@1.0.0` | reads base64 cell numbers high byte first | 1 | `(17, 3)`, the first non-empty cell of `forms.tmx` |
| `keeps_file_numbers` | `keeps-file-numbers@1.0.0` | keeps the file's numbers as `tile` | 2 | `(3, 1)`, the first non-empty cell of the order maps |
| `moves_corner_to_origin` | `moves-corner-to-origin@1.0.0` | moves the map's corner to (0, 0) | 3 | `(-1, -1)` |
| `reads_stagger_as_square` | `reads-stagger-as-square@1.0.0` | reads a staggered map as a square one | 4 | `(0, 1)`, the file's cell |
| `swaps_stagger_axis` | `swaps-stagger-axis@1.0.0` | reads the hex stagger axis the other way | 5 | `(1, 0)`, the first cell whose center moves |
| `leaves_draw_out` | `leaves-draw-out@1.0.0` | leaves `draw` out of the sets | 6 | the set: `walls`, `trees` or `posts` |
| `mean_frame_time` | `mean-frame-time@1.0.0` | gives each frame the mean time | 7 | the tile: `flame` with `11`, or its number `12` |

Each must be refused at install and not listed.

## Fixtures

All written by `fixtures.ts`, none committed, the same bytes on every run (Zstandard by Node's `zlib`). Every PNG is
RGBA, its tiles' texels a function of the image and tile (`texel`).

| File | Bytes | SHA-256 | What |
|---|---|---|---|
| `forms.tmx` | 46,935 | `9c5eaa93fd5c2b1b001cbf13a3660aa33f99acb8e48136b1ba16bc2c5a472dfd` | 40 × 30, six layers of one cell grid, flip bits after (17, 3), empty before it |
| `lz4.tmx` | 515 | `d30e1fd4e8efa465bb8f6ac944ef0613ac9f38199ef4e751e2672777a1ec1ad9` | 4 × 4, layer `packed` with `compression="lz4"` |
| `order-grass-first.tmx` | 748 | `368e180eb4c159a6eb4545f60b89439633d35a8ac758ce645199c0912f1ab1e8` | 8 × 6 layer `floor`, `grass` (firstgid 1) then `stone` (5), first cell (3, 1) |
| `order-stone-first.tmx` | 746 | `5323118607db14101512cd8144271e5e27979aac5a2369c22d9f779af6b2fe00` | the same picture, `stone` (1) then `grass` (7) |
| `chunks.tmx` | 1,682 | `f53a8f2a4c4989c4840fb33587773eeb7fb8f2bcea1d2407d44b4b51d193415b` | no fixed size, layer `field`, chunk (−16, −16) holding only (−1, −1), chunk (0, 0) |
| `stagger-odd.tmx` | 551 | `650d44d82908d71df21d6e31b63147fcd5d6e5889ab02fb4b2e8b1379f05b341` | staggered, [64, 32], axis y, odd; (0, 0), (0, 1) h, (1, 1) v, (0, 2) h v |
| `stagger-even.tmx` | 534 | `2b275a2120a13128f2cccee04d86e8d9e5758c35473cf5a0c61dffcf787fd8ea` | the same, even; (0, 0), (0, 1) h |
| `hex-pointy.tmx` | 538 | `2c660a34b70da7b005939f520c14a7a61ef7e6d931db9da7ec8d09afc400ffeb` | hexagonal 3 × 3, [60, 60], side 30, axis y, odd, layer `board` |
| `hex-flat.tmx` | 536 | `d33bf9b3f9a4c824cb7871b760774861afd018d31b095fa17ad820eb32866a32` | hexagonal 3 × 3, [18, 12], side 6, axis x, odd |
| `hex-turned.tmx` | 554 | `d2479cee3df1332a7e1e4e8afd8a25608e0cef3df7f139d24a454f5e38181b0f` | as hex-pointy, (2, 1) and (0, 2) turned 120° (bit 28) |
| `skewed.tmx` | 520 | `aa30df8c711d1c4d4effa8a870c48f936353faa121ef893b7f738dcf9097eb88` | orientation `oblique` |
| `tall-iso.tmx` | 499 | `07be36cae997f23df5b978fdc5f2b01e192ba2ccc3465dcbf5e80bceef98c3a8` | isometric [64, 32], 64 × 64 tiles, layer `walls` |
| `tall-square.tmx` | 843 | `568af711d85e74f76fda2f28baf85d3a12c5f0138d9b0485f808829499ceb937` | square [16, 16], 16 × 32 tiles: layer `trees`, and layer `posts` from a set offset 8 px down |
| `mixed.tmx` | 672 | `8769aea2c3404469d767bff73311d032b09d2b06afb3f851f9fdc0e01188d607` | square [16, 16], layer `mixed` drawing 16 × 32 and 32 × 32 tiles |
| `flame.tmx` | 718 | `d357fe779a7bb74dfd3be8becfb84651a8e0f6c1f531ddbb3deaa2a6790065d4` | set `flame` tile 11 animated by tiles 5, 2, 7, 0 for 200, 100, 100, 400 ms, at (2, 1) of layer `hearth` |
| `flame-1000.tmx` | 638 | `6c5f93ce641d34ad663037a5d98f5ecccb152b4aa7fb84dbd817d9703bae62e6` | the same tile animated for 1 and 999 ms |
| `tiles.png`, `grass.png`, `stone.png` (key `ff00ff`), `iso.png`, `hex60.png`, `hex18.png`, `wall.png`, `tree.png`, `rock.png` | | printed by the generator | the tile sets |

## Criteria to tests, and the wrong programs each fails on

| AC | Asserts | Fails on |
|---|---|---|
| 1 | six tables, one hash, every cell and flip; `lz4` named, nothing written; plant names (17, 3) | the base where a form is unread; a form read wrong; lz4 read as another method or written |
| 2 | one table and atlas hash in both orders; the key's texels alpha 0, the rest the source's; `converted` holds `stone` `ff00ff`; plant names (3, 1) | numbers that follow the file's order; a key kept opaque or unlisted |
| 3 | (−1, −1) at (−1, −1), every chunk cell in place; plant names (−1, −1) | the base (refuses a map with no fixed size); a corner moved |
| 4 | the four cells and centers within 1e-9; even rows; plant names (0, 1) | the base (refuses staggered maps); a square or wrong-parity reading |
| 5 | pointy/flat, odd, cells, draw, centers; turned cell and skewed map refused by name; plant names (1, 0) | the base; a swapped axis; a wrong cell size; a turn dropped |
| 6 | `draw`, `anchor`, the box where the file draws it; two tall sizes refused naming the layer and sizes; plant names a set | the base (no `draw`); an offset ignored; two sizes merged |
| 7 | 8 cells at 10/s in play order; the tile at 0, 0.25, 0.35, 0.75 s; 1,000 cells refused naming the tile; plant names the tile | the base; mean frame times; one cell a frame |
| 8 | each fixture under 5 s judged once; the no-import task | an import over 5 s on a fit reference Mac; no task |
