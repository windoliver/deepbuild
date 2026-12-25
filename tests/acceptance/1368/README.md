# Acceptance tests for #1368: contours from a height field

Written first, blind, from issue #1368 (its Scope, Fields, six acceptance criteria, Proof, Not in scope and Depends on), the
design (`AGENTS.md`; `docs/technical-design.md`, Dogfooding and Proof; in `docs/canvas-primitives.md` the sections Asset job
with Asset job as built, Builder plate: terrain, and Asset job: imports with Asset job imports as built, its #899 and #1362
paragraphs) and base commit `3c7d3b1d73` (origin/main), by a job that never saw an implementation, a branch or a pull
request for it. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of
this job (design: Dogfooding).

## What was read

The issue; the design sections above; and at the base: `packages/jobs/import/` (`index.ts`, `deepbuild.json`, the geo tool
`geo/geo.mjs`, `geo/tiff.mjs`, `geo/heights.mjs`), `packages/extension-host/src/job-kinds.ts`, `crates/deep-canvas-geo`
(README), `crates/deep-canvas-scene3d/src/scene/mapped.rs` (how a `path` mark is lifted onto a terrain plate), and the
suites `tests/acceptance/1362/`, `899/` and `898/` as precedents for shape. `helpers.ts`, `shapes.ts` and `fixtures.ts` copy
what they need from 1362's and 899's files (the `geo.shapes@1` reader, the float GeoTIFF writer, the tool runner) rather
than importing them.

## The surface under test

**Every name marked † is this job's choice**, the smallest the criteria need, because neither the issue nor the design
gives it. The implementer builds exactly these, or a dispute goes to a blind redraft.

### 1. The job and its tool

- The kind is `contour.build` (issue: Fields), with params `{heights, interval: m | auto, index: u8 = 5, smooth: {sigma: m}
  | none}` (issue: Scope). Its tool is `contour-build@1.0.0`†, in the import extension beside the geo import†.
