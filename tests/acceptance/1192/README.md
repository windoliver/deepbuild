# Acceptance tests for #1192: clusters, hexagonal bins and heat on marks@1, as pure functions of the zoom bucket, with counts that add up to the rows

Written blind at base `590cd351f8` (main, one merge past `82944da9d0`) from the issue and its design sections only. Each
test's title starts `AC<n> #1192.<id>`, the ID `scripts/proof-change.mjs` gives the criterion. Fixtures are made in code
at run time; no picture is checked in.

## What was read

- The issue, `gh issue view 1192 --repo windoliver/deepbuild`, and nothing else on GitHub.
- The design: `node scripts/design-section.mjs --issue 1192`.
- The base tree for its surfaces: `crates/deep-canvas-marks/src/story.rs` (`listed`, the transforms a set may name),
  `data.rs` and `data/encode.rs`, `crates/deep-marks-render/src/lib.rs` (`check`, `geometry` and its `pick`, `labels`,
  `raster`), `crates/deep-canvas-geo/src/lib.rs` (`bucket`), `crates/deep-gpu-layer/src/flat.rs`, and the suites whose
  helpers or shapes these tests reuse: `tests/acceptance/397/`, `399/`, `424/`, `506/`, `898/`, `1183/`, `1369/`, `1371/`,
  `1548/` and `2014/`.
- The H3 reference: the published package `h3-js` 4.5.0, read only by `h3-cells.mjs` (The H3 reference, below).

## The surface under test

Every choice marked † is this suite's, made where neither the issue nor the design names a surface. They are all here.

### 1. The transforms

They sit in the base's list, `params.transforms: [{<name>: {<fields>}}]`, one transform to a set, on a set with `n`,
`key` and `x` and `y` encoded either as plain columns (document u) or as `{lon, lat, scale: "geo"}`.

- `{"cluster": {radius, min_points, weight, max_bucket}}`: `radius` a plain number of px (40 when absent), `weight` a
  column's name or `1`†, `max_bucket` a bucket's index†. On a set with `mark: "point"`†. `encode.size` is a constant or
  `{"column": "count", "scale": …}` through a numeric `scale@1` whose `domain` the document writes†; a row that draws on
  its own has a `count` of 1, as in the issue's sum over clusters and unclustered rows. On a set with this transform
  `encode.size` is px on screen at every zoom, on a page as on a globe†: `radius` keeps its marks px apart, and the design's
  `size` is "u or px", px "where a size must stay constant on screen". Every other set on a page keeps the base's u.
- `{"bin.hex": {size, grid, value, per_area}}`: `size` `{"px": n}` or `{"km": n}`†, the distance between neighbouring
  cells' centers†, left out with an H3 grid, whose resolution gives it†; `grid` `"plane"` or `{"h3": {"resolution": n}}`;
  `value` `"count"`, `{"sum": "<column>"}` or `{"mean": "<column>"}`†. On a set with `mark: "area"`†.
- `{"heat": {sigma, weight, grid, domain}}`: `sigma` `{"px": n}` or `{"km": n}`†, `grid` a plain number of px (2 when
  absent). On a set with `mark: "area"`†.
- `encode.role` reads a derived column by its name through a linear `scale@1` whose range is palette roles:
  `{"column": "value", "scale": …}` on bins, `{"column": "density", "scale": …}` on heat†. That scale carries no
  `domain`; heat's is the transform's, fixed by the check when absent.

### 2. The bucket and the pixel†

- Bucket `b` holds the zooms `2^b ≤ zoom < 2^(b + 1)`, zoom being px per document u, as `deep_canvas_geo::bucket` has it.
  A pixel at bucket `b` is `2^−b` u. A zoom of `2^(max_bucket + 1)` or more stays in `max_bucket`, settled.
- Rows within `radius` pixels are those at a distance of at most `radius · 2^−b` u, in f64, before anything is written as
  f32. On a map on a plane the distance is taken between projected places with x wrapped around the map's world width.
- Rows are visited by weight descending, then by row key in string order. A group of fewer than `min_points` rows is no
  cluster and its rows draw on their own. A cluster's key is the key of the row that claimed the others.
