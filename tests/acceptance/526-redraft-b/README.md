# #526 blind acceptance redraft b: criteria 11 and 12

A blind redraft of two criteria of #526 (Skinned playback), written from the criteria, the design and the base commit
`fe5c2e690b` plus the first draft's acceptance tests (`fc9e080d15`). No implementation of #526 was read. The first
draft in `tests/acceptance/526/` is untouched; this suite imports its helpers read-only for surfaces (building and
calling the binaries, the 10,000-vertex walker generator) and writes its own tests, checks, chain fixture and f64
reference.

## What was read

- The issue: `gh issue view 526 --repo windoliver/deepbuild`.
- The design: `node scripts/design-section.mjs --issue 526`: Skinned playback, Asset: meshes, The order of one
  evaluation, Clip, Placement, Motion blur, Check input: loop kinds, Asset: skinned playback and its bounds and plants
  sections.
- The issue's Oracle page (`doneright/oracles/issues/526.md`): no upstream test for criteria 11 and 12.
- For surfaces only: the first draft's `gpu/helpers.ts`, `gpu/walker.ts`, `evaluation/helpers.ts`, `rig.ts`,
  `fixtures.ts`; `tests/acceptance/423/helpers.ts`, `419/helpers.ts`, `1729/helpers.ts`, `1938/helpers.ts`,
  `1988/glb.ts`; `crates/deep-gpu-layer/src/view3d_args.rs` and `view3d/history.rs` (how `seeks` and `capture` read),
  `view3d_reply.rs` (where `counts` puts its keys), `deep-canvas-scene3d`'s look and light parsing (the `ao` object,
  a spot's `shadow`, the sun's `cascades`), and `crates/deep-show/src/verdict.rs` (where `timing` sits on a row).

## Criteria to tests

| Criterion | ID | Test | Planted twins |
|---|---|---|---|
| AC11 | `#526.338d5225` | `ac11-preskin.test.ts`: "a frame drawn in eight passes puts the character's 10,000 vertices through the palette once and 80,000 under 8 blur samples; the per-pass twin fails on the count naming its passes while its bounds and animation checks read byte for byte the same" | `preskin_per_pass` |
| AC11 | `#526.338d5225` | `ac11-preskin.test.ts`: "the pre-skinned buffer read back at 20 seeked or played times matches the CPU-skinned vertices within 1e-5 m, and the previous-palette twin fails the readback after a seek" | `preskin_previous_palette` |
| AC12 | `#526.d5f99fad` | `ac12-unkeyed-joints.test.ts`: "a clip keying only the third joint of a three-joint chain plays the first two at their node translations of 1 m along x and y and the third at its keyed rotation within 1e-6 of an f64 reference at every sampled time; samplers that set unkeyed joints to identity or map channels to joints by list position fail, naming the joint" | `unkeyed_joints_identity`, `channels_by_position` |

How each test reads its criterion:

- **AC11, the count.** The first draft's walker generator at 10,000 vertices (14 bones, its own `walk`), in a scene
  whose frame draws the character in the prepass (the look's ambient occlusion on), color and object ID (targets
  `final` and `ids`), the sun's 3 cascades and 2 shadowed spots. One `view3d` frame with `counts: true` must sum
  10,000 vertices over the frame's `skinning` rows for the character; the same frame under motion blur at 8 samples
  (adaptive off) 80,000. Under `preskin_per_pass` the sum fails, and the failure names the rows' passes: `prepass`,
  `color`, `cascade.`, `local.spot_a.`, `local.spot_b.`. The frame's `items/walker/bounds` must read the same JSON
  under the twin, and a `verdict` on a claim holding `animation.loop` and `animation.contacts` on the walker must give
  the same requirement rows, `timing` removed (its `check_ms` is wall-clock). Each check must have run (PASS or FAIL,
  not BLOCKED), and the bounds must be two finite corners with low below high, so empty replies don't agree.
- **AC11, the readback.** One `view3d` call draws 20 frames at 24 fps, opened at 0 and played or seeked in the order
  0, 1, 2, 3, 15, 16, 17, 6, 7, 8, 9, 21, 22, 23, 11, 12, 13, 4, 5, 19 (six seeks), all inside the walk's 1 s span.
  At each frame the `preskin` readback's positions must match `items/walker/skinned` within 1e-5 m on every
  component, and those must match the suite's own f64 linear blend skinning of the file at the frame's time within
  1e-5 m (so a CPU evaluation that returned nothing, or the bind pose, can't agree with a matching readback). Under
  `preskin_previous_palette` a seeked frame fails, named `seeked from frame n`.
- **AC12.** `reference.ts`'s chain: nodes shoulder (translation 1 m along x), elbow (1 m along y), wrist (1 m along
  z) in a parent chain, skinned by a mesh node `arm` whose skin lists the joints as [elbow, wrist, shoulder]; its clip
  `bend` keys only the wrist's rotation (LINEAR, 4 keys about one oblique axis, 20° to 50°, span 2 s). `view3d`
  reads each bone's `items/arm#<bone>/world` at 20 frames of 10 fps, each within 1e-6 of the suite's f64 reference
  on every entry. Each failure names `arm#<bone>`. Under `unkeyed_joints_identity` shoulder and elbow fail; under
  `channels_by_position` the channel's node index 2 reaches the shoulder (position 2 of the joints list), so the
  shoulder and the wrist fail.

`TWINS-REFERENCE.txt` holds each twin's reading computed in f64 on these fixtures and the failures the tests' own
checks give on it, with the names each test asks for found.

## How to run

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 CARGO_TARGET_DIR=<this tree>/target \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/526-redraft-b \
  --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
node tests/acceptance/526-redraft-b/twins-reference.ts
```

Each file builds `deep-gpu` (and the AC11 file `deep-show`) through `scripts/lease` and draws on macOS's Metal
device; off macOS each test reads INCONCLUSIVE. The second command prints `TWINS-REFERENCE.txt`'s computed part.

## Surfaces this suite assumes beyond the brief (mine)

1. **Where `skinning` sits.** The brief says each frame's `counts` gains `skinning`; today `counts: true` puts its
   keys on the frame row itself. The suite reads `frame.counts.skinning` when `counts` is an object, else
   `frame.skinning`. It never sets `timings`, whose own `skinning` object would share that key.
2. **Pass names under the twin.** The test asks the count failure to name `prepass`, `color`, `cascade.`,
   `local.spot_a.` and `local.spot_b.` (the brief's base facts, the cascade and face indices left open).
3. **Object ID drawn.** The pass-count frame is captured with `targets: ["final", "ids"]` so that the object ID
   target is drawn.
4. **One claim, two requirements.** The verdict reads one claim holding both animation checks; the loop check names
   `placement: "walker_walk"`, the contacts check `bones: ["foot_l", "foot_r"]`.
5. **Byte for byte.** The bounds compare as `JSON.stringify` of the evaluated value; the checks as each requirement
   row's JSON with its `timing` key removed.
6. **Readback shape.** Each primitive's `positions` in the `preskin` row and in `items/walker/skinned` are
   concatenated in reply order and compared vertex by vertex; normals and tangents are not compared (the criterion
   names vertices).

## Deviations from the criteria's numbers

- The criterion counts 8 passes and says the vertex-stage twin puts 80,000 for one time. The brief's base facts
  draw color and object ID in one pass, so the twin as planted reads 70,000 on this fixture. The test fails the twin
  on the count (10,000 wanted) and doesn't assert its total.
