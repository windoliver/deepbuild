# Acceptance tests for #1778: modeling options proved, each with a planted twin

Written first, from issue #1778 (its scope, the rules it states for bevel `shape`, `clamp`, creases, `crease_angle`,
`boundary`, `uv`, normals `weight` and `keep_sharp`, `box {size}` and `sphere`, its eight acceptance criteria and
its proof line), the design sections it links, its oracle page, #440's suite, and base commit `6f374693a` ("Merge
pull request #4108 …"), by a job that never saw an implementation; none existed. The implementing agent doesn't
edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

What was read:

- Issue #1778 and its oracle page (`doneright/oracles/issues/1778.md` in `DeepBuildAI/deepbuild`, branch
  `doneright`): upstream tests for 4 of 8 criteria, none runnable on our output with no engine. An upstream modeling
  tool's bevel operator specs (profile 0.25 and 1.0 at several segment counts, each compared with an expected mesh)
  for AC1; its simple and creased subdivision modifier cases for AC3 and AC4; an upstream engine's area- and
  angle-weighted normal tests, checked against exact expected vectors, for AC6. Their method is ported, not their
  data: each fixture here states the curve, the rule or the weights and checks points and vectors against them,
  computed in the test. AC2, AC5, AC7 and AC8 have no upstream test (the page says so).
