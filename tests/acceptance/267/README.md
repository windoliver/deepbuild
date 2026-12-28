# Acceptance tests for #267: particles that land on walls, undersides and floors under a bridge, and mesh drops stretched along their velocity

Written first, from issue #267 (its summary, Scope, Fields, eight acceptance criteria and Proof line), its Oracle page,
the three design sections it links and base commit `d63e9cdf0` ("Merge pull request #3881 …"), by a job that never saw
an implementation; none existed, and no other branch, worktree or pull request was read. The implementing agent doesn't
edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding). The one
upstream test the Oracle page links, to criterion 6, is in `tests/acceptance/267-oracle/`.

## What was read

- Issue #267 and its Oracle page with the upstream lines it pins, and, for the words #267 cites, issues #131 (which it
  extends), #449 (which it depends on, on the base), #450 and #452 (its siblings), #219 (the epic) and #136 (the
  oracle lanes).
- The design: `docs/technical-design.md`, Particles, closed form; `docs/canvas-primitives.md`, Particles `particles@1`:
  bounce and kill, and trails and mesh draws; Operator budgets by class. AGENTS.md and CONTRIBUTING.md.
- At the base, only for the surfaces that exist: `crates/deep-canvas-effects/src/particles/` (`spec.rs`: `land_of`,
  `Refusal`; `heightmap.rs`: the map's grid, its bake and its march; `bake.rs`: `land_map`; `rule.rs`: the check, the
  estimate, `class_budget`; `draws.rs`: the mesh draw's `instance` and its `onto`; `regions.rs`: a box's points),
  `crates/deep-effects-render/src/particles.rs` (`meshes`, `Host`) and `frame.rs` (the pass the particles time under),
  `crates/deep-gpu-layer/src/particles.rs` (the `particles` call, the planted switches, `view3d`'s report) and
  `view3d.rs` (`timings`), `scripts/benchmark.mjs` (`judgeLimit`, `validateBudgets`), `scripts/lanes-lists.mjs` (a
  suite's `lane.json`), and the comment, wait and names rules of the lint lane.
- The suites `tests/acceptance/449/` (its README, `helpers.ts`, `ac7-landing`, `ac5-counts-by-class`, `taste`,
  `twins.json`; these tests import its helpers), `450/` (README, helpers, taste), `428/` and `422/` (a sun, a black sky
  with no ambient, a diffuse material, the linear target), `2039/`, `3033/`, `853/` and `3617/` (a budget criterion:
  the task in `benchmarks/budgets.json`, the lane's judge, INCONCLUSIVE off a reference Mac or under load), and
  `2014-oracle/` and `407-oracle/`.

## What the base already does, which these tests don't credit

`land` reads one map looking down, one layer deep: a `maps` other than `[down]` or a `layers` other than 1 is refused at
check (`out_of_range` at `items/<id>/params/land/maps` or `/layers`), and the estimate counts no map's bytes (the arena
below with one map checks at 2,097,152 B of operator storage, its scratch alone). With the down map alone the wall
fixture's particles fly through the wall (x from 7.5 to 12.5 m at 2.5 s, no landing), and the bridge fixture's
particles born under the bridge land at their birth, where the one layer holds the bridge's top above them; those born
over the bridge land on its top √(2 ÷ 9.81) s after birth, as criterion 2's second test asks. A mesh draw reads `of`,
`pick`, `orient`, `tumble` and `scale`; `stretch` is not read, so it is neither applied nor refused: a sphere at 10 m/s
draws 2 m long, and `view3d`'s `particles.<id>` holds `hash`, `live` and `culled` and no `mesh`. A sphere at rest drawn
as a mesh particle under the fixture's sun reads radiance ÷ n · l between 0.99941 and 1.00008 at the sixteen points, so
criterion 6's control holds at the base. `view3d` with `timings: true` times the particles' pass as
`passes_ms["effects.particles"]`. `benchmarks/budgets.json` holds no task for this issue. Every `--planted` name below
is `bad_input` and `deep-gpu` exits 2.

## Run them

```sh
npm ci                          # once, if node_modules is missing
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  npx vitest run --root tests/acceptance/267 --testTimeout=600000 --no-file-parallelism
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/267/tsconfig.json
rm -rf tests/acceptance/267/node_modules
```

Each file builds `deep-gpu` once, in `beforeAll` (#449's `useBins`: `cargo build --locked --bin deep-gpu`, honoring
`CARGO_TARGET_DIR`, with `CARGO_INCREMENTAL=0`, `CARGO_PROFILE_DEV_DEBUG=0` and `NO_COLOR=1` unless set, Homebrew's
rustup first on `PATH` when present), and copies it into a temporary folder. No test feature is needed: a planted
program is `deep-gpu run --planted <name>`. Every test passes its own timeout (60 minutes); each call writes into the
test's own temporary folder, deleted after it; processes are started by `spawnSync`. The suite says how it runs in its
own `lane.json`: alone, because every file builds the binary and the `view3d` readings draw on the Metal device, with
`ac7-budget.test.ts` a timed file. No file is listed slow: none has a recorded run of two minutes, and at the base each
takes under 10 s.

Gates: no cargo is `BLOCKED:`, a failed test, never a pass. Landing points and times, the check, the estimate and the
refusals are the `particles` call on `--backend noop`. Every `view3d` reading draws on Metal: off macOS, or wherever a
reply says `unsupported_platform`, those tests fail with a message starting `INCONCLUSIVE:`, never passing.
`taste.test.ts` is INCONCLUSIVE until the owner's call is recorded (below). Only `ac7-budget.test.ts` reads a timing,
and off a reference Mac at rest it is INCONCLUSIVE with its one reading, never a pass and never a fail.

## The surface under test

The issue gives two fields and no call. **Every call, request field, reply field, document field shape and planted name
below that the issue or the design doesn't give is this job's invention**, the smallest the criteria need, on the binary
that already draws particles. The implementer builds exactly these, or a dispute goes to a blind redraft. #449's README
defines the `particles` call, `view3d`'s `particles` and `particle_cull` fields and `runGpu`'s scenario (`{"out",
"calls"}` in, `{"ok": true, "replies"}` out); they hold unchanged except where said here. Times in requests are whole
flicks; places are world metres as f64.

### Document fields

- **`land: {"on", "cell", "maps": ["down", "up", "+x", "-x", "+z", "-z"], "layers": n, "then"}`**: the issue's fields,
  `maps` a list of those six strings (default `["down"]`) and `layers` a whole number from 1 to 4 (default 1), beside
  #449's `on`, `cell` and `then`. A `then: bounce` landing uses `motion.bounce`'s restitution, friction and `max`, as
  #449's does.
- **`draw: {"mesh": {"of", "pick", "orient", "tumble", "scale", "stretch": {"shutter": s}}}`**: the issue's `stretch`
  inside the base's one-key mesh draw; `shutter` in seconds; absent is `none`.
- A mesh's **own length along its velocity** is the extent, along the velocity, of its prototype's mesh as turned and
  scaled for that particle. Every prototype here measures the same along each of its axes (a 0.02 m cube, a sphere of
  radius 1 m), so no fixture depends on which axis `orient: velocity` turns onto the velocity (the base turns +Z).

### `deep-gpu run`: the `particles` call

No new request field. A landing on any map of any layer is a hit with `plane: null`, as #449's landing is; `rest` and
`ends` as #449 defines them. One reply field more, in the estimate:

```json
{"class": "showpiece", "operator_ms": 0.42, "storage_bytes": 25239552,
 "items": {"<item ID>": {"elements": 65536, "operator_ms": 0.14, "scratch_bytes": 2097152, "map_bytes": 23142400}}}
```

- **`items[id].map_bytes`**: the bytes of the item's landing maps as the check counts them, 4 B a cell: each map named
  in `maps` holds its grid's cells (the collection's bounds on the map's other two axes, each divided by `cell` and
  rounded up, as the base's down map counts its x and z) times `layers`; the sum over the maps. 0 without `land`. It is
  inside the document's `storage_bytes`, beside the item's scratch.

Two refusals at check, each an error issue in a `refused` outcome (the codes are the implementer's):

| Refusal | `ids` holds | `path` | `actual` |
|---|---|---|---|
| a `land` whose maps' bytes, with the document's other operator storage, pass the class's operator storage | the item | `items/<id>/params/land` | `{"bytes": <the maps' bytes, as map_bytes counts them>, "cap": <the class's operator storage in bytes>, "class": "<class>"}` |
| `stretch` on a mesh draw whose `orient` is not `velocity` (`tumble`, `fixed` or absent) | the item | `items/<id>/params/draw/mesh/stretch` | the draw's `orient` |

The class's operator storage is the base's (`rule.rs`, `class_budget`; the design's Operator budgets by class): 32 MB
in a figure, 128 MB in a showpiece, a MB counted as 2²⁰ bytes, so 33,554,432 and 134,217,728. The tests read `ids`,
`path`, `actual.bytes` and `actual.cap`.

### `deep-gpu run`: `view3d`, the mesh rows

For a `particles@1` item that draws meshes, each frame's `particles.<id>` (asked for by `particles: [ids]`, #449's
field) holds, beside `hash`, `live` and `culled`:

```json
"mesh": [{"row": 0, "of": "<prototype item ID>", "linear": [[m00, m01, m02], [m10, m11, m12], [m20, m21, m22]]}, …]
```

- one entry for each live row, in row order: the mesh particle as evaluated for that frame, in f64;
- `of`: the prototype it draws;
- `linear`: the 3 × 3 the draw applies to the prototype's own vertices (its params' mesh, in the prototype item's own
  axes) before it places them: row i, column j is how far world axis i moves for a step along the prototype's axis j.
  Without `stretch` it is the particle's turn times its scale. With `stretch` it is (I + (k − 1) v̂ v̂ᵀ) times that,
  v̂ the unit velocity and k the stretched length over the own length, so column j's length times the prototype's size
  on axis j is the drawn mesh's length along that axis's image. Where along the velocity the stretched mesh sits about
  the particle (centred on it, trailing it or leading it) is the implementer's; no row reports it and no test assumes
  it.
- Asking for `particles` changes no pixel, as before. The evaluated-data hash is #449's, unchanged (positions alone).
- **The frame interval** of a view is 1 ÷ its `fps`; the planted `stretch_by_frame_interval` reads it.

Everything else these tests read of `view3d` is the base's: `fps`, `from`, `frames`, `capture`, `targets: ["final"]`
and `["linear"]` (the linear target, f32 RGBA rows top down, before exposure, as #378's), `timings: true` with each
frame's `passes_ms`, and each frame's `particles.<id>.hash` and `live`.

### The operator time (criterion 7)

No new field. A frame's operator time for the arena is `passes_ms["effects.particles"]`, the name the base times the
particles' pass under with `timings: true`: the GPU's own timestamps around the closed-form kernel's dispatch and the
item's draw. The fixture draws 1 px dots into a 320 × 240 frame, so the draw is as small as it can be, and the reading
bounds the operator's time from above.

### Planted programs (`deep-gpu run --planted <name>`; `twins.json` maps each criterion to its names)

Each is the work with one fault, a switch of the running binary, reachable only there.

| Name | Criterion | The wrong program | The test that fails on it, and what its message names |
|---|---|---|---|
| `land_down_map_only` | 1 | the landing bakes and tests the `down` map alone, whatever `land.maps` names (the check admits the field as the work does) | `ac1-wall` (planted): the rest check fails, each failure naming `particle row <r>` |
| `land_one_layer` | 2 | every map keeps one layer, the first surface it would keep, whatever `land.layers` says | `ac2-bridge` (planted, one layer): the floor check fails, naming `particle row <r>` |
| `land_layers_any_facing` | 2 | each map keeps the first `layers` surfaces met along its axis whatever their facing (under the bridge, its top and its underside) | `ac2-bridge` (planted, any facing): the floor check fails, naming `particle row <r>` |
| `land_up_faces_along` | 3 | the `up` map keeps the surfaces that face along its axis (the tops) instead of against it (the undersides) | `ac3-ceiling` (planted): the death check fails, naming `particle row <r>` |
| `stretch_by_frame_interval` | 5 | a stretched mesh's length along its velocity is its own length plus its speed times the drawing view's frame interval, instead of `shutter`; the `mesh` rows report what it draws | `ac5-stretch` (planted): the length check fails, naming the item `fast` and that its length differs between 30 and 144 Hz |
| `stretch_normals_by_scale` | 6 | a stretched mesh's normals are transformed by the stretch itself (multiplied by the scale along the velocity) instead of by its inverse; its vertices are the work's | `ac6-streak` (planted): it still draws 12 m long, and the radiance check fails, naming the material `white` and a point on the sphere at 10 m/s |

Criteria 4 and 7 name no planted program in the issue; the wrong programs this job holds them against are in the table
of criteria below.

### The budget task (an edit outside this folder, the implementer's)

`benchmarks/budgets.json` gains one task, which `ac7-budget.test.ts` reads:

```json
{"id": "canvas-particle-landing", "command": ["node", "benchmarks/canvas.mjs", "particle-landing"], "margin": 0.5, "limits": {},
 "targets": {"landing_operator_ms": 4, "landing_storage_bytes": 134217728},
 "initialReason": "Issue #267 first measurement: …", "criteria": ["#267.4e877ceb"]}
```

accepted by the lane's `validateBudgets` against the merge base's file. `particle-landing` is a new mode of
`benchmarks/canvas.mjs` that draws this suite's arena (`helpers.ts`: `arenaDoc`) as the timed test does, five runs after
a warm-up one, each run's `landing_operator_ms` the 95th percentile of `passes_ms["effects.particles"]` over 300
frames and its `landing_storage_bytes` the check's `storage_bytes`, and prints the map bytes and the landing time as
readings; `canvas.mjs judge` holds the bytes on any machine and the time on a reference Mac, as it holds the earlier
tasks' targets. The tests read the task's row and don't run the bench.

## Fixtures

All are session documents built by `helpers.ts` (one writer layer, `seed: 267`), drawn with #449's acceptance look
(`tests/acceptance/449/fixtures/look.json`: tone map none at scale 1). Boxes are `mark.box@1`; every particles item is
unrotated; `cell` is 0.05 m everywhere. Droplets are born over 0 to 1 s at `count` a second unless said.

- `wallDoc` (criteria 1 and 8): a wall 0.25 m thick, 3 m tall and 3 m wide whose face is the plane x = 2 m, on a floor
  whose top is y = 0, the collection `arena`; `drops`, 4,096 particles born on the line x = 0, y = 1 m, z from −1 to
  1 m, at (5, 0, 0) m/s with no gravity or drag, `land: {on: arena, maps: [down, +x], then: rest}`, living 3 s.
- `bridgeDoc` (criteria 2 and 8): a slab 2 × 0.3 × 3 m whose top is y = 2 m (its underside y = 1.7 m) over a floor
  whose top is y = 0; `under`, 4,096 particles born at y = 1.5 m across 1.5 × 2.5 m under the slab, five cells inside
  its edges, and `over`, 1,024 born at y = 3 m over it, both falling from rest under 9.81 m/s² with `land: {on: arena,
  layers: 2, then: rest}`.
- `ceilingDoc` (criteria 3 and 8): a slab 3 × 0.25 × 3 m whose underside is y = 1 m (its top y = 1.25 m), alone in the
  collection; `drops`, 4,096 particles born at y = 0 across 2 × 2 m under it at (0, 6, 0) m/s under 9.81 m/s², `land:
  {on: arena, maps: [up], then: die}` (`then: rest` for the screenshot). Unstopped they would rise to 1.83 m, past the
  slab's top.
- `roomDoc` (criterion 4): a closed room 4 × 3 × 4 m inside (floor, roof and four walls 0.2 m thick); `paint`, 512
  particles born at 256 a second over 2 s from a point at (0.3, 1.2, −0.2), thrown at 4 to 9 m/s up the base's cone
  under 9.81 m/s², `land: {on: room, maps: all six, layers: 2, then: bounce}` with restitution 0.5, at most 3 bounces,
  then rest. Looking along any axis the first surface a map keeps is a face outside the room and the second an inner
  face, so every inner face is a second layer.
- `hallDoc` (criterion 4): one box 30.025 m on a side, so each of the six maps is 601 × 601 cells; `paint`, 16
  particles, `land` with all six maps and 3 or 4 layers, in a figure or a showpiece: 26,006,472 B at 3 layers and
  34,675,296 B at 4, either side of a figure's 33,554,432.
- `stretchDoc` (criterion 5): a hidden cube 0.02 m on a side as the prototype; `fast`, 4 particles at (6, 8, 0) m/s,
  10 m/s, with `draw: {mesh: {of: [drop], orient: velocity, stretch: {shutter: 0.01}}}`, and `resting`, 4 with no
  velocity and the same draw; no gravity or drag. Its refused variants give `fast` an `orient` of `tumble`, `fixed` or
  none.
- `streakDoc` (criterion 6 and the oracle lane): a hidden `ball@1` of radius 1 m (256 segments) in the material
  `white`; `streak`, one particle born at the origin at 0 s moving at (10, 0, 0) m/s, or at rest, with `stretch:
  {shutter: 1}`; a `light.sun@1` of π lx turned by `rot: [−45, 90, 0]`, so its light comes from (1, 1, 0) ÷ √2; a black
  `sky@1` with no ambient; `white` either diffuse (`base_color` 1, `metallic` 0, `roughness` 1, `specular_level` 0) or
  `unlit`; an orthographic camera looking along −z, 32 m across a 1,600 × 400 frame (0.02 m a pixel), centred on
  (2.5, 0). Read at frame 15 of 30 fps, 0.5 s.
- `arenaDoc` (criterion 7): a floor 94 × 62 m (0.5 m thick, its top y = 0), four walls 4 m tall inside its edge and a
  slab bridge 8 m wide across it whose top is y = 3 m, the collection `arena` (94 × 4.5 × 62 m); `paint`, 65,536
  particles born over 1 s across 90 × 58 m at y = 2.2 m, thrown at 3 to 8 m/s up the base's cone, living 8 s, `land:
  {on: arena, maps: [down, +x, -x, +z, -z], layers: 2, then: rest}`, drawn as 1 px dots, in a showpiece.
- `rainDoc` (criterion 8): 64 spheres of radius 0.08 m falling from rest from y = 5 m with `stretch: {shutter: 0.05}`,
  each living 1 s, so they lengthen as they fall, under the same sun and a dim sky.

## Criteria to tests

IDs are the first 8 hex digits of SHA-256 of each criterion's text, trimmed, white space collapsed
(`scripts/proof-change.mjs`'s rule). Every test title starts `AC<n> #267.<id>`.

| Criterion | File | What it reads and asserts | Wrong programs it fails |
|---|---|---|---|
| AC1 `#267.cf62376f` rest on the wall at x = 2 m, 0.4 s after birth | `ac1-wall.test.ts` (2) | The `particles` call at 2.5 s: 4,096 particles listed, each born at x = 0 and y = 1 m at (5, 0, 0) m/s; its first hit a landing 0.4 s after birth (1e-4 s) at x = 2 m (1e-4 m); `rest` from then at x = 2; at 2.5 s at (2, 1, its birth z) within 1e-4 m | `land_down_map_only` (fails naming a particle); a wall caught at a march sample without refinement; a rest that slides down the wall |
| AC2 `#267.be2f6f7c` rest on the floor under the bridge, √(3 ÷ 9.81) s after birth | `ac2-bridge.test.ts` (4) | The `particles` call at 2.5 s. (floor) each `under` particle's first hit √(3 ÷ 9.81) s after birth (1e-4 s) at y = 0 (1e-4 m), and at 2.5 s at rest at y = 0 under its birth point. (top) each `over` particle's first hit √(2 ÷ 9.81) s after birth at y = 2 m, at rest there at 2.5 s | `land_one_layer`, `land_layers_any_facing` (each fails the floor check naming a particle); a map that keeps the floor alone and drops the bridge's top (fails the top check) |
| AC3 `#267.0badbc13` die on the ceiling's underside at (6 − √16.38) ÷ 9.81 s | `ac3-ceiling.test.ts` (2) | The `particles` call at 0.5 and 2.5 s: each particle's first hit (6 − √16.38) ÷ 9.81 s after birth (1e-4 s) at y = 1 m (1e-4 m), `ends` then and no `rest`; at 0.5 s every particle younger than that is at y = 6τ − 4.905τ² (1e-4 m) and every older one is not live; none live at 2.5 s. Guards: at least 400 rising and 400 past the ceiling at 0.5 s | `land_up_faces_along` (fails naming a particle); a landing that rests instead of dying; a death that leaves the particle drawn |
| AC4 `#267.0ccc1d50` six maps of two layers seek as they play; a set past the class's storage is refused | `ac4-six-maps.test.ts` (2) | (seek) the room at 60 fps: ten frames drawn from 6 to 120 by a seeded generator, each sought in a fresh process, hold the played run's evaluated-data hash. Guards: the ten hashes differ, each has live rows, the middle one is the SHA-256 of the `particles` call's CPU positions at its time, and at least four droplets land on each of the room's six inner faces (1e-3 m). (storage) the hall, check alone: four layers in a figure refused, an error naming `paint` at `items/paint/params/land` whose `actual.bytes` is the maps' bytes and `actual.cap` 33,554,432; three layers in a figure and four in a showpiece check, `map_bytes` the maps' bytes and inside `storage_bytes` | this job's: a landing found from where the particle stood at the last frame the process drew (a seek lands elsewhere than a play); a check that counts one layer's bytes whatever `layers` says, or the down map's alone (the figure's four layers pass); a check that refuses any six maps (the showpiece's are refused); the base, which refuses `maps` |
| AC5 `#267.2c521bb6` 0.12 m long at 10 m/s with shutter 0.01, 0.02 m at rest; refused without `orient: velocity` | `ac5-stretch.test.ts` (4) | `view3d`'s `mesh` rows at 0.5 s, at 30 and at 144 fps. (moving) each of `fast`'s 4 rows draws `drop`, its `linear`'s columns at right angles (1e-9), the longest along the velocity (1e-9) and, times the cube's 0.02 m, 0.12 m long (1e-4 m), the other two 0.02 m (1e-4 m); the length the same at both rates. (rest) each of `resting`'s rows 0.02 m on every edge. (refused) the check alone: `orient: velocity` checks; `tumble`, `fixed` and none are refused, an error naming `fast` at `items/fast/params/draw/mesh/stretch` | `stretch_by_frame_interval` (0.353 m at 30 Hz and 0.089 m at 144 Hz: fails naming `fast` and the two rates); a stretch of every axis; a stretch along a world axis; a shear |
| AC6 `#267.d7ff2799` draws 12 m long; radiance proportional to n · l of the ellipsoid's own normal | `ac6-streak.test.ts` (3) | Four frames in one process: the sphere at 10 m/s and at rest, each lit and unlit. (length) the unlit outline (pixels above half the brightest) is 2 × 2 m at rest and 12 × 2 m at 10 m/s within two pixels (0.04 m), 6 times as long (± 0.2). (radiance) sixteen points on the lit picture, at rest against the sphere's normal and at 10 m/s against normalize(x0 ÷ 6, y0, z0): each radiance above 0.001 and its ratio to n · l within 1% of the sixteen's median. Guards: the points keep the criterion's bounds, and their n · l by the two rules differ by ratios that spread more than 20% | `stretch_normals_by_scale` (fails naming `white` and a point); normals left as the sphere's; a stretch not drawn; ambient or a second light |
| AC7 `#267.4e877ceb` 65,536 particles on the arena inside 4 ms and 128 MB | `ac7-storage.test.ts` (1), `ac7-budget.test.ts` (2) | (storage, any machine) the arena's check alone: a showpiece, 65,536 elements, `map_bytes` the five maps' bytes at two layers (23,142,400 B, up to two cells a side more), `storage_bytes` at least that and the scratch and at most 134,217,728, the estimate's operator time above 0 and at most 4 ms; the map bytes printed as a reading. (task) `budgets.json` holds the task above, naming this criterion, valid against the merge base's. (operator time) `view3d` with `timings`, frames 60 to 359 at 60 fps: a run's value is the 95th percentile of `passes_ms["effects.particles"]`; the first run is the warm-up and must show 65,536 live rows on every frame and more than 30 different evaluated-data hashes; on a reference Mac at rest five more runs are judged by the lane's `judgeLimit` against 4 ms; anywhere else the one reading is printed with its load and the test is INCONCLUSIVE | this job's: an estimate that counts one map of one layer whatever `maps` and `layers` say (fails the storage test); a kernel whose landing takes more than 4 ms a frame for 65,536 particles (FAIL on a reference Mac at rest) |
| AC8 `#267.b62ca65d` shown to you | `taste.test.ts` (1) | Writes four screenshots and one recording from `view3d`'s own final PNGs to `target/acceptance/267/`; the recording's frames differ; reads `TASTE.json` (below) | none: it is a person's call |

Every test fails at the base (`BASE-FAILURE.txt`), each at an assertion. None can pass on a program that does nothing:
each reads landings, positions, transforms, radiances, hashes, issues or estimates the program must produce, and holds
guards (counts, live rows, frames that differ, lit points) that an empty or still answer fails.

## Readings where the issue and design leave a choice

- **One binary for every reading**, as #449's suite: landing points and times are the `particles` call's CPU f64
  closed form; "refused at check" is the check that call runs first.
- **"Rest on the wall at x = 2 m … 0.4 s after birth"** is read three ways on each particle: its first hit, its `rest`,
  and its place at 2.5 s, when every particle is born (by 1 s), landed (by 1.4 s) and alive (3 s). With no gravity it
  rests where it met the wall, at its own height and z. The floor is in the collection so the `down` map holds
  something; no particle reaches it.
- **"Since the `down` map keeps the bridge's top and the floor there"** is a test of its own: with the same `land`,
  particles born over the bridge rest on its top. Without it a map that kept the floor alone would pass.
- **"Die"** (criterion 3) is `ends` at the landing, no `rest`, and no place from then on; before it the particle is on
  its arc.
- **The room** (criterion 4) is closed, so "all six maps and two layers" each catch droplets: every inner face is a
  map's second layer. Its landings bounce, so a droplet meets several maps. The ten sampled times are frames of a 60
  fps play, each sought in a fresh process, as #449's criterion 7 seeks.
- **"The class's operator storage"** is read in a figure, where a set past it is small enough to bake in a test (six
  maps of 601 × 601 cells), and the same set is admitted in a showpiece, so the refusal is the class's. **"Naming the
  count"** is the maps' count of bytes, `actual.bytes`. A grid may count up to two cells a side more than the bounds
  divided by the cell; the tests accept that band.
- **"In evaluated data"** (criterion 5) is the mesh particle's transform as `view3d` evaluates it for a frame, the
  `linear` above; the test takes lengths from it with the cube's 0.02 m, so a length is the drawn cube's edge.
  **"At the same width"** is the other two edges at 0.02 m. **"At rest"** is a particle whose speed is 0. The moving
  particle flies along (6, 8, 0), not an axis, so "along its velocity" is not along x by chance. Both rates are read
  at 0.5 s (frame 15 of 30, frame 72 of 144).
- **"A sun along (1, 1, 0) ÷ √2"** is read as l, the direction to the sun, the l of n · l: the criterion's points have
  x0 above 0.3 and n · l above 0.2, the lit side for that l.
- **"Draws 12 m long"** is the drawn picture: the outline of the same document with its material unlit, since a sun
  from one side leaves the far side black. The length holds within two pixels, 0.04 m.
- **Where a point on the drawn ellipsoid comes from.** The camera is orthographic along −z, so pixel (px, py) sees
  world x = −13.5 + (px + 0.5) × 0.02 and y = 4 − (py + 0.5) × 0.02. The stretch is along x alone, so the shape's
  centre is at y = 0 and z = 0; its centre along x is taken from the unlit outline, since the issue doesn't say whether
  a stretched mesh is centred on its particle. A pixel centre at (dx, dy) from that centre is the sphere point
  (x0, y0, z0) = (dx ÷ 6, dy, √(1 − x0² − y0²)), the side facing the camera. The sixteen points are drawn by a seeded
  generator (x0 uniform in 0.3 to 0.9, an angle about x uniform over the facing half), snapped to their pixel's centre,
  and kept when x0 is in 0.32 to 0.88, z0 is at least 0.3 and n · l is at least 0.22, each on its own pixel. The pixel
  is read from the linear target as the mean of its three channels.
- **"Proportional to n · l … within 1%"**: each point's radiance ÷ n · l is within 1% of the median of the sixteen.
  The sphere at rest is held to the same bound against its own normal, so the reading is shown right before the
  stretch is judged.
- **"Five maps"** (criterion 7) are `down` and the four sideways maps, an open arena. **"128 MB"** is 134,217,728 B,
  as the base's check counts a class's storage. **"Operator time"** is the particles pass's GPU time (above), the 95th
  percentile over 300 frames a run, as the design takes a limit at p95; the debug build is timed, since the reading is
  the GPU's own timestamps. **"The landing time"** recorded as a reading is that same number, printed with its load
  wherever the test runs; **"compared with the merge base"** is the task's 50% margin in the perf lane.
- **Criterion 8's recording** is one, of the wall fixture from 0 to 2 s; the ceiling's screenshot uses `then: rest`,
  since droplets that die there leave nothing to see.

## The taste call

`taste.test.ts` writes, from this run's own frames at 30 fps: `wall.png` (the wall at 2.5 s, 640 × 360), `bridge.png`
(the bridge at 2 s), `ceiling.png` (the ceiling with `then: rest` at 2 s), `stretched-drops.png` (`rainDoc` at 1.5 s)
and `landing.apng` (the wall from 0 to 2 s, 320 × 180), all in `target/acceptance/267/`, printing each SHA-256. Show
them to the owner in the session and attach them to the PR; record the one answer in
`tests/acceptance/267/TASTE.json`:

```json
{"issue": 267, "criterion": "#267.b62ca65d", "verdict": "looks_right" | "looks_wrong", "who": "...", "when": "<ISO 8601>",
 "screenshots": {"wall.png": "<sha256>", "bridge.png": "<sha256>", "ceiling.png": "<sha256>", "stretched-drops.png": "<sha256>"},
 "recordings": {"landing.apng": "<sha256>"}, "note": "..."}
```

With no file, or one made on other bytes, the test is INCONCLUSIVE; `looks_wrong` fails it. No other test reads a
picture to judge it: criterion 6 reads linear radiances and an outline against numbers.

## Not tested, and not run

Not tested: the bounce off a sideways map's or an underside's normal (the room's droplets bounce, and only seek against
play reads them); `layers` past 4 and a `maps` entry outside the six refused; the 2,048 × 2,048 cap of a sideways map;
a particle tested in `up` while it rises and `down` once it falls in one arc; `land` on a local-space emitter; the
compute operator's columns against the CPU form for the new maps (criterion 4 compares evaluated data); a mesh
stretched under a moving anchor, with `tumble` or with a `scale` channel; the stretch's 10 ALU a vertex; where along
its velocity a stretched mesh sits; the estimate's `operator_ms` for the added map reads; `view3d`'s refusal of a
refused document.

Not run: nothing here ran against an implementation, since none exists. Past the base's refusals, criterion 4's seek
and criterion 7's timed run were exercised on the base only through throwaway variants of these fixtures (the down map
alone, no roof), and criterion 5's edges, criterion 6's sampling and the oracle lane's normals against made-up
transforms and a synthetic ellipsoid; those probes are kept in the job's scratch folder, were copied beside these files
for their one run and removed, and are no part of the suite. On this machine `ac7-budget`'s timing would read
INCONCLUSIVE: the load was above its 18 cores.

## Upstream tests (the Oracle lane)

The Oracle page links one upstream test, to criterion 6, as a port; it is `tests/acceptance/267-oracle/`. The other
seven criteria have none.

## What the implementer adds outside this folder

The task `canvas-particle-landing` in `benchmarks/budgets.json` and the `particle-landing` mode of
`benchmarks/canvas.mjs` (above). Nothing in `scripts/`: both folders carry their own `lane.json`.
