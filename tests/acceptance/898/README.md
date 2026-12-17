# Acceptance tests for #898: maps on the canvas, a geo module with projections, lon/lat columns, great-circle lines and regions whose shared borders draw once

Written first, blind, from issue #898 (its Scope, its Fields, its eleven acceptance criteria, its Proof line and its
Depends on), the design sections it links, and base commit `d9d8601feb` (origin/main, one merge past `6926c9064c`), by a
job that never saw an implementation, a branch or a pull request for it. The implementing agent doesn't edit these files
(AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

## The surface under test

No new binary and no new subcommand. The suite drives five that exist at the base, each extended by the fields below:
`deep-canvas-render geometry` and `raster` (#373, #399), `deep-show run`'s `fn`, `registries`, `geometry`, `eval`,
`input`, `scope`, `ask` and `messages` (#490, #200, #420, #222, #383, #384), `deep-logic`'s `first_party`, `bake`,
`web_plan` and `web_runner` (#190, #416), and `deep-gpu run`'s `view3d` and `live` (#378, #506, #379, #1548).

**Every name marked † is this job's choice**, the smallest the criteria need, because neither the issue nor the design
gives it. The implementer builds exactly these, or a dispute goes to a blind redraft.

### 1. The projection item

```json
"map": {"id": "map", "kind": "projection@1", "name": "Map", "order": "a0",
        "params": {"kind": "albers", "center": [105, 36], "parallels": [25, 47], "scale": 0.1, "placement": "plane"},
        "at": {"pos": [480, 300, 0]}}
```

- Item kind `projection@1`†; `params` holds the issue's five fields by name. `params.kind` is an entry of
  `geo.projection@1`: `equirectangular`, `mercator`, `albers`, `lambert_conic`, `orthographic`. `parallels` is written for
  the two conics only. `placement` is `"plane"` (the default), `{"sphere": {"radius": m}}`† or
  `{"plate": {"plate": "<item ID>", "scale": m per km, "exaggerate": f32}}`†: one-key objects, as transforms are.
- **Where a point lands in 2D†.** The projected center is the item's `at.pos`. A place east of it has a larger x, one
  north of it a smaller y (the page's y runs down): `x = at.x + scale · X`, `y = at.y − scale · Y`, X and Y in km on the
  sphere of radius 6,371.0088 km, relative to the projected center.
- **On a plane in a 3D scene†**: X to +x, north to −z, y = 0. **On a sphere**: the issue's axes (lon 0, lat 0 on +Z, 90°E
  on +X, the north pole on +Y), centred on `at.pos`. **On a plate**: X to +x and north to −z in the plate's own space, at
  `placement.plate.scale` m per km from the plate's origin, y the plate's height there × `exaggerate`.
- **The closed forms** (φ latitude, λ longitude from the center's, radians; R in km):
  equirectangular X = R λ, Y = R (φ − φ₀); Mercator X = R λ, Y = R (ln tan(π/4 + φ/2) − the same at φ₀); Albers and
  Lambert the two-parallel conics, true to scale on their parallels (no rescaling at the center, which the area criterion
  needs); orthographic the perspective from infinity about the center. Equirectangular and Mercator fixtures are centered
  on the equator, where "scale at its center" has one reading. The conics wrap λ into [−180°, 180°).

### 2. Lon/lat columns

```json
"encode": {"x": {"lon": "lon", "lat": "lat", "scale": "geo"}, "y": {"lon": "lon", "lat": "lat", "scale": "geo"}}
```

`x` and `y` each hold the issue's object†, x reading the projected x and y the projected y. `scale: "geo"` is the literal
word: the document's one projection item. A `rule` set writes `x2` and `y2` the same way over its second pair of columns
(`lon2`, `lat2`)†. A set's line takes `params.geodesic: "great_circle" | "rhumb"`† (beside `mark`), great circle by
default; the fixtures leave it out. Columns are `f64`.

The two line fixtures, in `marks@1` sets: `route`, `mark: "path"`, two rows (−10, 60) and (10, 60), key `stop`; and
`dateline`, `mark: "rule"`, one row from (170, 0) to (−170, 0), key `leg`. Both draw with
`paint: {"stroke": {"role": "ink", "width": 1}}`. `path@1` in lon/lat is not under a criterion and not driven here.

### 3. The regions set

```json
"land": {"id": "land", "kind": "marks@1", "name": "Provinces", "order": "b0", "params": {
  "mark": "regions", "shapes": "land_shapes",
  "columns": {"realm": {"from": "land_shapes", "column": "realm"}},
  "transforms": [{"periods": {"by": "period", "at": 1, "mix": "hold"}}],
  "encode": {"role": {"column": "realm", "scale": "realms"}},
  "borders": [{"by": "realm", "paint": {"stroke": {"role": "border", "width": 4}}},
              {"by": "key", "paint": {"stroke": {"role": "thin", "width": 1}}}],
  "ghost": {"paint": {"stroke": {"role": "ghost", "width": 2}}}}}
```

- `shapes` names an entry of the document's `assets`: `{"land_shapes": {"sha256": "<hex>", "license": {…}}}`.
- `columns` names the columns the set reads from the asset's table in the base's `{from, column}` form, `from` the asset
  ID†. Two columns are always there and never listed†: `key` (the region's key, a string) and `period` (the row's `from`).
  The set writes no `n` and no `key`.
- `by: "period"` reads a row as the one with the greatest `from` at or before `at`. A document channel keys `at` through
  `items/land/params/transforms/0/periods/at`, as #167's do.
- `borders: []` strokes nothing. An arc takes the paint of the **first entry of `borders` it meets**† and no other, so it is
  stroked at most once; an arc on the layer's outside meets every entry. `ghost` strokes an arc that met the first `by`
  entry that isn't `key`† in the period before and meets it no longer. The set draws fills, then the ghost, then borders†.
- The set reads its points through the document's projection item. Region edges and arcs run straight between projected
  vertices.

### 4. The bytes of `geo.shapes@1`†

The issue gives the contents; these are the bytes. Little-endian; a section starts at the next multiple of 8, zero
padded, in this order. Offsets are from the file's start.

| Offset | Type | Field |
|---|---|---|
| 0 | 8 bytes | `GEOSHAP1` |
| 8 | u32 | version, 1 |
| 12 | u32 | A, arcs |
| 16 | u32 | P, points of all arcs |
| 20 | u32 | G, regions |
| 24 | u32 | Y, polygons |
| 28 | u32 | Q, rings |
| 32 | u32 | F, arc references of all rings |
| 36 | u32 | N, table rows, one per (region, period) |
| 40 | u32 | C, table columns |
| 44 | u32 | T, text bytes |
| 48 | 16 bytes | zero |

| Section | Type | Holds |
|---|---|---|
| `arc_start` | u32 × (A + 1) | each arc's first point; the last is P |
| `points` | f64 × 2P | lon, lat in degrees; an arc holds both its ends |
| `region_polygon` | u32 × (G + 1) | each region's first polygon |
| `polygon_ring` | u32 × (Y + 1) | each polygon's first ring: the outer ring, then its holes |
| `ring_ref` | u32 × (Q + 1) | each ring's first arc reference |
| `refs` | i32 × F | arc i forward as i + 1, backward as −(i + 1); a ring closes on itself |
| `region_key` | u32 × (G + 1) | each key's first byte in `text` |
| `region_row` | u32 × (G + 1) | each region's first table row; its rows run in order of `from` |
| `periods` | f64 × 2N | each row's `from` and `to` (`to` excluded) |
| `columns` | 16 bytes × C | u32 name offset in `text`, u32 name length, u32 type (0 f64, 1 f32, 2 i32, 3 str), u32 byte offset of its values |
| values | per column, each 8-aligned | N values of the type; a str is u32 offset, u32 length in `text` |
| `text` | u8 × T | UTF-8 |

A region's neighbours are the regions whose rings name the same arc; an arc named once has the outside on its other
side.

### 5. `deep-canvas-render`

The asset's bytes sit in the line's `store` folder as `<sha256>`, as an image's do. Every line takes the base's fields;
`look` is #373's role map.

| Call | What the tests send | What they read |
|---|---|---|
| `geometry` on the projection | `{doc, item: "map", t, look, forward: [[lon, lat], …], inverse: [[x, y], …]}`† | `forward: [[x, y] \| null, …]`, `inverse: [[lon, lat] \| null, …]`†: document u, in f64 as the registry's entry computes them before anything is written as f32; `null` outside the entry's domain (Mercator past 85.0511°, orthographic's far side) |
| `geometry` on a path or rule set | `{doc, item, t, look, view: {zoom}}`† | the base's `subpaths: [{points}]`: the drawn pieces after the split at `view.zoom`'s bucket, in document u |
| `geometry` on a regions set | `{doc, item: "land", t, look, view: {zoom}, store}` | `strokes: [{arc, by, ghost}]`†, one entry per stroke drawn, `arc` the arc's index from 0, `by` the border's `by` (or the ghost's), `ghost` a bool; `rows: {<key>: {columns, opacity}}` as the base answers a mark set's |
| `raster` | `{out, doc, look, t, view: {zoom}, antialias, store}` | the PNG |
| `planted` | on `geometry` and `raster`: `straight_geodesic`, `strokes_each_ring`, `ghosts_every_border` | |

### 6. `deep-show run`

Shape bytes sit in the scenario's evidence store (`<2 hex>/<62 hex>`), as every asset's do.

| Call | What the tests send | What they read |
|---|---|---|
| `registries` | | the row `geo.projection@1`: `entries: [{name, kit}]`, every entry's kit PASS, and `planted: [{name: "inverse_off"†, result}]`, whose one failing rule is `round_trips`† with a `message` naming `inverse_off` (the shape #227 reads of `graph.layout@1`) |
| `fn` | `{expr: "geo_km(0, 0, 90, 0)", at: [0]}`; `{expr: "geo_km(lon1, lat1, lon2, lat2)", at: [{lon1, lat1, lon2, lat2}, …]}` | `values` |
| `eval` | `{doc, t, rows: {"land": ["realm"]}, data_hash: true}` | #900's `rows: {"land": [{key, realm}]}` and `data_hash` |
| `ask`, `messages` | `ask {panel, session, words, pointer}` over the regions | the message's `attachment.handles`: `["doc:<doc>#land#<key>"]` |
| `input`, `scope` | a press on the point control; the scope | `appended[].value.geo: [lon, lat]`; `state.camera.target` |
| `geometry` | `{doc, items: ["places", "land"]}` in a 3D scene | `places`: `rows: {<key>: {place: {x, y, z}}}`†, world metres. `land`: `positions` and `indices` as a built item's, world metres, tessellated for the document's own camera over its own `size` |

- **The point control**: `"aim": {"kind": "point", "class": "document", "label", "role": "application", "on": {"geo": "map"}}`.
  Its entry's value holds `geo` (f64) beside the fields #540 gave it. The camera control:
  `"jump": {"class": "viewer", "role": "button", "verb": "camera.goto", "goto": {"to": "aim", "ease": 0.4}}`.
- **A 3D mark set†**: `places` is a `marks@1` `point` set in a `scene` document, its x and y encoded as in 2 above; the
  projection's placement puts each row in the world.

### 7. `deep-logic`: the library†

A first-party pack (any name) carries in its `libs` the library `geo.sphere@1.0.0`†, listed by `first_party` with its
`asset`, exporting `geo_km` and `geo_bearing`, each `(param f64 f64 f64 f64) (result f64)` in the closed function's
argument order, with the fixtures a library needs to link. The test's program links `{name: "geo.sphere@1.0.0", asset}`,
imports `lib:geo.sphere` `geo_km` and `geo_bearing`, and writes their results as f64 arrays. It is baked here and in
headless Chrome (#190's `inChrome`), and every value's 8 bytes are compared with `fn`'s.

### 8. `deep-gpu run`

- **`view3d`** (criteria 9 and 11): `assets: {<sha256>: path}` holds the shape file too. Regions on the plate go through a
  projected inset: `{"kind": "inset@1", "params": {"size": [800, 800], "px_per_unit": 2, "content": {"land": {"kind":
  "marks@1", "order": "a0", "role": "data", "params": {…the regions set…}}}, "project": {"onto": "cone", "from": "down",
  "depth": "auto", "fade": {"edge": 0, "angle": 75}}}}`. A regions set in a projected inset's content is drawn **where the
  document's projection puts it on the plate†**: the plate point (x, z) m falls on texel
  ((x − at.x + size[0]/2) · px_per_unit, (z − at.z + size[1]/2) · px_per_unit).
- **`live`** (criterion 10): `assets` as `view3d` takes them†, `events` with #1548's `pan` and `zoom`, `frames[].cpu_ms` and
  `frames[].gpu_ms` as at the base. The session row adds `simplified: [{item, bucket, ms, ui_thread}]`†: one row per zoom
  bucket simplified in the run, `ms` its wall time, `ui_thread` whether it ran on the UI thread.

### 9. Planted programs

| Name | Where | Criterion | The wrong program | The failure names |
|---|---|---|---|---|
| `inverse_off`† | `geo.projection@1`'s kit, listed by `registries` | 1 | an entry whose inverse is off by 1e-6° | `inverse_off` |
| `straight_geodesic`† | `deep-canvas-render geometry`, `raster` | 3 | a lon/lat line drawn as straight segments between its projected ends | `route` |
| `strokes_each_ring`† | the same | 4 | each region strokes its own ring, so a shared arc is stroked once per side | `arc 0` |
| `ghosts_every_border`† | the same | 5 | the ghost strokes every arc that was a border in the period before, still one now or not | the count `15 arcs` |

Each changes nothing else; any other value stays `bad_input`.

## Criteria and tests

| Criterion | File | What fails a wrong program |
|---|---|---|
| 1 `#898.d3f4bc7c` | `ac01-projections.test.ts` | Mercator's y, Albers' cell area (4,000 boundary points, shoelace), Lambert's two scale factors by central differences, the hidden and the drawn rim of orthographic, five round trips of 10,000 seeded points; the kit, with `inverse_off` |
| 2 `#898.93647072` | `ac02-distances.test.ts` | the two distances; 64 pairs whose `geo_km` and `geo_bearing` bits are equal in `fn`, the library on this Mac and the library in headless Chrome |
| 3 `#898.3dabfb69` | `ac03-great-circle.test.ts` | the line at 0° and its farthest stray at zoom 4, its ink at 0°, with `straight_geodesic`; the two pieces and the empty columns between them |
| 4 `#898.922fb243` | `ac04-shared-edge.test.ts` | every pixel inside the union at eight buckets; one stroke per arc at each, the shared arc's translucent stroke laid once in the picture, with `strokes_each_ring` |
| 5 `#898.53687de8` | `ac05-realm-borders.test.ts` | the arcs stroked in both periods, with `ghosts_every_border`; the color at each arc's middle and each province's center |
| 6 `#898.9dfec4bd` | `ac06-period-switch.test.ts` | the center cell's color in frames 59 and 60; `data_hash` and realms of 120 frames in order and shuffled |
| 7 `#898.b36ea5c6` | `ac07-enclave.test.ts` | the handles of three asks |
| 8 `#898.e16afb36` | `ac08-point-and-goto.test.ts` | two clicks at pixel centers, against Albers' inverse written here, and the view after the ease |
| 9 `#898.51c0394e` | `ac09-sphere-and-plate.test.ts` | three places on the sphere and a 30° cell's triangles; three places on the cone; the cast field against the 2D map |
| 10 `#898.893b7b46` | `ac10-budget.test.ts` | an unoptimized run must draw every frame and simplify each bucket once off the UI thread; then one release reading |
| 11 `#898.c73eeb4c` | `ac11-taste.test.ts` | no recorded call on exactly this run's twelve pictures |

Every expected value comes from `closed-forms.ts` or the issue's numbers, never from the product. `shapes.ts` writes `geo.shapes@1` bytes by the table in section 4. `twins.json` maps each criterion to its planted program; criteria 2, 6, 7, 8, 9 and 10 have none in the issue's Proof line and none here.

## Run

```sh
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs test --wait 60 -- \
  node node_modules/vitest/vitest.mjs run --root tests/acceptance/898 --no-file-parallelism --testTimeout=600000
rm -rf tests/acceptance/898/node_modules
```

It runs alone (`lane.json`). Criterion 2 needs macOS arm64 and Chrome, criteria 9 to 11 a Metal device. Criterion 10 takes one reading: with a load above the core count it is INCONCLUSIVE, whatever the numbers say.

## Choices and what is out of reach

- Equirectangular and Mercator fixtures sit on the equator, where "scale at its center" has one reading. No test holds an off-equator center of either.
- The stray in criterion 3 is measured at right angles to the drawn segment, with 0.001 px left for f32.
- The grid's `periods` hold two periods, 1 and 2; a channel carries `at` from 1 to 3 over 2 s, so frame 60 is the first with `at` = 2.
- `geo_bearing` is held only to equal bits; the issue gives no value for it.
- "Compared with the merge base" has no reading in criterion 10: the base draws no regions. The limits are the issue's.
- Not driven, because no criterion names it: `rhumb`, a path item in lon/lat, regions on `placement: plane` in 3D, labels, templates and relations reading a projected place, a pack that adds a projection.

## The taste call

`ac11-taste.test.ts` writes `great-circle.png`, `squares-<zoom>x.png` for the eight buckets, `grid-period-1.png`, `grid-period-2.png` and `sphere.png` to `target/acceptance/898/` and prints their hashes. The call goes in `tests/acceptance/898/TASTE.json`, made by whoever the owner delegates it to, never by this job:

```json
{"issue": 898, "criterion": "#898.c73eeb4c", "verdict": "looks_right", "who": "…", "when": "2026-12-16T21:00:00Z",
 "screenshots": {"great-circle.png": "<sha256>", "…": "…"}, "note": "…"}
```

No record, or one made on other pictures, is INCONCLUSIVE. `looks_wrong` fails.

## At the base

`BASE-FAILURE.txt` holds the run of `ac03`, `ac04` and `ac05` at `d9d8601feb`: all six tests fail, two on the missing `geo` module and four on the
shape asset the base can't read. The other eight files weren't run there.

The base reads a set's `{from, column}` table columns from a line's `evidence` store and images from its `store`. Section 5
puts the shape file in `store`, so a regions set's columns are read from there.
