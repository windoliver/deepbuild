# #526 blind acceptance tests, part E: evaluation and checks

Written blind from issue #526, the design sections it links (`node scripts/design-section.mjs --issue 526`), its oracle page, the owner's blind brief for part E, and the base commit `fe5c2e690bedc82f8401154dbf9e04985882cbdb`. No implementation of #526 was read.

## What was read

- Issue #526: the criteria AC2, AC5, AC6, AC7 and AC12, and the planted names `unkeyed_joints_identity` and `channels_by_position`.
- The design sections the issue links: Transport (flicks, frame rate, sample rate), Spawn (`on: {list}` occurrences), checks and verdicts, and the skinned-playback rules (bone IDs, samplers, bounds from bone boxes, cofactor normals, plants).
- The oracle page for #526: AC5's upstream is the glTF-Asset-Generator sampler set; the comparison between keys against an f64 reference is ours. AC6's upstream is the bounds formula only. AC2, AC7 and AC12 have no upstream test.
- At the base, for surfaces only: `crates/deep-gpu-layer/src/view3d_args.rs` and `view3d.rs` (`evaluate` paths and each frame's `values`), and the helpers of the suites `tests/acceptance/423`, `428`, `1729`, `1938`, `293`, `204`, `1988`, `125/checks` and `492`, which this suite reuses.

## Criteria and tests

| Criterion | ID | Tests |
| --- | --- | --- |
| AC2 animation.loop and animation.contacts | `#526.a3c9d4f2` | `ac2-loop-contacts.test.ts`: `AC2 #526.a3c9d4f2 animation.loop finds the walk's last pose equal to its first within 2 degrees and 1 cm, …`; `AC2 #526.a3c9d4f2 animation.contacts reports each run of a foot sliding faster than 5 cm/s …` |
| AC5 STEP, LINEAR and CUBICSPLINE between keys | `#526.30b33631` | `ac5-samplers.test.ts`: `AC5 #526.30b33631 STEP, LINEAR and CUBICSPLINE channels, … within 1e-5 of an f64 reference at 20 times between keys` |
| AC6 vertices inside bounds; normals under scaled and mirrored joints | `#526.a011c979` | `ac6-bounds-normals.test.ts`: `AC6 #526.a011c979 every skinned vertex of a walking character at 20 sampled times lies inside the item's bounds, …`; `AC6 #526.a011c979 skinned normals under a non-uniformly scaled and a mirrored joint …` |
| AC7 plants and a footstep's onset | `#526.0179ddb4` | `ac7-plants.test.ts`: `AC7 #526.0179ddb4 a walk's plants list is each foot's first frame under 3 cm and 5 cm/s, …`; `AC7 #526.0179ddb4 a footstep spawned on the walk's plants starts within one sample of each plant` |
| AC12 unkeyed joints keep node transforms; channels by node | `#526.d5f99fad` | `ac12-unkeyed-joints.test.ts`: the clean run and the planted twins `unkeyed_joints_identity` and `channels_by_position` (`twins.json`) |

Expected values come from the issue: 2 degrees and 1 cm for loops, 3 cm and 5 cm/s for contacts and plants, plants at least `min_gap` apart, one sample for onsets, 1e-5 for samplers, bounds, vertices and normals, 1e-6 for AC12's node transforms. Each fixture asserts that a wrong program it is meant to catch reads differently (long-arc slerp, unscaled tangents, un-normalized cubic rotation, STEP read as LINEAR, normals through the joint matrix, slides and plants under either speed difference).

## How to run

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 CARGO_TARGET_DIR=$PWD/target node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/526/evaluation --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
```

Each file builds `deep-show` and `deep-gpu` through `tests/acceptance/1729/helpers.ts`. AC5, AC6, AC7's plants test and AC12 draw with `deep-gpu run` and need a Metal device; elsewhere they read `INCONCLUSIVE`. AC2 and AC7's footstep test run `deep-show run`.

## Surfaces invented here (mine, beyond the issue, design and brief)

- The fixtures are glTF files built in code (`rig.ts`, `fixtures.ts`), checked with the Khronos glTF Validator while writing: a walker with joints `hips`, `spine`, `foot_l`, `foot_r` and clips `walk`, `walk_near` (1.5 degrees, 5 mm), `walk_turned` (3 degrees on `spine`), `walk_shifted` (2 cm on `hips`); a sampler rig with joints `step_t`, `linear_t`, `linear_r`, `cubic_t`, `cubic_r`; a three-joint chain `first`, `second`, `third` whose skin lists its joints out of node order; two octahedra on a stretched and a mirrored joint.
- The walk is an in-place clip plus a document channel on `items/<item>/at/pos/2` moving the item 0.5 m/s (0.42 m/s for the sliding walk), so planted feet hold still in the world only when both play together.
- Bone world, bounds and skinned points are read in world space (the item's transform included); `skinned` is matched by `node: "body"`, `primitive: 0`; a plant's `point` is the foot's world position on its frame.
- A plant is the first frame of a run under both thresholds, not every frame of it; speed is the distance between neighbouring frames times the frame rate, and the fixture places every crossing so the backward and forward differences agree.
- animation.contacts reports a run at its first sliding frame, `t` in flicks, with that frame's speed and height.
- Placement IDs `<item>-<clip>`; requirement, claim and document IDs shaped like ULIDs starting `01JB0526`; the loop reading `{item, placement, pose_deg, root_m}` is looked for anywhere under the requirement's row, and an issue's `actual` on its raw record, with `code` equal to the check kind.
- The footstep is a 1 kHz click WAV (the #293 helper) spawned with `play: {src: {asset}, in, out}`; its onset is the first sample louder than 1e-3 within 800 samples of the plant.
