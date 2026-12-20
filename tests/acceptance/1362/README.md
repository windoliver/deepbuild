# Acceptance tests for #1362: lines in geo imports, and rings across the date line

Written first, blind, from issue #1362 (its Scope, Fields, six acceptance criteria, Proof and Not in scope), the design
sections Asset job: imports (with Asset job imports as built, the #899 paragraph), Check input: asset kinds and Mark set
and columns `marks@1` (the geo "As built (#898)" text), `docs/adr/0105-maps-on-the-canvas.md`,
`docs/adr/0109-geo-imports-share-arcs-across-periods.md`, and base commit `fa4e657bee` (origin/main), by a job that never
saw an implementation, a branch or a pull request for it. The implementing agent doesn't edit these files (AGENTS.md,
Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

## What was read

The issue; the design sections above; and at the base: `packages/jobs/import/geo/` (`geo.mjs`, `read.mjs`, `layer.mjs`,
`shapes.mjs`, `rings.mjs`), `packages/jobs/import/index.ts`, `crates/deep-canvas-geo/` (`src/shapes.rs`, `src/line.rs`,
README), and the suites `tests/acceptance/898/` and `899/` as precedents for shape. The import tool is run as 899's suite
runs it; `helpers.ts` copies what it needs from 899's helpers rather than importing them.

## The surface under test

**Every name marked † is this job's choice**, the smallest the criteria need, because neither the issue nor the design
gives it. The implementer builds exactly these, or a dispute goes to a blind redraft.

### 1. The import tool

`node packages/jobs/import/geo/geo.mjs`, one JSON line in and one out, as #899 built it: `params` =
`{"from": "geojson", "files": [{"file": sha256, "from": 2000, "to": 2010}], "key": property}`, `inputs.file` the base64
file. The answer is `{"outputs": {"shapes": <base64>, ...}}` or `{"refused": "<text>"}`. A refusal names a feature by its
key value, as #899's do. Only `shapes` is read.

### 2. Lines in `geo.shapes@1`†

The issue's `lines: [{key, arcs: [arc index], columns}]`, beside `regions`, laid out so an asset with no lines is byte for
byte the base layout and the base readers (`Shapes::decode`, `decodeShapes`), which stop after the text section, still
read an asset with lines:

- Header words† (u32, little-endian) at byte 48 = L, the number of lines; 52 = R, the number of line arc references;
  56 = M, the number of line rows. Byte 60 stays 0. With L = 0 there is no line block.
- The line block† follows the text section. Each of its sections starts at the next multiple of 8 after the one before,
  the first after the end of the text section (its offset plus the header's text length), as the base sections do:
  1. line arcs: u32 × (L + 1), rising from 0 to R;
  2. line arc references: i32 × R, each ±(arc index + 1) as a ring's are, + when the line runs the arc from its first
     point to its last;
  3. line keys: u32 × 2L, each line's key as (byte offset, byte length) in the text section;
  4. line rows: u32 × (L + 1), rising from 0 to M;
  5. line periods: f64 × 2M, (from, to) a row, as region rows' periods;
  6. line cells: for each column, in the order of the asset's column heads, M cells of that column's type and width (a
     str cell is (offset, length) in the text section), each column's run starting 8-aligned.
- Lines share the asset's one column list†: a column's name and type are its head's, its region cells are in the base
  section and its line cells in the line block. So the text section also holds line keys and line text cells, and its
  length in the header counts them.
- A line's arcs are its parts in the feature's order† (one for a `LineString`, one a part for a `MultiLineString`), each
  arc read along its reference's sign giving that part's positions in the feature's order. A line is never cut where it
  meets another, so a file of lines alone holds one arc per part†.
- A line is in a period when one of its rows has that period's `from`†, as a region is; a file's line has one row with
  the file's `from` and `to`.

### 3. Rings across the date line†

- A ring whose edges, each taken the short way, cross ±180° is split there into pieces that are polygons of its feature's
  one region†, each piece's longitudes within [−180, 180], the cut edge at exactly 180 on the east piece and −180 on the
  west one. A hole stays in the piece that holds it.
- A ring's unwrapped span† is the largest minus the smallest longitude met walking its edges the short way from its first
  position. One past 360° is refused, naming the feature.
- Area is measured as 0109 measures it: sin φ dλ along each straight lon/lat edge on the 6,371.0088 km sphere (#898's).

### 4. A line on the map†

The design names no mark that reads a `geo.shapes@1` line, and the issue says a line draws "as any route does". So AC3
draws the line as a `marks@1` `path` mark whose `lon` and `lat` columns are the line's positions as this suite reads them
from the asset, on an `albers` projection item (center (105°, 36°), parallels 25° and 47°, 0.1 u per km), through
`deep-canvas-render geometry` at zoom 4, built under `scripts/lease` as 899's suite builds it. The test projects the
source's great circle itself (Albers' closed form) and holds the drawn line and that curve within 0.25 px of each other
both ways, the ends and the middle position included.

### 5. Planted programs†

Twins, named in `twins.json`, for the implementer to plant as `twins/<name>/lines.json` once the work exists:

| Twin | Wrong program | Caught by |
|---|---|---|
| `snap-each-line-alone` | the importer snaps each line's positions on its own, on the `snap` grid laid from that line's own first position rather than from 0°, so North Road's last position lands at (10.50000003, 50.25000004) while East Road's first stays (10.5, 50.25) | AC2: the failure names (10.5, 50.25) |
| `fill-world-band` | the importer writes a ring across ±180° as one piece with its longitudes as given, as the base does, so the box spans −179° to 179° | AC4: one piece of 8,852,422 km², not two of 49,455 km² in all; the holed box likewise |

AC1, AC3 and AC5 are new behaviour the merge base lacks; their tests fail there (`BASE-FAILURE.txt`).

## Criteria and tests

| Criterion | File | What fails a wrong program |
|---|---|---|
| 1 `#1362.ae8fe414` | `ac01-lines.test.ts` | three keys, exactly 4 arcs, each part's positions in order within 1e-9°, five columns' types and values, the row's period; `Dot` (one position) and `Stall` (a zero-length segment, from Scope) refused by name |
| 2 `#1362.d78139d3` | `ac02-shared-end.test.ts` | both lines' end at (10.5, 50.25) within 1e-9° of it and of each other; `snap-each-line-alone` |
| 3 `#1362.a46f60cb` | `ac03-great-circle.test.ts` | Silk's three positions kept, then the drawn line within 0.25 px of the great circle at zoom 4 |
| 4 `#1362.83f94e55` | `ac04-dateline.test.ts` | two pieces spanning [−180, −179] and [179, 180], 49,455 km² within 0.1%; the holed box (from Scope) with its hole in the east piece; `fill-world-band` |
| 5 `#1362.2bac1a74` | `ac05-unwrapped.test.ts` | `Coil`, spanning 430° unwrapped and crossing itself nowhere, refused by name |
| 6 `#1362.7b270be7` | `ac06-taste.test.ts` | no recorded call on exactly this run's three pictures |

## The fixtures

`fixtures.ts` writes them at run time:

- AC1: `A1` (a LineString of 3 positions), `B2` (a MultiLineString of 2 and 3 positions), `C3` (2 positions); key `ref`,
  columns `name` (str), `lanes` (i64), `width` (f64), `paved` (bool). `Dot` is `[[8, 0]]`; `Stall` repeats (9.5, 0.5).
- AC2: North Road from (10.00000003, 50.00000004) to (10.5, 50.25), East Road from there to (11.00000007, 50.60000002);
  the off-grid far ends make a per-line grid move the junction.
- AC3: Silk, (80°, 30°), (105°, 45°), (130°, 35°).
- AC4: `Seam`, the box 179°E to 179°W, 1°S to 1°N; `Ringed`, 178°E to 178°W, 2°S to 2°N, with the hole 178.5°E to 179.5°E,
  0.5°S to 0.5°N (185,425 km² net).
- AC5: `Coil` runs east along the equator from 170°W to 170°E, on east across the date line to 100°W at 2°N, back west
  across it to 170°E at 4°N, then west along 6°N to 170°W and down; `Plain` is a 1° square beside it.

## Run

```sh
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs test --wait 60 -- \
  node node_modules/vitest/vitest.mjs run --root tests/acceptance/1362 --no-file-parallelism --testTimeout=600000
```

It runs alone (`lane.json`): `ac03` and `ac06` build and run `deep-canvas-render`. The others only run the import tool.

## The taste call

`ac06-taste.test.ts` imports Silk and the date-line box and writes `line-albers.png`, `line-equirectangular.png` and
`dateline-box.png` (an equirectangular map centered on 180°) to `target/acceptance/1362/` with `deep-canvas-render
raster` from the documents `fixtures.ts` builds, and prints their hashes. No other test reads a picture. The call goes in
`tests/acceptance/1362/TASTE.json`, made by whoever the owner delegates it to, never by this job:

```json
{"issue": 1362, "criterion": "#1362.7b270be7", "verdict": "looks_right", "who": "…", "when": "2026-12-20T12:00:00Z",
 "screenshots": {"line-albers.png": "<sha256>", "line-equirectangular.png": "<sha256>", "dateline-box.png": "<sha256>"}, "note": "…"}
```

No record, or one made on other pictures, is INCONCLUSIVE. `looks_wrong` fails.

## At the base

`BASE-FAILURE.txt` holds the run of the four files that only run the import tool, at `fa4e657bee`: each test fails at its
assertion for the expected reason (no lines in the asset, nothing refused, one piece filling the band). `ac03` and `ac06`
were not run there, since they build a Rust binary; each starts with the same import of a line, whose asset at the base
holds no lines, so each fails at `lineAt` before anything is built.
