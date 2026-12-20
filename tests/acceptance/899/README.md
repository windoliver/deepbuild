# Acceptance tests for #899: geo data in, GeoJSON, TopoJSON and elevation GeoTIFF imports with borders shared across periods, and topology, placement and label checks

Written first, blind, from issue #899 (its Scope, Fields, ten acceptance criteria, Proof and Depends on), the design
sections `node scripts/design-section.mjs --issue 899` prints (Asset job: imports, Asset: tables, Check input: asset
kinds, Builder plate: terrain, Labels `label@1`), and base commit `c045b57061` (origin/main), by a job that never saw an
implementation, a branch or a pull request for it. The implementing agent doesn't edit these files (AGENTS.md, Proof); a
dispute goes to a blind redraft of this job (design: Dogfooding).

## What was read

The issue; the design sections above; and at the base: `packages/jobs/import/` (its `index.ts`, `deepbuild.json` and the
G-code tool), `packages/jobs/asset-tools/index.ts` and `packages/hub/src/jobs.ts` (how a check is registered and called),
`crates/deep-canvas-geo/` (`geo.shapes@1` and the strokes a regions set draws), `crates/deep-canvas-marks/src/data/geo.rs`,
`crates/deep-marks-render/` (`geometry`, `raster`, label targets), `crates/deep-canvas-scene3d/src/terrain.rs`,
`docs/adr/0105-maps-on-the-canvas.md`, and the suites `tests/acceptance/898/`, `473/`, `1374/` and `195/sprites/` as
precedents for shape.

## The surface under test

**Every name marked † is this job's choice**, the smallest the criteria need, because neither the issue nor the design
gives it. The implementer builds exactly these, or a dispute goes to a blind redraft.

### 1. The import tool†

- Entry `packages/jobs/import/geo/geo.mjs`†, one tool for the three kinds, run as the G-code tool is: `node geo.mjs` in its
  folder, with only `PATH`, `HOME` (a temp folder) and, for a planted run, `DEEP_899_PLANT`† in its environment.
- Request†: one JSON line on stdin, `{"params": {...}, "inputs": {...}}`. Answer†: one JSON line on stdout,
  `{"outputs": {"<name>": "<base64>"}}` or `{"refused": "<text>"}`, exit 0 either way.
- `geojson` and `topojson`: `params` = `{"from": "geojson" | "topojson"†, "files": [{"file": sha256, "from": year, "to":
  year}], "key": property, "snap"?, "group_by"?}` as the issue's Fields; `inputs.file`† is a list of base64 files, each
  matched to its `params.files` entry by SHA-256. Outputs†: `shapes` (the `geo.shapes@1` bytes) and `report` (the receipt as
  UTF-8 JSON, which carries at least `regions`, `arcs`, `shared_arcs`, `turned_rings`, `anchors` and `dropped_properties`;
  only `regions` is read). The table of point features isn't named or read: no criterion has a point feature.
- `geotiff`: `params` = `{"from": "geotiff"†, "file": sha256, "projection": "map", "plate": {"size": [300, 300], "spacing":
  1}, "nodata"?}`; `inputs` = `{"file": [<base64 tif>], "document": <base64 JSON>}`†, the document holding the projection
  item the params name and the plate it is placed on. Outputs†: `heightmap`, a 16-bit grayscale PNG of `size / spacing + 1`
  samples a side laid out as the terrain plate samples (`terrain.rs`: column 0 at −x, row 0 at −z, which is north on a
  plate), and `report`, JSON with `range: [lo, hi]` in m (a sample v reads `lo + v · (hi − lo) / 65535`) and the receipt.
- Refusals name what the issue says. A position or a cell is written as two numbers in brackets or parentheses†,
  longitude then latitude, and a cell column then row, both 0-based from the file's top-left† (`(11, 21)`, `[230, 170]`).
  A feature is named by its key value.

### 2. `geo.shapes@1` across periods†

