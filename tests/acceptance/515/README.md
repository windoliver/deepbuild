# Acceptance tests for #515: tile maps on the import job, every output checked before an item names it

Written first, blind, from issue #515 as saved for the job (its opening paragraph, Scope, Fields, three acceptance
criteria, Proof and Depends on), its oracle page (`doneright/oracles/issues/515.md`), the design sections it links
(Media asset, Asset job, Asset job: Lottie import, Asset job: imports, Asset: tables, Mark set: atlas tiles), AGENTS.md,
and base commit `762da65bf` (`762da65bf7690ca812552d3afe1219e0762e31c4`), by a job that never saw an implementation, a
diff of one, or any other worktree, branch, stash or pull request. The implementing agent doesn't edit these files
(AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding). Lean: one to three tests a
criterion, the planted importer the Proof line names among them.

## Files

| File | Criterion | Tests |
|---|---|---|
| `ac1-tables.test.ts` | `#515.1308d498`: both layers of the 40 x 30 map cell for cell, flip and turn bits included; planted `drops_flip_bits` refused naming `Ground (13, 2)`; a missing tileset image refused naming the tile, the store unchanged | 3 |
| `ac2-fragment.test.ts` | `#515.7ada2a84`: the import makes no revision, its fragment passes the document check and a patch of it makes one; a script property comes back as an issue naming `on_enter`; an item naming an output a hub hasn't checked is refused naming `items/level` | 3 |
| `ac3-budget.test.ts` | `#515.d4d3609f`: each fixture's import timed once against 5 s; a document with no import checked here and at the merge base, the same reply and its time judged once | 2 |
| `helpers.ts` | the world (hub, deep mcp, the cli socket), the import, readers of what it writes, show and patch, the plant, the check, the judges | |
| `fixtures.ts` | every fixture's generator, and `node tests/acceptance/515/fixtures.ts <folder>` to write them with their SHA-256 | |
| `plant/` | the planted importer's entry (`plant.mjs.fixture`) and plug-in (`index.ts.fixture`) | |
| `vendor/` | rs-tiled's tests and maps at the pinned commit, with its MIT licence; `vendor/NOTICE.md` | |
| `twins.json`, `lane.json` | each criterion's ID to its planted names; the folder runs alone | |
| `BASE-FAILURE.txt` | the suite run once at the base | |

## Run them

```sh
npm ci                                   # once, if node_modules is missing
npm run build --workspaces               # the hub runs packages/cli/dist/main.js
export PATH=/opt/homebrew/opt/rustup/bin:$PATH
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 sh scripts/lease cargo build --locked -j 6 -p deep-hook -p deep-marks-render --bin deep-hook --bin deep-canvas-render
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 sh scripts/lease cargo build --locked -j 6 --bin deep-show   # the canvas core canvas.show runs
DEEP_515_BASE=<a checkout of the merge base, its debug deep-canvas-render built> \
  NO_COLOR=1 node node_modules/vitest/vitest.mjs run --root tests/acceptance/515 --no-file-parallelism --testTimeout=600000 --hookTimeout=180000
node node_modules/typescript/bin/tsc -p tests/acceptance/515/tsconfig.json
```

The hub won't start without the debug `deep-hook`; show and patch need the canvas core, the debug `deep-show`; the
document check is the debug `deep-canvas-render` (all from `target/debug`; a test names what it lacks with
`BLOCKED:`). Each file starts its own hub (`ac2-fragment.test.ts` a second) in a temp home under `/tmp/dh515-*` and
stops every process it started by its PID. Node built-ins and vitest. No network past 127.0.0.1, no model, no GPU, no
app. The folder runs alone (`lane.json`).

Nothing missing passes (invariant 2): a hub that doesn't start, a binary not built or a merge base checkout given
without its binary fails with a line starting `BLOCKED:`; a timing off a fit reference Mac, and a merge base not given
(`DEEP_515_BASE` unset), fail with `INCONCLUSIVE:`.

## The surface under test

The issue names `import.from: tilemap {file, layers}` and its outputs in words: per layer a tile-grid table (an `i32` a
cell with its flip and turn bits), an atlas image, its objects as rows, and a document fragment of atlas tile sets. It
names no tool, output name, column, call shape or wording. **Every name marked *(chosen)* is this job's choice**, the
least the criteria need; the implementer builds exactly these, or a dispute goes to a blind redraft. Refusals are
matched by what the criterion says they name, never by a sentence.

