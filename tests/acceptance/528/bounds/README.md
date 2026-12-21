# #528 blind acceptance tests, part bounds

Written blind from issue #528, the design sections it links (`node scripts/design-section.mjs --issue 528`) and the one they name for bounds, its oracle page, the owner's blind brief for this part, and the base commit `a98f272d5d6e012480139cb519aba0a00769452d`. No implementation of #528 was read.

## What was read

- Issue #528: criteria AC6 and AC7, their expected values, and the planted program AC6 names.
- Design: Skinned playback (technical design), Asset: meshes, Asset: morph targets, and Asset: skinned playback: bounds, which says how a bone's box grows by the sum over active targets of weight × that target's delta box in interval arithmetic, how a mesh with targets and no skin grows its probe box the same way, and that the bounds read the CPU evaluation.
- The oracle page for #528: criteria 6 and 7 have no upstream test, so every comparison here is ours.
- At the base, for surfaces only: `crates/deep-canvas-scene3d/src/skinning.rs` (the `bounds` and `skinned` readings and the `node` each skinned entry names), the probe's handling of `COLOR_0` and `targets`, and the helpers of the suites `tests/acceptance/526/gpu`, `526/evaluation`, `526-redraft-b`, `526-redraft-ac15`, `527/placements`, `1988`, `419`, `423`, `428` and `125/probe-redraft-b`, which this suite imports or copies from.

## Criteria, tests and twins

| Criterion | ID | Tests | Planted twins |
| --- | --- | --- | --- |
| AC6 morphed vertices inside the bounds | `#528.606ed6e1` | `ac6-bounds.test.ts`: `AC6 #528.606ed6e1 a skinned face whose jaw target drops the chin 3 cm below its bind box, keyed through weights -0.5, 0, 1 and 1.5, and a morph-only box whose lid target opens 10 cm keep every CPU-evaluated vertex inside their bounds at 100 sampled times`; `AC6 #528.606ed6e1 the planted bound built from bind-pose boxes alone, morph_bounds_bind_pose, lets the dropped chin escape, and the check fails naming that vertex` | `morph_bounds_bind_pose` |
| AC7 the taste call | `#528.c3c82001` | `ac7-taste.test.ts`: `AC7 #528.c3c82001 the run writes the jaw target at weights -0.5, 0, 1 and 1.5 and the face with a blink, a smile and a viseme stacked, with a recording of the stacked face, from the renderer's own output, and the owner's recorded call on exactly those says they look right` | none |

`twins.json` lists the planted twin. It runs inside AC6's second test as `deep-gpu run --planted morph_bounds_bind_pose` and must fail that test's own check, naming the chin vertex.

## The fixtures

Both are built in code by `face.ts` and were checked while writing with the pinned Khronos glTF Validator 2.0.0-dev.3.10 (the release `tests/acceptance/125/probe-redraft-b` loads): no errors, no warnings, no infos, only the `BUFFER_VIEW_TARGET_MISSING` hints every glb from `tests/acceptance/1988/glb.ts`'s writer carries.

- **The face** (`faceGlb`): one primitive of 1,649 vertices with `COLOR_0` under a white material, skinned to two joints, `head` and its child `jaw`, and six targets named by `extras.targetNames`: `jaw`, `blink`, `smile`, `mouth_open`, `mouth_round`, `mouth_wide`, each moving POSITION alone. A sheared ellipsoid head with hair, eyes with irises, eyelids, brows, a nose, upper teeth, lips and a mouth cavity. The `jaw` target moves 298 vertices of the lower face straight down by up to 3 cm; the lowest of them, the chin, is the bind box's lowest vertex, so at weight 1 the chin lies 3 cm below the bind box. `blink` swings each lid's curtain down over the eye, `smile` lifts the mouth's corners, and the mouth targets open, round and widen the lips. Two clips: `talk` turns the head up to 12° and opens the jaw bone up to 3° over 4 s; `idle` sways the head and keys every weight, with the blink 0 until 1.9 s, 1 at 2 s and 0 again at 2.15 s.
- **The box** (`lidBoxGlb`): a 16 × 10 × 12 cm box with no skin and one target, `lid`, that lifts its top front edge 10 cm.

