# Acceptance tests for #1371: data rasters, a one-band grid asset with a mask drawn cell for cell with holes kept empty, spike maps with a linear height key, and a counted reprojection

Written blind at base `a98f272d5d` from the issue and its design sections only. Each test's title starts
`AC<n> #1371.<id>`, the ID `scripts/proof-change.mjs` gives the criterion. Fixtures are made in code at run time; no
picture is checked in.

## What was read

- The issue, `gh issue view 1371 --repo windoliver/deepbuild`, and nothing else on GitHub.
- The design: `node scripts/design-section.mjs --issue 1371`.
- The base tree for its surfaces: `packages/jobs/import/geo/` (#899's import tool and its TIFF reader),
  `crates/deep-canvas-geo/` (#898's projection), `crates/deep-show/src/lengths.rs` (#1183's
  `length.ratio_undeclared`), and the acceptance suites whose helpers these tests reuse: `tests/acceptance/424/`,
  `506/`, `898/`, `899/`, `1183/`, `1370/`, `1374/`, `1548/` and `2014/`.

## The surface under test

Every choice marked † is this suite's, made where neither the issue nor the design names a surface. They are all here.

### 1. The import tool†

#899's entry `packages/jobs/import/geo/geo.mjs`: one JSON line `{params, inputs}` on stdin, one line out, exit 0. A
data grid is `params: {from: 'geotiff', role: 'data', file: <the file's SHA-256>, unit: 'class'}`, `inputs: {file:
[<the GeoTIFF, base64>]}`. It answers `{outputs: {grid: <base64>, report: <base64 JSON>}}` or `{refused: "<text>"}`.

- The mask is the GeoTIFF's `GDAL_NODATA` tag (42113): a cell holding it is masked.
- A GeoTIFF whose `GDAL_METADATA` tag (42112) gives a `SCALE` other than 1 (`<Item name="SCALE" sample="0"
  role="scale">0.1</Item>`) is refused; the refusal text holds `42112` and the word scale (any case).
- Reprojection adds `params.projection: '<the projection@1 item ID>'` and `params.grid: {origin: [x, y], cell: c, size:
  [w, h]}` in the document's plane units (x east, y south, as #898 lays a page), and `inputs.document: [<the document
  JSON, base64>]` holding that item. Output cell (i, j) has its center at `origin + ((i + 0.5) c, (j + 0.5) c)`; it
  takes the source cell its center falls in through the projection's inverse and the file's georeference (PixelIsArea).
  The report holds `reprojection: {never, twice, sum, unit: 'count'}`: source cells sampled by no output cell, source
  cells sampled by two or more, and their sum.

### 2. `geo.grid@1`†

The `grid` output, little-endian: bytes 0–7 `GEOGRID1`; 8 u32 version 1; 12 u32 width; 16 u32 height; 20 u32 dtype (0
u8, 1 u16, 2 i16, 3 u32, 4 i32, 5 f32, 6 f64, the file's own); 24 f64 west edge of column 0; 32 f64 north edge of row 0;
40 f64 cell width; 48 f64 cell height (positive, y falling with the row); 56 u32 the CRS text's length; 60 u32 the unit
text's length; 64 the CRS (`EPSG:4326`) then the unit, UTF-8. The values start at the next multiple of 8, row 0 first;
the mask starts at the next multiple of 8 after them, one bit a cell, cell k = row × width + col masked when bit k mod 8
of byte ⌊k / 8⌋ is 1. `grid.ts` reads it.

### 3. The grid mark†

A `marks@1` set `{mark: 'grid', asset: '<assets ID>', scale: '<scale@1 ID>'}` drawn through the document's
`projection@1` item. Its scale is #1370's `classes` scale with `missing: {role, label}`. On a plate the set is the
content of a projected `inset@1` (#506), `project: {onto: <the plate>, from: 'down'}`.

- `deep-canvas-render geometry {doc, item, t, look, view: {zoom}, store}` on the set answers `missing: [[lon, lat],
  …]`, the centers of the cells in the frame that take the missing key.
- `deep-canvas-render raster` with `antialias: false` (the base's field) is how AC1 turns antialiasing off.

### 4. Spikes†

A `marks@1` set with `mark: 'box'`, one row a place, `encode.x` and `encode.y` `{lon, lat, scale: 'geo'}`, and
`height: {column, scale, clamp?: {max, disclose: <overlay ID>}, key?: {at: [lon, lat], values}}`. The height scale is a
`scale@1` item; a `log` one is refused with an error issue of code `geo.height_scale` naming the set (in `ids` or its
`path`). `deep-show`'s `geometry` call answers `items: [{id, rows: {<key>: {place: {x, y, z}, height}}}]`, `height` in
world units. The clamp's disclosure is an `overlay.text@1` whose template slots `{clipped}` and `{max}` read the clamp,
and honest numbers (#1183) reads them as numbers the overlay shows, traced to the set (`source` names it).

### 5. A plate's exaggeration†

#898's `placement: {plate: {plate, scale, exaggerate}}`. `exaggerate: 3` alone is undisclosed; `exaggerate: {factor:
3, disclose: <overlay ID>}` is disclosed, #1183's form. An undisclosed one is refused by honest numbers with #1183's
`length.ratio_undeclared`, naming the plate, `ratio` 3 and `expected` 1.

### 6. The planted programs†

`DEEP_1371_PLANT=<name>` in the environment of the import tool, `deep-canvas-render`, `deep-gpu` and `deep-show` turns on
a wrong program; each criterion's are in `twins.json`.

| Name | Program | Criterion | The failure names |
| --- | --- | --- | --- |
| `bilinear_grid` | `deep-canvas-render` samples the grid bilinearly | AC1 | pixels holding a color outside the palette, with the count |
| `fills_outside` | the import tool writes the grid one cell larger on every side, the added ring masked | AC2 | `18 cells outside the data's extent take the missing key` |
| `receipt_off_by_one` | the import tool's receipt counts one more cell never sampled | AC4 | `never sampled` |
| `lit_drape` | `deep-gpu` draws the draped grid lit | AC5 | cells `off their swatch` |
| `hidden_clamp` | `deep-show` applies a clamp but hides its disclosure | AC6 | `the clamp on spikes` |