- A cluster's place on a plane is the weighted mean of its members' projected places, x taken as the nearest copy to the
  claiming row and the mean wrapped back into the map's world width.
- In a scene, on a sphere: px per u is measured at the point of the globe nearest the camera, for the document's camera
  over its own `size`, the bucket is the one that number falls in, and distance is the great circle's, in u (metres).
  A row is on the near side when `n · e > R / d`, `n` its unit vector, `e` the unit vector from the globe's center to the
  camera, `d` the camera's distance from that center. A row on the far side is in no cluster and isn't listed.

### 3. The glide†

In bucket `b` a member's mark goes from its cluster's place at bucket `b − 1` to its cluster's place at bucket `b`: at the
parent's place at zoom `2^b`, at its own no later than the bucket's upper edge, on the straight line between them on a
plane, every member the same share of its way at one zoom, a share that never falls as zoom grows and passes through the
values between 0 and 1 (over a margin of at least 1/16 of a bucket). It reads the zoom alone. At `max_bucket` the fan
opens in the same glide, from the spot.

### 4. `deep-canvas-render geometry`

`{doc, item, t, look, view: {zoom, rect}, pick, planted}`, one JSON line to one answer line, on a figure. `view.zoom` goes
up to 65,536† (the base stops at 16). `view.rect` `[x, y, w, h]`† is the part of the document the view shows, in document
u, the whole page when absent. `pick` is the base's field, `[x, y]` in document u at that zoom. A process may be given
many lines, one zoom after another: that is how the tests zoom.

**A cluster set** answers these fields†, over every row whatever `rect` holds:

- `bucket`: the bucket's index.
- `clusters: [{key, count, sum, at: [x, y], members: [key]}]`: `at` the settled place, in f64, not the glide's; `sum` the
  members' weight; `members` what a pick on it returns.
- `singles: [key]`: the rows that draw on their own.
- `places: {<row key>: [x, y]}`: where each row's mark draws at `view.zoom` exactly, glide and fan included, in f64: its
  cluster's mark or its own.
- With `pick`: `picked: {id, keys: [row key]} | null`, `id` `<set>#<cluster key or row key>`, the topmost mark there.

**A bin set** answers `bins: [{cell, count, value, members: [key]}]`†, one for each cell that holds a row, `cell` a
string: an H3 cell's 15 hex digits, or a plane cell's axial coordinates `"q,r"`. `value` is `count`, the sum or the mean,
divided by the cell's area in km² on the sphere of radius 6,371.0088 km with `per_area`. A pick's `id` is `<set>#<cell>`.

**A heat set** answers `heat: {grid: [columns, rows], px, unit, density}`†: `density` the grid's values as base64 of f32,
little-endian, row by row from the top left. Cell (i, j) has its center at `rect[0] + (i + 0.5) · px / zoom`, `rect[1] +
(j + 0.5) · px / zoom`, `px` the transform's `grid`, `columns` = ⌈w · zoom / px⌉ and `rows` = ⌈h · zoom / px⌉. `unit` is
`per km²` on a map, `per px²` off one. With `pick`: `picked: {id, density, color: [r, g, b]}`†, the density there and the
color the heat draws there in this view, 0 to 255 sRGB.

### 5. `deep-canvas-render check`

`{doc, look, view: {zoom}, planted}`; `view`† is the zoom whose count labels honest numbers lists, 1 when absent.

- `density.conserve` runs on every set that names one of the transforms, at every bucket from 0 to `max_bucket` for
  clusters†. Its issues are errors in the base's issue form, the issue's fields in `actual`†: `density.lost` `{set, bucket,
  expected, drawn}`, one for each bucket that lost rows, and `density.twice` `{set, row}`, one for each row drawn twice.
- `numbers` gains an entry for each count label†: `{item: "<label ID>", row: "<cluster key or cell>", text, source: {set,
  column: "count", rows: [row key]}}`, `text` the number alone as shown (`1,049`), `rows` every row it counts.

### 6. Count labels†