## How each test reads its criterion

- AC6: one `view3d` of 100 frames at 25 fps over a document that plays `talk` on the face and keys `items/face/params/weights/jaw` and `items/lidbox/params/weights/lid` linearly through -0.5, 0, 1 and 1.5 at frames 0, 33, 66 and 99, so the sampled times hold each of the four weights exactly. Each frame evaluates `items/<item>/bounds` and `items/<item>/skinned` for both items. Every evaluated vertex must match an f64 reference within 1e-5 (positions plus each target's delta times its weight, then linear blend by the palette, then the item's position), so the chin really drops, and must lie inside its item's bounds within 1e-6. The fixture asserts the chin drop, the lid's 10 cm and the four weights. The planted run must produce a failure naming the face vertex that lies lowest at weight 1.5 (the chin), and every face vertex it names outside the planted bound must be one the jaw target moves; the fixture asserts that vertex lies more than 3 cm below the bind-pose bone boxes through the palette at that time.
- AC7: one `deep-gpu run` of five `view3d` calls with `capture: "every"` and `targets: ["final"]` at 960 × 720: the face in its bind pose with `params.weights: {jaw: w}` for w = -0.5, 0, 1 and 1.5, one frame each, and the stacked face over 3 s at 20 fps (60 frames): `idle` placed on it, a `smile` channel at 0.6 (blend add, the default) and `params.visemes` mapping A to H, with a viseme occurrence list under `occurrences["face.visemes"]`. Before any picture is kept, the frames they show must evaluate `items/face/weights` to the jaw's weight (all else 0), and at 2 s on the stacked face to blink 1, smile 0.6 and mouth_open 1 (viseme D at 1.8 s), all else 0, within 1e-6. The four jaw pictures must be four different pictures. The pictures go to `docs/evidence/528/` (ignored by git) under the names below, and the test then reads `TASTE.json` beside it: without it the test fails INCONCLUSIVE, never PASS; a call made on other pictures is INCONCLUSIVE; `looks_wrong` fails.
  - `jaw-weight-minus-0.5.png`, `jaw-weight-0.png`, `jaw-weight-1.png`, `jaw-weight-1.5.png`, `face-blink-smile-viseme.png` (frame 40, 2 s), `face-blink-smile-viseme.apng` (all 60 frames).
  - `TASTE.json` holds `{issue: 528, criterion: "#528.c3c82001", verdict: "looks_right" | "looks_wrong", who, when, screenshots: {<name>: <sha256>}}`, as `tests/acceptance/526/gpu/TASTE.json` does. It is not written here: the owner's call fills it.

## How to run

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 CARGO_TARGET_DIR=$PWD/target node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/528/bounds --testTimeout=7200000 --hookTimeout=7200000 --no-file-parallelism
```

Each file builds `deep-gpu` through `scripts/lease` and draws on the machine's Metal device, so `lane.json` runs the suite alone with both files slow. `BASE-FAILURE.txt` says why the base run never started and what ran in its place.

## Surfaces invented here

The brief names the surfaces; this suite picks these where it leaves them open.

- The morph-only box's entry in `items/lidbox/skinned` is found by `node: "lidbox"`, its glTF node's name, and `primitive: 0`, the way a skinned entry names its node; the face's by `node: "face"`.
- A weight channel is written `{target: "items/<item>/params/weights/<target>", type: "f32", keys: {k<i>: {t: "<s>s", value, interp: "linear"}}}`, as the 526 suites write channels, with no `blend` (add, the default).
- The viseme map's shapes for A to H (X left out, since it adds nothing) and the occurrence rows' `line: "line-1"`; the occurrence list sits at the document's top level as `occurrences: {"face.visemes": [...]}`.
- The check names an escaping vertex as `<item> vertex <index> at (x, y, z)`, the one farthest outside at each sampled time; the index is the vertex's place in the primitive's POSITION accessor.
- The tolerances: 1e-5 m against the f64 reference, 1e-6 m outside the bounds, 1e-6 on an evaluated weight.
- The picture names and the stage: a camera, the show sky of `tests/acceptance/428/helpers.ts` and a sun.