AC3 and AC7 carry their own wrong input (the scale tag, the undisclosed plate). AC8 is one timed reading and AC9 a taste
call; neither has a twin.

### 7. How 3D and timed readings are taken†

- AC5: `deep-gpu run` with #506's `view3d`, one frame each with the sun 10°, 45° and 80° up (3 lx, azimuth 30°) under
  #506's day sky; an orthographic camera at (0, 450, 0.5) m looking at the origin, 1,000 m across 500 × 500 px. Each
  valid cell's screen box comes from its four corners on the plate through #506's `toScreen`; the pixels 3 px or more
  inside it must read the cell's role within 1 code value.
- AC6: `deep-show run` with #2014's `deep_show` and `geometry` calls; the clamp through #1183's `verdict` on honest
  numbers.
- AC8: `deep-gpu run` with #1548's `live` call, release build, one session of the 4,096 × 4,096 grid on a 1,280 × 800
  page: 30 frames still, then 120 frames panned 6, 3 px a frame (half back). It reads `cpu_ms + gpu_ms` of each panned
  frame; every one must be drawn and the 95th percentile within 1000 / 60 ms. One reading; a load average above the core
  count before or after is INCONCLUSIVE.
- AC9: `deep-canvas-render raster` at zoom 4 for the thematic grid, `deep-gpu` `view3d` with a perspective camera for
  the draped plate and the spike map.

## Criteria and tests