A `label@1` whose `target` is `<set>#*` labels every cluster of a cluster set, or every cell of a bin set, through
labels@1; a row that draws on its own has no count label. Its `text` is a template over the derived columns: `{"target":
"clusters#*", "text": "{count} fires"}` shows `1,049 fires`, whole, with a comma every three digits, and the unit.
`deep-canvas-render labels {doc, look, path: [{zoom}]}` answers them in the step's `labels` as `<label ID>#<cluster key or
cell>`, each with the base's `state`, `box` and `opacity` and `text`†, the text it shows, or would show, folded.

### 7. `deep-show run`

`deep_show` then #420's `geometry {doc, items}` on a globe (#898's `placement: {sphere: {radius}}`): the item's row holds
`clusters`, `singles` and `bucket` as in 4†, `at` `[x, y, z]` in world metres, in f64, unrounded: the normalized mean of the
members' unit vectors × the radius.

### 8. The live view and pictures

- `deep-gpu run` `live` (#1548): the session's row gains `clustered: [{item, bucket, ms, ui_thread}]`†, one for each
  bucket clustered in the run, `ms` its wall time and `ui_thread` whether it ran on the UI thread, as #898's `simplified`.
  Heat's cost is in `frames[].gpu_ms`.
- `deep-canvas-render raster {out, doc, look, t, view: {zoom, rect}}` takes `view.rect`† as in 4; the PNG is `w · zoom ×
  h · zoom` px. It is a final frame: it draws its own zoom's bucket, never an earlier one's. A
  cluster set's dot is `size` px wide at any zoom, as in 1, and a raw point `size · zoom`, as the base draws it. The count
  labels drawn are the ones `labels` answers for `view.zoom`, each placed one in its `box`, in px of the view, less `rect`'s
  corner times the zoom: one text size at every zoom†.
- `deep-gpu run` `view3d` draws the globe with #506's fields. A dot's `size` is px there, as the base draws a map's dots in a
  scene. No count label is asked for on a globe.

### 9. The planted programs†

The `planted` field of a `deep-canvas-render` line, reachable only there. Each changes nothing else, and `geometry` and
`labels` still answer with one.

| Name | Command | Program | Criterion | The failure names |
| --- | --- | --- | --- | --- |
| `antimeridian_drop` | `check` | the clusterer leaves out every row whose projected place is within 1 px of the antimeridian at the bucket | AC1 | each bucket that lost rows, with the count given and the count drawn |
| `row_drawn_twice` | `check` | the set's first row draws on its own beside the mark that holds it | AC1 | the row, `p000000` |
| `heat_domain_per_frame` | `geometry` | the domain is the largest density in the view | AC6 | `frame 7:` |
| `count_label_rounds` | `labels`, `check` | a count label of 1,000 or more shows thousands, rounded, with a `k` and no unit: `1k` | AC7 | `cluster_labels#<cluster key>`; the check raises an error whose `ids` hold it, of any code |

## Criteria and tests

| Criterion | Test file | What it checks |
| --- | --- | --- |
| AC1 `#1192.9aba7854` | `ac1-counts.test.ts` | at 16 buckets the counts sum to 10,000 and the clusters are the ones the issue's visiting rule gives, worked out here; bucket 7 is the same zoomed from 0, from 15 and in a process of its own; `density.conserve` passes, and fails `antimeridian_drop` and `row_drawn_twice` |
| AC2 `#1192.1195f44d` | `ac2-glide.test.ts` | 200 split into 120 and 80 at bucket 6; at 65 zooms across it every member is on its line, the same share of its way; a seek mid-glide equals zooming there from either side |
| AC3 `#1192.eabf6b49` | `ac3-fan.test.ts` | 12 rows at one spot, each mark a golden angle on from the one before; 12 picks, 12 keys; a bucket below, one pick returns all 12 |
| AC4 `#1192.0d4e5ef8` | `ac4-sphere.test.ts` | six cameras: no cluster of both faces, exactly the near side's rows drawn, each cluster within 1e-9 of its members' normalized mean |
| AC5 `#1192.9916e434` | `ac5-h3.test.ts` | the cells of 1,000 points against the H3 reference, members and counts; `per_area` within 1e-6 of the count over the area of the cell's boundary |
| AC6 `#1192.9e711389` | `ac6-heat.test.ts` | the peak and the integral within 1%; one place's color over 8 panned frames within 1 code value; `heat_domain_per_frame` fails |
| AC7 `#1192.6bc9f78a` | `ac7-labels.test.ts` | every cluster's and bin's label shows its count with its unit, no two placed boxes overlap, the counts trace to all 60,000 rows; `count_label_rounds` fails in the labels and in the check |
| AC8 `#1192.51b72993` | `ac8-budget.test.ts` | release build, 1080p, 200,000 rows: the slowest new bucket, heat's GPU time and both frame times, one reading, judged to a status |
| AC9 `#1192.0d2beb28` | `ac9-taste.test.ts` | the twelve pictures, the zoom's frames and the recorded taste call on exactly them |