- `docs/canvas-primitives.md`: Modifier: bevel, Modifier: subdivide, Modifier: normals and Builder: uv (the four
  sections the issue links, printed by `node scripts/design-section.mjs --issue 1778`; the rules the issue states
  are already in them), Builder (the builders and their params: `lathe {outline: [[r, y, smooth]], segments, caps:
  none | flat | cut}`, `extrude {outline, depth}`, `ball {radius, segments}`, `plate {grid, size}`, `hull {points ≤
  4,096 | of: ID[#part]}`), Builder `hull` (one closed part `hull`, "whose true shape is the hull, one convex
  piece", `hull.flat {item}`, a declared bound of n vertices smooth and 6n − 12 flat, natural uv0 is box), Builder:
  shading (`shade: smooth | flat`, and Modifier: normals' `by_angle {angle}`), Modifier: store (`domain: point`,
  `field`).
- `tests/acceptance/440/`: README, `helpers.ts`, `reference.ts` and its tests: the `geometry` call on `deep-show
  run`, builder rows, `declared`, `estimate_only`, welded positions, scenario `planted` values each reachable only
  there, refusals at check, and its 120-point crystal (`fixtures/parity/geometry/hull-cube.scene`, copied here as
  `fixtures/crystal-120.json` since AC8 names it).
- At the base, to learn call shapes only: `crates/deep-show/src/geometry.rs` (the row: `declared {vertices, points,
  edges, faces}`, `positions`, `normals`, `indices`, `faces`, `parts`, `uv0`, `attributes`, `true_shape`),
  `crates/deep-show/src/main.rs` (how the scenario reads `planted`) and `crates/deep-canvas-scene3d/src/{stack,
  builders,hull,uv,spec}.rs` (param names and forms).

## What the base already does, which these tests don't credit

At the base, every option the issue lists is a field that check accepts: `mod.bevel@1` reads `shape`, `limit`,
`angle`, `parts` and `clamp`; `mod.subdivide@1` reads `scheme`, `creases`, `crease_angle`, `boundary` and `uv`;
`mod.normals@1` reads `mode`, `angle`, `weight` and `keep_sharp`; builders read `shade: {by_angle}`, `uv0` and
`uv_scale`; `hull@1` reads `of: ID#part`. None of the fifteen planted names below exists. So every test that runs a
planted program fails at the base on the scenario's refusal of an unknown `planted`, and the other tests measure the
base's own output against the rules; `BASE-FAILURE.txt` records which of them pass there.

## Run them

Each file builds `deep-show` in the `full` set (`cargo build --locked --bin deep-show --no-default-features
--features full`, honouring `CARGO_TARGET_DIR`, with `CARGO_INCREMENTAL=0` and `CARGO_PROFILE_DEV_DEBUG=0` unless
set), once, copies it out under its own name in a temporary folder, and fails each test if the build failed. So
the folder runs alone, one file at a time; `lane.json` says so.

```sh
npm ci                          # once, if node_modules is missing
DEEP_LEASE_WAIT=90 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 scripts/lease node node_modules/vitest/vitest.mjs run --root tests/acceptance/1778 --no-file-parallelism --testTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/1778/tsconfig.json
```

Each test writes its scenario's evidence store into its own temporary folder and deletes it. Node built-ins and
vitest only. A run with `--root tests/acceptance/1778` leaves Vitest's cache in
`tests/acceptance/1778/node_modules/.vite`; delete it. Every test is CPU only and runs anywhere; no criterion has a
time budget.

## The surface under test

Everything #440's README defines for `deep-show run` and its `geometry` call holds unchanged: documents as an agent
sends them, builder rows with `positions`, `normals`, `indices`, `faces` (one face ID per triangle), `parts` (part
name → triangle indices), `uv0` (one [u, v] per position), `attributes` (name → `{domain, type, values}`),
`declared {vertices, points, edges, faces}`, `estimate_only` (`builds: 0`), welding at 1e-6 m, and refusals at check
(`deep_show` outcome `refused` with an error issue whose `path` is `items/<id>` or under it). This suite adds **one
row field it reads** (`true_shape`), **three refusals** and **fifteen planted names**. No new call, no new binary.
Every name below the issue doesn't give is this job's invention.

### Documents

- `mod.bevel@1 {width, segments, shape, limit: angle | parts | all, angle, parts: [part], clamp}`, as the design
  gives it.
- `mod.subdivide@1 {levels, scheme: catmull_clark | loop | simple, creases: {named part → 0..1}, crease_angle,
  boundary: smooth | sharp_corners, uv: linear | keep_corners | smooth}`.
- `mod.normals@1 {mode: weighted | by_angle, angle, weight: area | angle | both, keep_sharp}`; on a builder `shade:
  "flat"` or `shade: {by_angle: {angle}}`.
- On a builder `uv0: "natural" | "sphere" | "box" | {box: {size}} | {planar: {axis}} | {cylinder: {axis}}` and
  `uv_scale`, as #440's README writes them.
- `mod.store@1 {name: "distance", domain: "point", type: "f32", field: "distance"}`: the distance from the item's
  origin, kept as a point attribute.
- `slab@1 {size}` is centred on x and z and stands on y = 0, and names its upward faces' part `top` and its side
  faces' part `side` (#440).
- `hull@1 {points}` or `hull@1 {of: "crate#side"}`, with `uv0` and `shade` as any builder.

### Rows: `true_shape`

A builder row's `true_shape` is a list of pieces; a convex piece is `{"convex": [[x, y, z], …]}`, its corners in
item metres. AC8 reads a hull's: exactly one piece, convex, whose corners weld to the hull's 8 corners.

### Refusals at check

A refusal's issues are read from the whole list the reply stores at `issues_evidence` in the scenario's evidence
store (#393's reply cuts its inline `issues`; the base cuts the 4,097-point hull's one issue from the reply): the
file `<evidence>/<sha[0..2]>/<sha[2..]>`, whose SHA-256 must be its name, as the store keeps it.

- `levels` past 3 on `mod.subdivide@1`: `deep_show` outcome `refused`, with an error issue whose `path` is under
  `items/<id>` and whose issue (path or fields) contains `levels`. Nothing builds: a `geometry` call on the document
  after the refusal reports no build (`builds` absent or 0) and no row with positions.
- A hull `of` a part whose points span no volume: an error issue `hull.flat` under `items/<id>` (#440's).
- A hull of more than 4,096 points: outcome `refused`, with an error issue under `items/<id>` that holds the count
  (`4097`, or `4,097`) in its fields or message. Its code isn't fixed.

### `deep-show run`: scenario `planted` values added (each reachable only there)

| Value | The wrong program | Criterion | What its failure names |
|---|---|---|---|
| `bevel_always_round` | `mod.bevel@1` draws the quarter circle whatever `shape` is | AC1 (issue-named) | `cube_quarter: the edge along z at x+ y+` and `u^r + v^r` |
| `bevel_ignores_parts` | `mod.bevel@1` with `limit: parts` bevels every edge, ignoring `parts` | AC2 (issue-named) | `cube_top: the bottom plane y = 0 keeps … m², not 1 m²` |
| `bevel_ignores_clamp` | `mod.bevel@1` keeps its full width with `clamp` on | AC2 (issue-named) | `thin: the top plane y = 0.04 keeps … m², not 0.9216 m²` |
| `subdivide_always_catmull_clark` | `mod.subdivide@1` runs Catmull-Clark for every `scheme` | AC3 (issue-named) | `tetra: 14 welded points`, and `cube1:` points off the cube's surface |
| `subdivide_crease_fraction_sharp` | `mod.subdivide@1` treats every crease above 0 as sharp | AC4 (issue-named) | `top02: the edge along z at x− y+: its new point` |
| `subdivide_ignores_crease_angle` | `mod.subdivide@1` ignores `crease_angle` | AC4 (issue-named) | `angle60:` points `by the edge along …` off the cube's surface |
| `subdivide_ignores_boundary` | `mod.subdivide@1` ignores `boundary` | AC5 (issue-named) | `boundary: ` |
| `subdivide_ignores_uv` | `mod.subdivide@1` ignores `uv` | AC5 (issue-named) | `uv: ` |
| `subdivide_drops_point_attribute` | `mod.subdivide@1` drops a point attribute | AC5 (issue-named) | `point attribute distance` |
| `normals_area_only` | `mod.normals@1` weights by area whatever `weight` is | AC6 (issue-named) | `prism_angle:` and `prism_both: the cap corner between the 4 m leg and the 5 m side at (…)` |
| `normals_ignore_keep_sharp` | `mod.normals@1` ignores `keep_sharp` | AC6 (issue-named) | `prism_keep: keep_sharp: true: the corner at (…)` |
| `normals_split_at_30` | `mod.normals@1 {mode: by_angle}` splits at a fixed 30° whatever `angle` is | AC6 (issue-named) | `lathe31: the side corner at (…)` |
| `uv0_normalized_per_part` | every builder's uv0 normalized to 0..1 across each item | AC7 (issue-named) | `planar:`, `boxed:`, `can:` and `globe:` |
| `hull_part_reads_whole_item` | `hull@1 {of: ID#part}` reads the whole item | AC8 (issue-named) | `top_hull:` (presented, not refused with `hull.flat`) |
| `hull_no_cap` | `hull@1` takes any number of points | AC8 (issue-named) | `big4097:` (presented, not refused) |

## Fixtures

`fixtures/crystal-120.json` holds #440's 120-point crystal (the unit cube's 8 corners, 100 seeded points inside it
and 12 on its faces) as #440's fixture lists them at the base. Every other document is generated in its test file;
the 4,097 points of AC8 are mulberry32 seed 1778 in [0, 1]³, rounded to 1e-6. The CPU references are
`reference.ts`: welding, topology, triangle area and volume; a mesh's face edges (a face's diagonals left out);
the design's quad counts; Catmull-Clark with semi-sharp creases (a crease c is a sharpness 10c²; an edge at 1 or
more takes the midpoint and passes on its sharpness less 1; one under 1 blends the smooth and midpoint rules by its
sharpness; a point on two creased edges blends the smooth and crease rules by their mean sharpness, on three or
more the smooth and corner rules); one Loop level on a closed triangle mesh (β = (5/8 − (3/8 + cos(2π/n)/4)²)/n;
edge points 3/8 and 1/8); the smooth, edge and crease rules on scalar values; the bevel exponent r = 2s ÷ (1 − s);
a triangle's UV stretch; a seeded generator; and names for a box's edges.

