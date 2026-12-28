# #5418 blind acceptance tests: `mark.point` `vertices: {of}`

Written blind from issue #5418, the design and the base commit `a952c234a0bef95c7dbf0c25737bc98cf41c6226` (origin/main),
which has no implementation of this issue. Per AGENTS.md the implementing agent doesn't edit these tests; a dispute goes
to a blind redraft.

## What was read

- Issue #5418: the field `vertices: {of: ID[#part]}` on `mark.point` and its two criteria.
- `node scripts/design-section.mjs --issue 5418`: "Asset: skinned playback" in `docs/canvas-primitives.md` (bone and
  node IDs as sub-addresses, the pre-skin buffer, "a `mark.point` with `vertices` draws one point at each welded
  position of the item it names, through an index list built once per mesh content key"), "Marks in 3D" (a point's
  positions come from exactly one source), "Marks in 3D: mesh edges" and `geometry.shading` (what welded positions are:
  glTF splits vertices at normal and UV seams; welding joins them again), and "ID and sub-address".
- `AGENTS.md`, the Proof and Dogfooding parts of `docs/technical-design.md`, `tests/acceptance/1832/README.md` (the line
  form of a twin), `scripts/proof-runs.mjs` (`twinsOf`, `twinOverlay`).
- At the base, for surfaces only: `crates/deep-canvas-scene3d/src/cloud.rs` (`mark.point`: `vertices` is counted as a
  position source and otherwise ignored, so the base draws one point at the item's place),
  `crates/deep-canvas-scene3d/src/skinning.rs` (`Posed`, `items/<id>/skinned`, `item#bone` readings),
  `crates/deep-canvas-scene3d/src/gltf/skinned.rs` (bone IDs, the palette), `crates/deep-canvas-scene3d/src/gltf/probe.rs`
  (the planted programs `deep-gpu run --planted` takes), `crates/deep-gpu-layer/src/fed.rs` (`values`: what a view3d
  `evaluate` path reads), and the suites `tests/acceptance/526/gpu`, `526/evaluation`, `526-redraft-b`, `5416` and
  `1988`, whose helpers this suite imports read-only.

## Criteria to tests

| Criterion | ID | Test | Wrong programs it fails on |
|---|---|---|---|
| A `mark.point` with `vertices: {of: walker}` draws one point at each welded position of the walking character, each within 1e-5 m of the CPU-skinned vertex at 20 sampled times | `#5418.944db991` | `vertices-of-walker.test.ts`: "#5418.944db991 a mark.point with vertices {of: walker} draws one point at each welded position …" | the merge base; the twin `palette_without_inverse_bind`; the planted program `skin_pose_always_bind`, run inside the test |
| `vertices: {of: walker#body}` draws only that part's welded positions | `#5418.ee114dba` | `vertices-of-part.test.ts`: "#5418.ee114dba vertices {of: walker#body} draws only the body part's welded positions …" | the merge base; the twin `part_ids_shifted`; the planted program `skin_pose_always_bind`, run inside the test |

Each test builds `deep-gpu` (`cargo build -p deep-gpu-layer --bin deep-gpu` through `scripts/lease`) and sends it one
`view3d` call of 20 frames at 10 fps (t = 0 to 1.9 s) whose `evaluate` lists `items/pts/points`. For every frame it
compares the points against its own f64 reference: the glTF's f32 positions, joints, weights, inverse binds and LINEAR
keys, skinned by linear blend under the item's transform, after welding positions that are exactly equal in the bind
pose. The check is one-to-one: the count must equal the number of welded positions, every point must lie within 1e-5 m
of a welded position, and every welded position must have exactly one point within 1e-5 m. The reference is the suite's
own, not the canvas's `items/walker/skinned`, so a wrong pose that moves both the canvas's CPU skinning and the points
still fails.

The fixture (`fixture.ts`, a .glb built in code) is a walking character: joints `hips`, `spine`, `leg_l`, `leg_r`; a
clip `walk` (hips bob and sway, spine twist, legs swinging ±35°, LINEAR keys at 0, 0.5, 1, 1.5 and 2 s); two skinned
mesh nodes on one skin, `pack` (node 4, one box on the spine) and `body` (node 5, four boxes, some corners blended
between two joints). Each box has 24 vertices (flat normals per face) on 8 positions, so the body has 96 vertices on 32
welded positions, the pack 24 on 8, the character 120 on 40. A document channel moves the walker 0.5 m/s along z.

Each test first asserts what makes its fixture tell wrong programs apart: 40 welded positions against 120 vertices (one
point per vertex), 32 body positions against 40 for the whole character and 8 for the pack (the part ignored, or the
wrong part), positions more than 1 cm apart at every sampled time (the one-to-one match is unambiguous), more than 1 cm
of movement between consecutive frames (points a frame late), and 18 of 20 frames more than 1 cm off the bind pose
(points never skinned).

## Wrong programs

- **The merge base.** `vertices` is accepted as a position source and ignored: the mark draws one point at its own
  place, and `items/pts/points` reads null. Both tests fail at their first `none(...)` assertion ("items/pts/points reads
  null, not a list of [x, y, z] points"), or, if the base refuses the field, at the `framesOf` assertion that the call
  was drawn, not refused. Not run by this job.
- **`palette_without_inverse_bind`** (`twins/palette_without_inverse_bind/lines.json`, line form, for `#5418.944db991`):
  `Skeleton::palette` in `crates/deep-canvas-scene3d/src/gltf/skinned.rs` returns each joint's world without its inverse
  bind, so every skinned position, on the CPU and in the pre-skin buffer the points read, is off by about the joint's
  rest offset (about 1 m). `vertices-of-walker.test.ts` fails at `none(failuresUnder(), …)`: points far from every welded
  position.
- **`part_ids_shifted`** (`twins/part_ids_shifted/lines.json`, line form, for `#5418.ee114dba`): the import's table from
  node index to bone and node ID (and name) is shifted by one, so `walker#body` names node 4, the pack. The points are
  the pack's 8, not the body's 32: `vertices-of-part.test.ts` fails at `none(failuresUnder(), …)` on the count and the
  positions.
- **`skin_pose_always_bind`** (an existing planted program of `crates/deep-canvas-scene3d`, reached by each test itself
  through `deep-gpu run --planted skin_pose_always_bind`): the walker is drawn in its bind pose. Each test asserts with
  `failsNaming` that its check finds failures naming `vertices {of: walker}` (or `{of: walker#body}`) under it; that
  holds at 18 of the 20 frames.

Both twins replace lines of the base that the change is not expected to touch, apply at exactly one place in the base
text (checked), and were written to compile (not built here: no cargo runs on this machine). The lane lays twins only
for a test that does not fail on the merge base at an assertion; these tests are expected to fail there, so the twins
are extra proof for a reader.

## How to run

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 CARGO_TARGET_DIR=$PWD/target \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/5418 \
  --testTimeout=7200000 --hookTimeout=7200000 --no-file-parallelism
```

Both files need macOS's Metal device: `view3d` in `deep-gpu` draws, and the points' positions are what the draw reads.
Off macOS each test reads INCONCLUSIVE. Not run by this job; only typechecked and linted.

## Surfaces invented here

- **`items/<mark>/points`** as a `view3d` `evaluate` path: for a `mark.point` with `vertices`, the positions it draws at
  that frame, a list of `[x, y, z]` in metres in the world, in any order, one per drawn point. It may be read back from
  the buffer the draw reads (the pre-skin buffer for a skinned item); the design keeps the points display only and never
  in evaluated data, so this is a test reading, not a field of the document.
- The mark sits at the world origin with no rotation or scale, so points "in the item's place as it draws" and points in
  the mark's own space are the same numbers; the tests don't decide which space a moved mark uses.
- A part is a mesh node of the asset, named by its node name (sanitized as bone IDs are): `walker#body` is the node named
  `body`. Welding joins positions exactly equal in the bind pose (the fixture's distinct positions are at least 5 cm
  apart, so any weld tolerance up to that gives the same set).
- The scene's shape (camera, layer, `clips.from_asset`, a placement, a channel on `items/walker/at/pos/2`) follows the
  #526 and #5416 suites.

## What this suite does not prove

- That the character is skinned once per evaluated time however many passes draw it, or that the index list is built
  once per mesh content key (the design's cost rules); nothing here counts dispatches or caches.
- A morphed item, or an item that is neither skinned nor morphed (the built mesh); only the skinned walker is read.
- Pixels: the tests read positions, not the drawn picture, so a point drawn at the right position in the wrong color or
  size, or hidden, passes.
- Refusals (a second position source, an unknown item or part); the base already refuses a second source.
- The part twin catches an implementation that resolves `#part` through the import's ID table
  (`Skeleton::bones`, `bone_ids`). One that reads node names from the glTF JSON on its own would not be moved by it; the
  part test's own count and position checks still hold for it.