AC2 to AC5, AC8 and AC9 have no planted program: the issue's Proof names four, all above.

## The fixtures

- **The world** (AC1): 10,000 points on a 1,440 × 720 u equirectangular map, 40 hot spots and a spread, none but twelve
  within 0.6° of the antimeridian. The twelve stand on both sides of it, 0.02° to 0.10° away, so `antimeridian_drop` loses
  12, 12, 6 and 2 rows at buckets 0 to 3 and none after.
- **The split** (AC2): 120 and 80 rows, each within 0.004 u of its town, the towns 1 u apart, off any map. 40 px is 1.25 u
  at bucket 5 and 0.625 u at bucket 6.
- **The fan** (AC3): 12 rows at (200, 100), `max_bucket: 6`, read at zoom 256.
- **The faces** (AC4): 500 rows at exactly 0°E and 500 at exactly 180°E, 2°S to 2°N, on a globe of radius 10 m,
  `radius: 8`. No camera within 10 radii sees both faces, and the one at 90°E, 3 radii out, sees neither.
- **The heat** (AC6): 1 u a km around (0°, 0°), 800 × 600 u; one point read at zoom 4, and 5,000 points at least 6 σ inside the page, one
  in eight around a hot spot the pan brings into view. The integral sums density × the cell's area on the sphere.
- **The crowd** (AC7): 60,000 rows in plain u three times side by side on 1,920 × 640 u: clusters, 48 px hexes, heat with
  σ = 12 px. 1,049 rows stand at one point with no other within 140 u, so one cluster and one bin count exactly 1,049.
- **The fires** (AC9): 60,000 seeded points in 90 belts and one village of 12 rows 0.9° apart, with no other within 9°,
  which the zoom ends on. The rows are 3.2 u apart and 40 px is 2.5 u at bucket 4, so there each draws on its own, and at
  that bucket's upper edge, just under 32×, each is at its own place, 102 px from the next.
- **The cluster pictures** (AC9): a dot's size is the logarithm of its `count`, 8 px for 1 to 48 px for 60,000. On the plane
  every cluster also has a count label, placed or folded, and each picture is drawn a 65,536th short of a bucket's upper
  edge, where by section 3 every member is at its own cluster's place however late a program glides: buckets 0, 2 and 4,
  just under 2×, 8× and 32×. The globe's three cameras stand as short of the upper edges of buckets 4, 5 and 7, by section
  2's px per u at the nearest point: 4.434, 2.717 and 1.429 radii out.
- **The globe's body** (AC9): a pale gray sphere, unlit, just inside the map's. The dots and the whole of the heat's and the
  bins' ramp stand apart from it, so a person sees where they begin. It is in no other criterion's document.

## The H3 reference

`h3-cells.json` holds the 1,000 points, the cell of each at resolution 4 and each cell's boundary, written by

```sh
node tests/acceptance/1192/h3-cells.mjs <the folder of the h3-js package>
```

from the published package `h3-js`, version 4.5.0. The test checks that the file holds this suite's points. Areas are
worked out in the test from the boundary; the package's own `cellArea` in steradians × R² agreed within 2e-12 when the file
was written.

## Run