## Criteria to tests

IDs are the first 8 hex digits of SHA-256 of each criterion's text, trimmed, with whitespace collapsed and the
leading `- [ ] ` dropped (#607's command, as #305's README gives it, with the issue's eight criterion lines on
stdin). Each test's name starts with `AC<n> #1778.<id>`. Where a criterion names a wrong program, the test runs it
through `planted` and asserts it fails naming what the criterion says.

| ID | Criterion | Tests, what each asserts, and the wrong programs |
|---|---|---|
| AC1 `#1778.d8958bf2` | Bevel shape 0.25 and 1 on a 1 m cube, `limit: all`, `angle` 100°; planted always-round fails naming the edge | `bevel-shape.test.ts` (3): at width 0.1, 4 segments, shape 0.25, every one of the 12 edges has at least segments − 1 = 3 profile points at each end, and every profile point satisfies u^r + v^r = 1 with r = 2/3 (asserted from 2s ÷ (1 − s)) within 1e-9, no vertex outside the cube; at shape 1 with 2 segments each edge end has its profile point, each on the original edge within 1e-9 m; `bevel_always_round` fails naming `the edge along z at x+ y+`. Wrong programs: a round profile at every shape; `limit: all` read as the 100° angle (no edge bevels); a chamfer; a profile off the square corner at shape 1 |
| AC2 `#1778.c625bbbc` | `limit: parts, parts: [top]` keeps 0.64 m² on top and 1 m² below; `clamp` keeps 0.9216 m² in each plane of a 1 × 0.04 × 1 m slab with no vertex outside; planted twins fail naming the plane and its area | `bevel-limit-clamp.test.ts` (3): the triangles lying in each plane cover (1 − 2 × 0.1)² = 0.64 m² on the cube's top and 1 m² on its bottom, and (1 − 2 × min(0.1, 0.04 ÷ 2))² = 0.9216 m² on each of the slab's two 1 × 1 m planes, each within 1e-9 relative; no slab vertex lies outside its box; `bevel_ignores_parts` fails naming the cube's bottom plane and the area it keeps; `bevel_ignores_clamp` fails naming the slab's top plane and its area. Wrong programs: parts ignored; clamp ignored; a clamp to another length |
| AC3 `#1778.0ce17a6c` | One `loop` level on the tetrahedron hull; `simple` declares then builds 26/48/24 and 386/768/384 on the surface; `levels: 4` refused; planted Catmull-Clark-for-every-scheme fails both | `loop-simple.test.ts` (3): the hull of (±1, ±1, ±1) under one loop level has 10 welded points, 24 edges and 16 faces, and its points are one loop level's (old corners at a quarter, new points 0.5 m out on the six half-axes) within 1e-9 m; the 1 m cube under `simple` at levels 1 and 3 declares (with `estimate_only`, `builds: 0`) and builds 26/48/24 and 386/768/384 points, edges and faces, every welded point on the cube's surface within 1e-12 m; `levels: 4` is refused naming `deep4` and `levels`, and nothing builds; `subdivide_always_catmull_clark` fails naming `tetra: 14 welded points` and `cube1:` points off the surface. Wrong programs: one scheme for all; β = 3 ÷ 8n in place of Loop's own; counts from the build; a level cap past 3 or a refusal at build |
| AC4 `#1778.7c4d1d16` | `creases: {top: 0.2}` under one Catmull-Clark level; `crease_angle` 60° and 120°; planted twins fail naming the edge | `creases.test.ts` (3): the semi-sharp reference (asserted to give 0.075 m, 2/15 m and 11/60 m) and the build agree at each top edge's new point and each top corner within 1e-9 m; with `crease_angle: 60` every welded point of two levels lies on the cube's surface within 1e-9 m (a failure names the nearest cube edge); with `crease_angle: 120` each corner after one level is 2/9 m in from its three faces within 1e-9 m; `subdivide_crease_fraction_sharp` fails naming `top02: the edge along z at x− y+: its new point`; `subdivide_ignores_crease_angle` fails naming `angle60:` and `by the edge along`. Wrong programs: a crease under 1 made sharp or smooth; c read as the sharpness; a corner blended by the wrong weight; crease_angle ignored or inverted |
| AC5 `#1778.f0c4e237` | `boundary` on a 3 × 3 plate; `uv` and a stored attribute on a lathe tube; planted twins fail naming the field | `boundary-uv.test.ts` (4): the plate's four corners stay under `sharp_corners` and move to the edge-only rule's (a + 6v + b)/8, 0.125 m in along both sides, under `smooth`, within 1e-9 m; on the tube's middle ring every vertex reads v = 1 and `distance` = 1.118034 under `linear` and v = 1.125 and 1.281198 under `keep_corners` and `smooth` (from the smooth rule, asserted), and every copy at the bottom end of its UV seam reads v = 0, 0 and 0.125, each within 1e-6; `subdivide_ignores_boundary` fails naming `boundary: `, `subdivide_ignores_uv` naming `uv: `, `subdivide_drops_point_attribute` naming `point attribute distance`. Wrong programs: one boundary rule for both; one uv rule for all three; UVs smoothed across the seam; the attribute dropped or interpolated linearly under every rule |
| AC6 `#1778.388fe600` | Normals weights at the prism's cap corner; `keep_sharp: true`; `by_angle` and `shade: by_angle` at 29° and 31° on a 12-sided lathe; planted twins fail naming the corner | `normals-weights.test.ts` (4): on a flat-shaded 4-3-5 prism 1 m deep (caps found from its welded points), every vertex at each cap's corner between the 4 m leg and the 5 m side has a normal at the weighted rule's angle from the cap's normal (asserted 26.565°, 57.067°, 50.671°) within 0.001° under `area`, `angle` and `both` with `keep_sharp: false`; with `keep_sharp: true` every corner keeps its triangle's normal within 0.001°; on the 12-sided lathe every side corner is 0° from its face's normal at 29° and 15° at 31°, staying in the ring's plane, under `mode: by_angle` and under the builder's `shade: by_angle`; `normals_area_only` fails naming the cap corner on `prism_angle` and `prism_both`, `normals_ignore_keep_sharp` naming `prism_keep`'s corner, `normals_split_at_30` naming `lathe31`'s side corner. Wrong programs: per-triangle weights; angle in degrees; keep_sharp ignored; a fixed split angle; shade: by_angle not the modifier's rule |
| AC7 `#1778.ca2b0bd4` | `planar` and `box {size}` spans across a slab's top; `natural` on a lathe and `sphere` on a ball keep density; planted normalized uv0 fails naming the part | `uv0-projections.test.ts` (2): on the 2 × 0.5 × 3 m slab's top face `planar {axis: y}` at `uv_scale: 0.5` spans 4 by 6 and `box {size: 0.25}` spans 8 by 12, within 1e-9; every side triangle of a 32-segment lathe cylinder of radius 0.5 m under `natural`, and every triangle of a 32-segment UV ball of radius 0.5 m with a corner on its equator under `sphere`, has both singular values of its surface-to-uv0 map within 3% of 1; `uv0_normalized_per_part` fails naming `planar`, `boxed`, `can` and `globe`. Wrong programs: uv0 per part 0..1; size or uv_scale ignored or inverted; sphere in radians |
| AC8 `#1778.014b6d56` | A hull `of: crate#side`; `#top` refused; the 4,096-point cap; the crystal's declared counts; planted twins fail naming the item | `hull-inputs.test.ts` (4): the hull of `crate#side` on a 1 × 0.5 × 2 m slab welds to the slab's 8 corners, has 12 triangles, is one closed mesh, 1 m³ within 1e-12 relative, one part `hull` holding every triangle, one `true_shape` piece `convex` on those 8 corners, and its `uv0: natural` equals its `uv0: box` value for value (the positions equal first); a hull of `crate#top` is refused with `hull.flat` at `items/top_hull`; 4,096 points build one closed mesh, 4,097 are refused naming `big4097` and 4097; with `estimate_only` (`builds: 0`) the crystal declares 120 vertices smooth and 6 × 120 − 12 = 708 flat; `hull_part_reads_whole_item` fails naming `top_hull`, `hull_no_cap` naming `big4097`. Wrong programs: `of` reads the whole item; no cap; a declared count from the build |