| Criterion | Test file | What it checks |
| --- | --- | --- |
| AC1 `#1371.0a8b9c3b` | `ac1-cells.test.ts` | the asset holds the 3 × 4 file cell for cell with one mask bit; each cell center within 1 code value of its role; the masked cell equal to the frame without the grid; no off-palette pixel at 8 zoom buckets with antialiasing off; `bilinear_grid` fails |
| AC2 `#1371.eb2bec63` | `ac2-missing-key.test.ts` | in a view past the data's edge only the mask cell takes the missing key; `fills_outside` fails naming 18 |
| AC3 `#1371.87fdfad6` | `ac3-scale-tag.test.ts` | scale 0.1 refused naming 42112 and the scale |
| AC4 `#1371.5c88669f` | `ac4-reprojection.test.ts` | the receipt's counts equal this suite's inverse transform of every output cell; `receipt_off_by_one` fails |
| AC5 `#1371.fc5f3c33` | `ac5-drape.test.ts` | draped cells read their swatches within 1 code value under three suns; `lit_drape` fails |
| AC6 `#1371.7912117a` | `ac6-spikes.test.ts` | 100 and 1,000 people exactly 10× within 1e-6; boxes = valid rows; log scale refused naming the set; the clamp's count and bound on screen; `hidden_clamp` fails |
| AC7 `#1371.a3ab0394` | `ac7-relief.test.ts` | `exaggerate: 3` without disclosure refused naming the plate; disclosed, not |
| AC8 `#1371.fb7c063a` | `ac8-pan.test.ts` | the 4,096 × 4,096 grid pans at 60 fps, one reading |
| AC9 `#1371.5b3f5aee` | `ac9-taste.test.ts` | the three pictures and the recorded taste call on exactly them |

## The fixtures

- The cover: a 3 × 4 u8 GeoTIFF, 0.01° cells from 0.015° W, 0.02° N, classes by row `1 3 2`, `4 – 1`, `2 4 3`, `3 1 4`,
  the masked cell (column 1, row 1) holding the nodata value 255. Drawn on a 160 × 120 u page, equirectangular at
  (0°, 0°), 2,000 u a degree, the center at (50, 60), so each cell is 20 u and the data spans x 20–80, y 20–100; the key
  sits at (100, 20). Roles `c1`–`c4` are `#e69f00`, `#56b4e9`, `#009e73`, `#cc79a7`, `nodata` `#3c3c3c`, on a white
  ground. The same file with scale 0.1 in tag 42112 is AC3's.
- The turned grid: 100 × 80 u8 cells of 0.01°, rotated 2° by `ModelTransformation` (34264), from 0.5° W, 0.4° N,
  reprojected onto 1.11 km output cells on a plane at 1 u a km. The test checks that no output cell center falls within
  1e-6 of a source cell edge, and that some cells are never sampled and some twice.
- The draped grid: the cover on #898's cone plate (1,000 m across, 200 m high), 100 m a km, exaggerate 1.
- The spike map: six places of which one has no count (NaN); 100 and 1,000 people among them; linear spike scale from
  zero, 1,000 people 50 m; the clamp at 800 clips 2 places.
- The 4,096 × 4,096 grid: u8 classes in 32-cell blocks, 1 cell in 997 masked.

## Run

```sh
CARGO_TARGET_DIR=<a target folder no other tree uses> node scripts/throttle.mjs test --wait 60 -- \
  node node_modules/vitest/vitest.mjs run --root tests/acceptance/1371 --no-file-parallelism --testTimeout=3600000
```

The suite builds `deep-canvas-render`, `deep-gpu` (debug and, for AC8, release) and `deep-show` under `scripts/lease`
with `CARGO_INCREMENTAL=0`. It runs alone (`lane.json`). Typecheck: `node node_modules/typescript/bin/tsc -p
tests/acceptance/1371/tsconfig.json`.

## The taste call

`ac9-taste.test.ts` writes `thematic-grid.png`, `draped-plate.png` and `spike-map.png` to `target/acceptance/1371/` from
the canvas's own frames and prints their hashes. No other test reads a picture to judge it. The call goes in
`tests/acceptance/1371/TASTE.json`, made by whoever the owner delegates it to, never by this job:

```json
{"issue": 1371, "criterion": "#1371.5b3f5aee", "verdict": "looks_right", "who": "…", "when": "2026-12-19T12:00:00Z",
 "screenshots": {"thematic-grid.png": "<sha256>", "draped-plate.png": "<sha256>", "spike-map.png": "<sha256>"}, "note": "…"}
```

No record, or one made on other pictures, is INCONCLUSIVE. `looks_wrong` fails.

## At the base

Not run: the one base run got no test grant in 60 minutes. `BASE-FAILURE.txt` holds the throttle's answer and what
the base import tool says to this suite's requests, read by a probe outside any test: it refuses every u8 file as a
height import, so AC1–AC5, AC8 and AC9 fail at their first import (AC3's refusal doesn't name 42112). AC6 and AC7 need a
`deep-show` build; their base outcome is not shown.