- The tool's entry is `node packages/jobs/import/geo/contour.mjs`†, run with its folder as the working directory, one
  JSON line `{params, inputs}` in and one line out, as `geo.mjs` answers (#899): `{"outputs": {name: <base64>}}` or
  `{"refused": "<text>"}`.
- `params.heights` is the heights asset's SHA-256† (64 hex digits), and `inputs.heights` a list of one base64 string, the
  heights file's bytes†. The tests send `{heights, interval: <m>, index: 5, smooth: "none"}`.

### 2. The heights asset†

A GeoTIFF the geo import already reads (`geo/tiff.mjs`, the cone of #899's AC6): little-endian, one band of 32-bit IEEE
floats (SampleFormat 3), uncompressed, one strip; `ModelPixelScale` (step, step, 0) and `ModelTiepoint` (0, 0, 0, west,
north, 0); GeoKeys GTModelType 2 (geographic), GTRasterType 1 (PixelIsArea) and GeographicType 4326, so lon/lat degrees;
`GDAL_NODATA` (tag 42113) `-9999`. `fixtures.ts`'s `geotiff` writes it.

- **The declared surface**†: sample (col, row) stands at its pixel's center, lon = west + (col + ½)·step, lat = north −
  (row + ½)·step, and between the four samples of a cell the surface is their bilinear interpolation in (lon, lat). A cell
  is the square between sample columns c, c+1 and rows r, r+1, named `cell (c, r)`, c from the west and r from the north,
  both from 0. The grid's edge is the rectangle through the outermost sample centers.
- **Validity**: a sample equal to the `GDAL_NODATA` value, or NaN (always invalid, design), is invalid. A cell with any
  invalid corner is a gap cell† and holds no contour; together the gap cells are the hole's gap.

### 3. Levels†

With a number `interval`, the levels are the multiples k × interval strictly between the lowest and the highest valid
sample. `auto` is the issue's rule (the smallest of 10, 20, 25, 50, 100, 200 … m giving at most 20 levels); no test reads it.

### 4. The outputs†

- `shapes`: a `geo.shapes@1` asset laid out as `tests/acceptance/1362/README.md` lays out lines (header words 10 to 12, the
  line block after the text section), with no regions and one line for each contour piece:
  - each line is one arc† whose positions are the piece's vertices in order, (lon, lat) f64; a closed ring's arc ends at
    its first position (within 1e-9°)†; an open piece ends at the grid's edge or at the edge of a gap cell;
  - each line has its own non-empty key† (the tests read no key's text) and one row†, whose period the tests don't read;
  - the asset's columns are `elevation` (f64, type 0), the line's level in metres, and `index` (bool, type 5), true where the
    level is a multiple of interval × `index`†.
- `report`: JSON† with `interval`, `levels` (m), `index`, `smooth` (`"none"` or `{sigma}`) and `surface`, the surface it
  read: with `smooth: none` the heights' SHA-256; with smoothing the SHA-256 of the smoothed heights written as the same
  GeoTIFF†. AC2 reads `smooth` and `surface`.

### 5. Draping (AC6 only)

The base drapes a `marks@1` `path` mark of lon/lat columns on a `plate@1` terrain through a `projection@1` item placed
`{plate: {plate, scale, exaggerate}}` (#898), drawn by `deep-gpu`'s `view3d`; it has no mark that reads a `geo.shapes@1`
line. So the pictures draw each contour as a `path` mark of the positions this suite reads from the asset, as 1362's AC3
draws a line, stroke width 2.5 for index lines and 1 for the others†. The plate is a terrain field of the same cone
(`0.04 * (2000 - 5 * length(position))`, 2 u a km, 0.04 u a metre†) rather than the heights file, since the base reads a
plate's heights from a field or a 16-bit heightmap, not from this GeoTIFF.

### 6. Planted programs†

Twins, named in `twins.json`, for the implementer to plant once the work exists:

| Twin | Wrong program | Caught by |
|---|---|---|
| `shift-one-cell` | the tool places every vertex one cell east of where it traced it | AC2: seeded vertices read up to about 12 m off their level; the failure names each one, `seeded vertex k (lon, lat) of line <key>` |
| `skip-four-crossing` | the tool traces nothing in a cell whose four corners alternate about the level | AC3: open ends inside the grid; the failure names the end and `cell (c, r)` on each side of it |

## Criteria and tests

| Criterion | File | What fails a wrong program |
|---|---|---|
| 1 `#1368.ddbc74b3` | `ac01-cone.test.ts` | one 1,000 m line, closed, turning once around the apex, every vertex within one cell (0.01°, 1.112 km) of 100 km by haversine on the 6,371.0088 km sphere |
| 2 `#1368.9e2ab4ed` | `ac02-seeded.test.ts` | 200 vertices drawn with mulberry32 seed 1368 (partial Fisher–Yates over all vertices in the asset's order, a ring's closing repeat left out), each within 0.05 m of its elevation on the declared surface; the report names no smoothing and the heights' SHA-256; `shift-one-cell` |
| 3 `#1368.0c9c583b` | `ac03-saddle.test.ts` | every line closed or both ends on the grid's edge; every four-crossing cell of each level touched by a vertex of that level; `skip-four-crossing` |
| 4 `#1368.217878ef` | `ac04-independent.test.ts` | the levels equal the reading's; closed rings, all lines and total length (planar, in degrees of lon/lat) each within 0.5% of contourpy's |
| 5 `#1368.09ac55b1` | `ac05-hole.test.ts` | no vertex inside a gap and no segment crossing one (nine points along each); the 1,000 m and 1,500 m contours each one open line ending on its hole's edge |
| 6 `#1368.209950c7` | `ac06-taste.test.ts` | no recorded call on exactly this run's three pictures |

## The fixtures

`fixtures.ts` writes them at run time:

- **The cone** (AC1, AC5, AC6): 400 × 400 samples, 0.01° apart, from 2°W to 2°E and 2°S to 2°N, each 2,000 − 10 × (its
  haversine distance in km from (0°, 0°)), stored as f32, unclamped (−1,140 m at the corners). Interval 500 m (AC6: 250 m).
  The holed cone adds a nodata hole, samples columns 288–291 and rows 197–202 set to −9999, across the 1,000 m ring due
  east, and a NaN hole, columns 197–202 and rows 153–156, across the 1,500 m ring due north.
- **The saddles** (AC3): 40 × 30 samples, 0.01° apart from 30°E, 10°N, each ±50 m in a checkerboard plus
  25·sin(c/5)·cos(r/7) + 0.37 m; interval 10 m, so every level from −70 to 70 m crosses thousands of four-crossing cells
  whose mean falls either side of it.
- **The bumps** (AC2, AC4, AC6): 241 × 161 samples, 0.005° apart from 20°E, 47°N, each a tilted plane plus seven rational
  bumps, `h = base + per_col·col + per_row·row + Σ a / (1 + ((col − cx)² + (row − cy)²) / r²)`, in that order of f64 sums,
  rounded to f32; the parameters are `reference.json`'s `generator`, and the heights' little-endian f32 bytes hash to its
  `heights_sha256`, `f59435aedcec04b4e1dc991ec7961f1753975e5d27ef4b9fcfda048d002833d7`. Interval 50 m; no sample equals a level.

## The pinned independent run

`reference.json` is a reading by contourpy 1.3.3 (BSD-3-Clause) with numpy 2.4.3, made by `reference.py`, which builds the
same heights from the same formula with only +, −, × and ÷, checks no sample sits on a level, and calls
`contour_generator(lon, lat ascending, z, name="serial", line_type="SeparateCode", corner_mask=False,
quad_as_tri=False).lines(level)` for each level; serial resolves a saddle by its quad's middle value, the issue's rule. A
line is closed when its last code is CLOSEPOLY. The reading: levels 300 to 750 m every 50 m, 33 lines, 27 of them closed,
17.32290 degrees of length in all; per level in the file. Regenerate with

```sh
<python with contourpy 1.3.3 and numpy 2.4.3> -I tests/acceptance/1368/reference.py tests/acceptance/1368/reference.json
```

No contouring code is ported: the test reads only the numbers.

## Run

```sh
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs test --wait 60 -- \
  node node_modules/vitest/vitest.mjs run --root tests/acceptance/1368 --no-file-parallelism --testTimeout=600000
```

It runs alone (`lane.json`): `ac06` builds `deep-canvas-render` and `deep-gpu` through `scripts/lease` and draws on
macOS's Metal device. The others only run the contour tool, each in about a second plus the tool's time.

## The taste call

`ac06-taste.test.ts` contours the bumps (50 m) and the holed cone (250 m) and writes to `target/acceptance/1368/`:
`bumps-sheet.png` and `cone-sheet.png`, each a 2D sheet (an equirectangular `projection@1` and a `path` mark a contour,
through `deep-canvas-render raster`), and `cone-plate.png`, the holed cone's contours draped on the cone plate seen in
perspective, through `deep-gpu run` `view3d`. It prints their names and SHA-256. Off macOS it is INCONCLUSIVE. No other
test reads a picture. The call goes in `tests/acceptance/1368/TASTE.json`, made by whoever the owner delegates it to, never
by this job:

```json
{"issue": 1368, "criterion": "#1368.209950c7", "verdict": "looks_right", "who": "…", "when": "2026-12-21T12:00:00Z",
 "screenshots": {"bumps-sheet.png": "<sha256>", "cone-sheet.png": "<sha256>", "cone-plate.png": "<sha256>"}, "note": "…"}
```

No record, or one made on other pictures, is INCONCLUSIVE. `looks_wrong` fails.

## Not tested here

The issue's Scope lines that no criterion names have no test of their own: `interval: auto`, smoothing (beyond the report
naming the surface read with `smooth: none`), the heavier stroke of index lines through the look, and labels through
`label.along` (#1374). Viewshed and analysis layers are out of scope.

## At the base

`BASE-FAILURE.txt` holds the run of the five files that only run the contour tool, at `3c7d3b1d73`: each test fails at
its assertion that the tool's entry exists. `ac06` was not run there, since it builds Rust binaries; it contours the bumps
first, so it fails at the same assertion before anything is built.