## Readings where the issue and design leave a choice

- **Profile points and the edge's ends** (AC1). A vertex lies on an edge's profile when it lies beyond the cube
  shrunk by the width on exactly two axes; those two axes and their sides name the edge (`the edge along z at x+
  y+`), the third axis's side names its end. u and v are its two offsets beyond the shrunk cube over the width,
  which are the design's "offsets from the edge's inset point toward its two faces". The profile's two end points
  on the large faces (u or v = 0) satisfy the curve trivially and aren't counted; "all 12 edges round" is at least
  segments − 1 profile points at each end of each edge. Corner patches (beyond the shrunk cube on three axes) aren't
  held to anything but lying inside the cube. "On the cube's original edge" is both of the point's outside
  coordinates on the cube's faces, within 1e-9 m.
- **The clamp slab's bevel** (AC2) is the issue's `width: 0.1`, `clamp: true` with 4 segments (the cube's count) and
  the default `limit: angle` of 30°, under which its 90° edges all bevel. "The shortest edge a bevel slides along" is
  the slab's 0.04 m edges, so the width is 0.02 m. **A plane's area** is the summed area of the triangles whose
  three vertices lie in it within 1e-9 m. "Naming the plane and its area" is a failure that says which plane, its
  axis value and the area it keeps.
- **The tetrahedron** (AC3) is a `hull@1` of the four points, as the issue says, with `mod.subdivide@1 {scheme:
  loop, levels: 1}`. Edges and faces are counted on welded positions with a face's diagonals left out, as #440's
  are; a loop face is one triangle. **"Refused at check … with 0 builds"** is the `deep_show` refusal and no build on
  a `geometry` call after it.
- **"Naming the edge"** (AC4). For the 0.2 crease, the failure names the top edge whose new point is missing. For
  the 60° cube, an off-surface point is named by the cube edge it lies nearest. `crease_angle` compares the angle
  between two faces' normals (90° on a cube); the interior angle is 90° there too. **A corner on three creased
  edges**, which the issue doesn't state, takes the corner rule blended by their mean, as two do; at the 60° cube's
  sharpness of 10 that is the corner rule.
- **The plate** (AC5) is `plate@1 {grid: [3, 3], size: [3, 3]}`; its corners and 1 m spacing are read from the same
  plate unsubdivided, so the test doesn't fix which plane it lies in. **The lathe tube** is `lathe@1 {outline:
  [[0.5, 0, true], [0.5, 1, true], [0.5, 3, true]], caps: none}` at the default 32 segments; the smooth flags only
  keep each ring's vertices shared. **Its middle ring** after one level is every vertex between y = 0.75 and 1.5 m
  (the old ring's points and its edges' new points, all at y = 1.125; the bands' new points are at 0.5 and 2 m).
  **Its UV seam** is the welded points with more than one uv0; its bottom end is the lowest. **"Naming the field"**
  is a failure that names the param the wrong program ignores (`boundary: …`, `uv: …`) or the point attribute it
  drops (`point attribute distance`, the attribute stored from `field: distance`).
- **The prism** (AC6) is `extrude@1 {outline: [[0, 0], [4, 0], [0, 3]], depth: 1, shade: flat}`. Its caps are found
  from its 6 welded points (two 3-4-5 triangles 1 m apart), so the test doesn't fix the extrusion's axis. "The cap
  corner between the 4 m leg and the 5 m side" is the cap's vertex at the end of both, on each cap; its expected
  normal weights each face that meets there (the cap, the 4 × 1 m side and the 5 × 1 m side) by its whole area, its
  corner angle in radians, or both. **"Keeps its face's normal"** is every triangle's three corner normals within
  0.001° of its winding's normal. **The 12-sided lathe prism** is `lathe@1 {outline: [[1, 0], [1, 1]], segments:
  12, caps: flat}`; its side corners are the corners of triangles whose normal is horizontal; "turns 15° toward the
  neighbouring side" is 15° from the face's normal while staying in the horizontal plane. **"Naming the corner"** is
  a failure that gives the corner's position.
- **Spans** (AC7) are max − min of u and of v over the vertices of the triangles lying in the slab's top plane,
  compared as an unordered pair, since the design doesn't say which of u and v runs along x. `box {size}` at
  `uv_scale: 1` is read as size × uv_scale metres per unit, which at 1 is the issue's 0.25. **"Naming the part"** is
  a failure that starts with the item's ID, as #440's AC3 reads its parts as items. The ball's equator is the
  middle of its y extent.
- **"A natural uv0 equal to its uv0: box, value for value"** (AC8) is two hulls of `crate#side`, one with `uv0:
  natural` and one with `uv0: box`, whose `positions` and then `uv0` arrays are equal as JSON. **"Naming the item and
  the count"** is an error issue under `items/big4097` holding `4097` (or `4,097`). The crystal's "declares … before
  it builds" is `estimate_only` with `builds: 0`.

## Numbers checked by hand

None of the issue's numbers needed a change; the tests assert each from the rule before they compare the build:
the bevel exponent at s = 0.25 is 2 × 0.25 ÷ 0.75 = 2/3, and the always-round middle point at u = v = cos 45° gives
2 × 0.7071^(2/3) ≈ 1.587; a 0.2 crease is sharpness 0.4, so the top edge point is 0.6 × (0.375, 0.875) + 0.4 ×
(0.5, 1) = (0.425, 0.925) and the top corner 0.6 × (5/18, 7/9) + 0.4 × (0.375, 1) = (0.31667, 0.86667), 11/60 m in
and 2/15 m below; the smooth corner is (5/18, 7/9, 5/18) from (0.5, 1, 0.5), 2/9 m in; one Loop level with β = 3/16
at valence 3 puts (1, 1, 1) at 7/16 − 3/16 = 1/4 of itself and an edge point at 3/8 × 2 − 1/8 × 2 = 0.5 on its
axis; the edge-only corner rule moves (1.5, 1.5) to (11/8, 11/8); the smooth rule on the tube's middle ring gives
(1.25 + 2 × 1.125 + 1) ÷ 4 = 1.125 for v and 1.2811981 for `distance` = √(0.25 + y²); the weighted normals are
(3, 0, 6) (26.565°), (0.9425, −0.3142, 0.6435) (57.067°) and (4.712, 0, 3.861) (50.671°).

## Not tested, because no criterion asks

The audit's tolerance on a bevel, edge sets as crease keys, uv1 on the builders outside #440's six, that nothing here
runs per frame (#442's budget criterion), bevel profiles, miters and vertex bevels; the issue puts them out of this
task.