```sh
CARGO_TARGET_DIR=<a target folder no other tree uses> node scripts/throttle.mjs test --wait 60 -- \
  node node_modules/vitest/vitest.mjs run --root tests/acceptance/1192 --no-file-parallelism --testTimeout=3600000
```

The suite builds `deep-canvas-render`, `deep-show` and `deep-gpu` (debug and, for AC8, release) under `scripts/lease` with
`CARGO_INCREMENTAL=0`. It runs alone (`lane.json`). AC1 to AC7 read evaluated data and run anywhere the binaries build; AC8
and AC9 draw on macOS's Metal device and are INCONCLUSIVE elsewhere. Typecheck: `node node_modules/typescript/bin/tsc -p
tests/acceptance/1192/tsconfig.json`.

## Readings where the issue leaves a choice

- "Zoomed from 0, from 15 or seeked there": the zooms are lines of one process, in order, and the seek is a process of its
  own, so anything a process keeps between zooms shows. The live view's own path isn't driven.
- "From any camera": six, chosen so the horizon cuts neither face, one face, and part of one.
- "Compared with the merge base": the base refuses the transforms, so it has no reading. The limits are the issue's. A
  load average above the core count, before or after, makes the reading INCONCLUSIVE.
- "Every count label": each cluster and cell has one, placed or folded as labels@1 finds room; the two of 1,049 must be
  placed.
- "Screenshots of ... clusters": a dot of one size says nothing of how many rows it holds, and the issue gives a cluster its
  `count` "for scales and labels", so the pictures use both. The scale is a log because the base has no square root.
- A cluster's dot in document u would double at each bucket while clusters stay about `radius` px apart, so its `size` is px
  (section 1), and the three plane cluster pictures and every frame of the zoom are one document.
- The base draws no `label@1` in a scene, and the issue names no surface for one there, so on the globe the size alone shows
  the count.
- Not driven, because no criterion names it: `weight` as a column, `min_points` above 2, `sum` and `mean`, `size` in km,
  readings already keyed by cell ID, a domain written in the document, the legend's text, a set whose heat is checked by
  `density.conserve`, bins across the antimeridian.

## The taste call

`ac9-taste.test.ts` writes to `target/acceptance/1192/`, from the canvas's own frames: `plane-points.png`,
`plane-clusters-far.png`, `plane-clusters-near.png`, `plane-clusters-close.png`, `plane-bins.png`, `plane-heat.png`,
`globe-points.png`, `globe-clusters-far.png`, `globe-clusters-near.png`, `globe-clusters-close.png`, `globe-bins.png`,
`globe-heat.png`, and the recording as `zoom/0001.png` to `zoom/0121.png`, 1× to just under 32×, 24 frames a bucket. The far
picture is the whole earth at just under 2×, 2,560 × 1,280 px; the near and close ones are 1,280 × 640 px around the village.
It prints their hashes; `zoom`'s is the SHA-256 of its frames' hashes, one a line. No other test reads a picture. The call goes in
`tests/acceptance/1192/TASTE.json`, made by whoever the owner delegates it to, never by this job:

```json
{"issue": 1192, "criterion": "#1192.0d2beb28", "verdict": "looks_right", "who": "…", "when": "2026-12-25T12:00:00Z",
 "screenshots": {"plane-points.png": "<sha256>", "…": "…", "zoom": "<sha256>"}, "note": "…"}
```

No record, or one made on other pictures, is INCONCLUSIVE. `looks_wrong` fails.

## At the base

Not run. `BASE-FAILURE.txt` says what each file would meet, read from the base's source.

The tests of AC1 to AC7 were tried once on a throwaway stand-in written to the surface above, under a stub of the test
runner, to check the tests themselves: all pass on it, with its planted programs failing, and they fail on a globe that
isn't culled, on a map whose distance doesn't wrap and on a glide that jumps. AC9 was tried the same way after its pictures
were redrawn, on a stand-in that only sketches dots: every line was accepted, the last frame held the village's 12 rows at
their own places, and with no TASTE.json it ended INCONCLUSIVE. None of that is evidence about the product. AC8 has only been
typechecked.