The base layout (`crates/deep-canvas-geo/src/shapes.rs`, 898's README section 4), with three additions:

- Column types 4 = i64 (8 bytes, little-endian) and 5 = bool (1 byte, 0 or 1)†, beside 0 f64, 1 f32, 2 i32, 3 str. The
  issue's typed columns are str, i64, f64 and bool; a GeoJSON number with no fraction is i64.
- A region whose rings differ between period files is written as another region under the same key, with its own rows†;
  one whose rings don't change may be one region with a row for each period or one region a period (the tests read either).
  A region is in a period when one of its rows has that period's `from`. **The base `Shapes::decode` refuses two regions
  with one key; it must accept them when their rows' periods don't overlap.** The regions set's `by_region` must then
  pick, for each key, the region whose row the period shows.
- Anchors are f64 columns†: `anchor_lon` and `anchor_lat` on every row hold its region's anchor in that period, and for
  each `group_by` column g, `anchor_lon:g` and `anchor_lat:g` hold the anchor of the union of that period's rows with the
  same g, the same value on each such row.

### 3. The checks†

`packages/jobs/import/index.ts` registers `geo.topology`, `geo.within` and `geo.labels` with `deep.registerCheck`†. The
suite loads it with a stand-in `deep` (as `tests/acceptance/195/sprites` does) and calls each with a spec
`{"kind": name, "outputs": {}, "job": {"params": {...}, "inputs": {"<name>": "<base64>"}}}`† (the hub's shape, `jobs.ts`):

- `geo.topology`: params `{"layer": sha256, "tiles": bool, "area"?}`, inputs `{"layer"}`.
- `geo.within`: params `{"table": sha256, "layer": sha256, "rows": {"lon": "lon", "lat": "lat", "period": "year", "group":
  "realm"}}`†, inputs `{"layer", "table"}`. `rows` names the table's columns: the point, the year whose period it is
  read in (the layer period whose `[from, to)` holds it) and the column, named alike in table and layer, whose value the
  region found must carry. The table is CSV with a header line.
- `geo.labels`: params `{"layer": sha256}`, inputs `{"layer"}`.

A verdict is `{"outcome": "passed" | "failed", "failures": [{"message": text}, ...]}`. Failure texts†: `geo.topology`
names the regions by key, the period by its `from` year or as `period <n>` counted from 1, and an area as `<number> km²`;
`geo.within` writes `row <n>` (the n-th data row, the header not counted), then `expected <realm>`, then `found <realm>`
or `found none`, in that order; `geo.labels` names the region by key.

### 4. The geo module

`deep-canvas-render geometry` and `raster` at the base, built under `scripts/lease` into this checkout's `target/` (or
`CARGO_TARGET_DIR`), with the shape bytes in the line's `store` folder under their SHA-256, as 898's suite runs them. The
regions set is 898's (`periods` by `period`, borders by `name`, the ghost). The L's label is `label@1` with target
`land#Elbow`† (the region's key after the set's ID) and `anchors: ["middle"]`.

### 5. Planted programs†

`DEEP_899_PLANT` chooses each; the importer reads it from its environment, the checks at each call (the suite sets it
around the call and puts it back).

| Value | Wrong program | Caught by |
|---|---|---|
| `arcs_per_period` | the importer shares no arc across period files; every period's regions get arcs of their own | AC2: at 1950 the ghost strokes 9 arcs, every 1900 border |
| `anchor_centroid` | the importer writes each anchor at the area centroid, (1.357°, 1.357°) for the L | AC4: `geo.labels` fails, naming `Elbow` |
| `check_samples_regions` | each geo check reads only the first region of each period, in asset order | AC7: `geo.topology` passes the overlap; AC8: `geo.within` fails the clean table |

## Criteria and tests

| Criterion | File | What fails a wrong program |
|---|---|---|
| 1 `#899.938f37c6` | `ac01-geojson.test.ts` | keys, each polygon's rings to 1e-9° up to start and direction, four columns' types and values; the crossing at (11, 21) and the position (181, 5.5) in the refusals |
| 2 `#899.c69f894a` | `ac02-shared-borders.test.ts` | each unchanged border one arc named by both periods' regions; the 1950 ghost exactly the three changed 1900 arcs, borders every 1950 arc; `arcs_per_period` |
| 3 `#899.a79782e1` | `ac03-topojson.test.ts` | byte equality of the two assets; every position against the dequantized ones within 1e-9° |
| 4 `#899.1eff00e1` | `ac04-anchor.test.ts` | the anchor within 0.001° of (0.5858°, 0.5858°) and inside; `geo.labels` passing it; `anchor_centroid` |
| 5 `#899.1a484e52` | `ac05-realm-anchors.test.ts` | one anchor per realm and period, inside one of that realm's provinces then |
| 6 `#899.ec5a91c2` | `ac06-geotiff.test.ts` | the plate at the apex and 100 km east and north within 2 m; the nodata cell named; `sea_level` importing |
| 7 `#899.8ffdcb0a` | `ac07-topology.test.ts` | the clean layer passing; the overlap's two keys, period and area within 1%; the hole's area within 1% and its two neighbours; `check_samples_regions` |
| 8 `#899.0128a95a` | `ac08-within.test.ts` | the 30 places passing; row 31's expected and found realm; `none` for the sea; `check_samples_regions` |
| 9 `#899.1be01b94` | `ac09-budget.test.ts` | the import and the three checks passing, then one reading against 10 s and 2 s |
| 10 `#899.17d62d54` | `ac10-taste.test.ts` | no recorded call on exactly this run's four pictures |

Every expected value is the issue's or comes from the fixtures, which `fixtures.ts` writes at run time: GeoJSON and
TopoJSON text, a GeoTIFF from its own small writer, a CSV, and documents. `shapes.ts` reads `geo.shapes@1` by section 2;
`fixtures.ts` also reads the 16-bit PNG. `twins.json` maps criteria 2, 4, 7 and 8 to the planted programs.

## The fixtures

- AC1: `Holm`, a square with a square hole; `Inly`, filling that hole; `Twain`, a MultiPolygon of two squares; key `code`,
  columns `name` (str), `founded` (i64), `share` (f64), `coastal` (bool). `Knot` is a bow tie crossing at (11, 21); `Faro`
  has a corner at (181, 5.5).
- AC2: `Aldmoor`, `Brackwater`, `Cindervale` and `Dunhollow` (key `id`, column `name`), 1900–1950 and 1950–2000. A|B and A|C
  keep their straight borders; B|C, B|D and C|D bend in 1950.
- AC3: three regions on six quantized arcs, scale 0.0001°, translate (10°, 40°), and the GeoJSON of the same rings.
- AC4: `Elbow`, the L of the issue, corner at (0°, 0°).
- AC5, AC7, AC8: `Alvor`, `Brenn`, `Calder` and `Dunmar`, 1° squares tiling (0°, 0°)–(2°, 2°), in realms `Varnholt` and
  `Quessant` that change over 1800, 1850, 1900 and 1950 (50-year periods). The overlap is a 4.04e-5° spike of Alvor into
  Brenn in 1850 (0.04995 km² on the 6,371.0088 km sphere); the hole a 2.43e-5° dent of Brenn in 1900 (0.03004 km²).
  The 30 places are spread over the four periods inside their provinces; the planted rows are row 31.
- AC6: a 401 × 401 f32 GeoTIFF at 0.01°, PixelIsArea, EPSG:4326, nodata −9999, height `max(0, 2000 − 10 · d)` with d the
  great-circle km from (0°, 0°); the nodata cell is column 230, row 170. The plate is 300 m at 1 m spacing, placed at 1 m
  per km, so a sample is 1 km.
- AC9: a 10 × 10 grid of 1° units from (0°, 40°), each border a 150-point wiggling chain (amplitude 0.03°), 597 positions a
  ring and 238,800 in the four period files; in each period one column of borders moves and the realm split shifts. About
  a hundred units is a country's provinces or departments, and 600 positions a unit is a guess at 1:10m density; the
  checks get `tiles: true`, a table of 400 places (each unit's centre in each period) and the labels.

## Run

```sh
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs test --wait 60 -- \
  node node_modules/vitest/vitest.mjs run --root tests/acceptance/899 --no-file-parallelism --testTimeout=600000
rm -rf tests/acceptance/899/node_modules
```

It runs alone (`lane.json`): `ac02` and `ac10` build `deep-canvas-render`, and `ac09` takes one timed reading. With a
load above the core count that reading is INCONCLUSIVE, whatever the numbers say. "Compared with the merge base" has no
reading there: the base has no geo import and no geo checks. The limits are the issue's.

## The taste call

`ac10-taste.test.ts` writes `three-regions.png`, `borders-1900.png`, `borders-1950.png` (the ghost in red) and
`elbow-label.png` to `target/acceptance/899/` with `deep-canvas-render raster` and prints their hashes. No other test reads
a picture. The call goes in `tests/acceptance/899/TASTE.json`, made by whoever the owner delegates it to, never by this job:

```json
{"issue": 899, "criterion": "#899.17d62d54", "verdict": "looks_right", "who": "…", "when": "2026-12-19T12:00:00Z",
 "screenshots": {"three-regions.png": "<sha256>", "…": "…"}, "note": "…"}
```

No record, or one made on other pictures, is INCONCLUSIVE. `looks_wrong` fails.

## At the base

`BASE-FAILURE.txt` holds the whole suite's run at `c045b57061`: every test fails at its first step, on the missing tool
entry `packages/jobs/import/geo/geo.mjs`. Nothing was built.