### The world

A real hub (`deep hub run`) in a temp home, `packages/jobs/import` installed with `deep install` (the base's first-party
plug-in, which holds the kind `import`, #162), a `deep mcp` the test talks to as an agent's MCP client does, and the
hub's socket as the cli role (your trusted path). The kind's tool list comes from `deep_job {op: list}`.

### The job

- **The tool**: the kind `import` lists exactly one tool whose name matches `^tilemap[a-z0-9_-]*@\d+\.\d+\.\d+$`
  *(chosen: its name starts `tilemap`)*, registered by `packages/jobs/import`'s default export through
  `deep.registerJobTool` with `run: {dir, entry}` (its own files, as the table tool's are).
- **The call**: `deep_job {op: "run", kind: "import", tool, params, inputs}` over MCP. `params` is one JSON object's
  text: `{"from": "tilemap", "layers": [<layer name>…], "images": [<image source>…]}` *(chosen: the fields flat beside
  `from`, as `from: table`'s are)*.
  - `layers` (optional, as the Fields line says): the layers to import, by their names in the map.
  - `images` *(chosen)*: the image source each `tileset` input stands for, in order, as the map's tilesets write it
    (`<image source="…">` in a .tmx). A tool reads only the bytes it is given, never a path or a name, so this is how a
    tileset's image is matched to its bytes. A tileset whose image source isn't listed is a missing image.
- **The inputs** `[{name, path}]`, each an absolute path *(the base's job call; the hub reads the bytes)*:
  - `file`: the map (the base's `import` input);
  - `tileset` *(chosen: a new input of the kind, declared `many`)*: each tileset image's bytes.
- **The outputs** *(chosen names)*, each by SHA-256 in the reply's `outputs`:
  - `table`: the tile-grid table of the one layer `layers` names, CSV `cx,cy,cell` *(chosen)*, one row a cell in row
    order, every cell of the layer, an empty cell `0`. `cell` is the map's GID as a signed 32-bit integer: bit 31
    (`0x80000000`) flips h, bit 30 (`0x40000000`) flips v, bit 29 (`0x20000000`) turns (the diagonal flip), the rest the
    tile id plus its tileset's `firstgid`, as rs-tiled's `test_flipped` reads them. So GID 3758096404 is written
    -536870892.
  - `atlas`: the atlas image made from the tilesets.
  - `fragment`: one JSON document *(chosen: a whole document, which passes `deep-canvas-render check` alone)*
    whose items include at least one atlas tile set (`marks@1`, `mark: image`, `params.atlas`), each set's
    `params.atlas.asset` the `atlas` output's SHA-256.
  - `report`: one JSON object with `issues`, a list of objects.
  - Objects as rows aren't read by any test here. The kind's other outputs are the implementer's.
- **A tool's environment**: only PATH and HOME reach it (the base's supervisor), so the planted entry sets the plant's
  variable itself (below).

### The criteria's surfaces

- **The tables (criterion 1)**: the `table` output read as CSV by its header names `cx`, `cy` and `cell`, compared
  cell for cell with `expectedCells(layer)` in `fixtures.ts`. Each layer is its own run (`layers: ["Ground"]`, then
  `["Top"]`), with the map at `maps/map.tmx` and its tileset image as one `tileset` input, `images: ["tiles.png"]`.
- **The missing image (criterion 1)**: `iso/maps/error.tmx`, run with `layers: ["Ground"]` and one `tileset` input
  standing for `../../examples/isometric_grass_and_water.png`, where the map's tileset writes `…_typo.png`. The reply's
  `status` is `refused` or `failed`, with no outputs, and its `reason` names the tile: `(17, 9)` *(chosen: its cell as
  `(cx, cy)`)*, or `tile 22` (its id) or `tile 23` (its GID). Every file under `<home>/.deepbuild/evidence` is the same
  before and after.
- **No revision until shown (criterion 2)**: `canvas.show` on the cli socket (`deep show`'s path, as you) shows the
  board `boardDoc()` as document `01JB0515D00000000000000001`: `{doc, document: <JSON text>, include: ["issues"],
  check: true}`, outcome `presented`. `canvas.revisions {doc}` is read before and after the Ground import: the same
  rows (`rev`, `base_rev`, `writer`, `hash`, `state`). Then a patch `{doc, patch: <JSON text of {patch:
  01JB0515P00000000000000001, doc, base: <newest rev>, reason, ops}>}`, one `create` a fragment item (its `layer`
  dropped), outcome `applied`, makes exactly one more revision.
- **The fragment passes the document check (criterion 2)**: `deep-canvas-render check` with `{doc: <the fragment>,
  look: "clean", evidence: <the hub's evidence store>}` answers `ok: true`.
- **The script property (criterion 2)**: `maps/script.tmx` is the map with a map property `on_enter` whose value is
  `tiled.trigger('open_door')`. Its import (`layers: ["Ground"]`) is `done`; an object in the `report` output's `issues`
  holds the text `on_enter`, and no other output holds `open_door`.
- **An output named before its checks (criterion 2)**: the Top import's fragment, from one hub, is taken to a second
  hub whose store has never held that import's outputs. There, the board with that atlas tile set added as item `level`
  (and the fragment's `assets`, if it has them) is shown as a whole document: outcome `refused`, the reply naming
  `items/level`, and the document has no revision. After the same import runs in the second hub, the same document is
  `presented`.

### The planted importer

The judge is the kind's qualification, run by `deep install` with no person, as #3570's and #3035's suites plant
tools. `helpers.ts` `plant()` makes a plug-in at test time: one tool for the kind `import`, registered under **the
tilemap tool's own descriptor** (read from the import plug-in's default export called with a `deep` that only
records), with two fields changed: its `tool`, and its `run.entry`, `deep-515-plant.mjs` *(chosen)*
(`plant/plant.mjs.fixture`), laid with `deep-515-plan.json` *(chosen)* in a copy of the tilemap tool's folder. That
entry runs the tool's own entry with stdin, stdout and stderr handed through and **`DEEP_515_PLANT=<plant name>` in
its environment** *(chosen)*, and exits as it does. **What the implementer adds**: the tilemap tool, seeing
`DEEP_515_PLANT`, imports wrong exactly as the plant is named, and does nothing else differently. `runs-as-is@1.0.0`
*(chosen)* sets nothing: it must qualify and be listed, which shows the judge passes the right importer through the
planted entry.

| Plant (`twins.json`) | Tool *(chosen)* | Imports wrong | Criterion | At install |
|---|---|---|---|---|
| `drops_flip_bits` | `drops-flip-bits@1.0.0` | every cell's bits 29 to 31 cleared, the tile id kept | 1 | refused (exit ≠ 0) naming `Ground` and `(13, 2)`; not listed |

The kind's qualification holds, for `from: tilemap`, **this suite's `map.tmx` and `tiles.png`, byte for byte, with
`layers: ["Ground"]` and `images: ["tiles.png"]`, expecting `Ground`'s table** *(chosen)*, so the plant's refusal can
name the layer and the first flipped cell in row order, `Ground (13, 2)` *(chosen: the layer's name and the cell as
`(cx, cy)`)*. Its other fixtures, one a format with a planted defect each (Scope), are the implementer's.

### The budgets (criterion 3)

- **Each fixture imports in under 5 s**: the four runs above (`map.tmx` Ground, `map.tmx` Top, `script.tmx`,
  `error.tmx`), each a fresh cache miss timed from deep_job's call to its reply. The slowest is judged once as #3570's
  `judgeOnce` judges: on a fit reference Mac (`scripts/benchmark.mjs`'s `fingerprint` and `references`: model, chip
  and memory; mains power, Low Power Mode off, thermal state nominal) at a load at most its cores, PASS within
  5,000 ms and FAIL over it; anywhere else `INCONCLUSIVE:`, never PASS.
- **A document with no import gains no work** *(chosen reading)*: `deep-canvas-render check` of `boardDoc()` (one
  `rect@1`, no import, no atlas), with an empty evidence store, run once in this checkout and once in the merge base
  checkout `DEEP_515_BASE`. The two replies (stdout's first line) are byte for byte the same, and this checkout's wall
  time is judged once by `judgeOnce` against the merge base's reading × 1.1 + 50 ms. With `DEEP_515_BASE` unset the
  test fails `INCONCLUSIVE:`; with it set but no binary there, `BLOCKED:`.

## Fixtures

All of them are written by `fixtures.ts` at test time, the same bytes on every run (no clock, no locale): the PNG is
built byte by byte, its IDAT stored by `node:zlib`'s `deflateSync` at level 0, and the Top layer's data is base64 of
zlib at level 0. `node tests/acceptance/515/fixtures.ts <folder>` writes them and prints their SHA-256:

| File | SHA-256 | What it is |
|---|---|---|
| `map.tmx` | `b4360ac441833c19f5584013942a2828ca1deb0ed445add14d3ae34524f8a496` | orthogonal 40 x 30, 16 px tiles; one embedded tileset `tiles` (firstgid 1, 32 tiles, 8 columns, image `tiles.png` 128 x 64); layer `Ground` as CSV, layer `Top` as base64 zlib; an object group `Things` of 2 |
| `tiles.png` | `257bc6e475a5c7173cba0a40b8a6ddb4c626aaf99ded4a8110b14f84801af095` | 128 x 64 RGBA, tile k a solid color `tileColor(k)` with its top-left pixel white |
| `Ground.table.csv` | `1d30c344d6dcd83b11e73522bd4a223dd34573a0fda19604a5d93986d54e28e2` | the expected Ground table, 1,200 rows; its first flipped cell in row order is (13, 2), GID 3758096404 (tile 20, h, v and turn) |
| `Top.table.csv` | `e341f261025683e4508ee04ae7d1f00d7bf249e4abbcc5a2bd7ef125f5c32c50` | the expected Top table: 142 tiles, 124 of them flipped or turned, the rest 0 |
| `script.tmx` | `d06004bf953a6e92ef177ff2767188d98e0ac767f5c88d36414b3974c6858298` | `map.tmx` with the map property `on_enter` = `tiled.trigger('open_door')` |
| `missing-image.tmx` (written as `iso/maps/error.tmx`) | `25aeef8f49cad34dda296f94658b073e7760fcacbf5023012ebad4155c4b2847` | isometric 25 x 25, 64 x 32 tiles, tileset `isometric_grass_and_water` (24 tiles, 4 columns) whose image is `../../examples/isometric_grass_and_water_typo.png`; one tile, GID 23 (id 22), at (17, 9) |

The two layers between them hold all seven nonzero combinations of flip h, flip v and turn. The expected tables are the
generator's GIDs (`GID.Ground`, `GID.Top`), read as signed 32-bit integers.

### The oracle

- **rs-tiled** at `d0f407c779d0418976afcb51fd97da52078458a5` (MIT, `vendor/rs-tiled-d0f407c779/`): `test_flipped`'s
  bit layout and `test_gzip_and_zlib_encoded_and_raw_are_the_same`'s rule (CSV and base64 zlib layers read the same) are
  ported into `map.tmx` and its expected tables. The upstream tests need the rs-tiled crate and read its own loader, so
  they don't run on our output; their maps are kept for the record (`vendor/NOTICE.md`).
- **Tiled** at `1fd984638f9898af920103799bcd68b467287295`: its `tests/` are GPL, so none is copied. `missing-image.tmx`
  is this suite's own fixture of the same case as Tiled's error map for a missing tileset image, written again from its
  description, with one tile placed so the refusal has a tile to name.

## Criteria to tests

| # | Passes when | Fails on |
|---|---|---|
| 1 | both tables equal the fixture's cell for cell; `drops-flip-bits` refused at install naming `Ground (13, 2)`, `runs-as-is` listed; the missing image refused naming the tile, no outputs, the store unchanged | the base; a dropped or moved bit; an unsigned or a missing cell; a refusal that names no cell; a partial write |
| 2 | no revision from the import; the fragment checks `ok` and its patch applies, one revision more; an issue naming `on_enter`; the unchecked output refused naming `items/level`, then presented | the base; a fragment that writes a revision; a script dropped silently or kept as code; an item handed an output no check passed |
| 3 | the slowest fixture import within 5 s on a fit reference Mac; the same check reply as the merge base and its time within the base's × 1.1 + 50 ms | the base; a slow import; a check that does more for a document with no import |

## Open points

- The `images` param and the `tileset` input are this job's: the Fields line gives `tilemap {file, layers}`, and a tool
  that reads only bytes needs to be told which bytes are which image.
- `.tmj` and `.ldtk` maps are in the Scope, but no criterion names them, so no test reads them.
