# #527 acceptance tests, part constraints

Blind acceptance tests for seven of #527's criteria: closed-form look_at and reach2, look_at on the shot's camera, per-bone scheduling with `cycle` refusals, a fading influence, reach2's degenerate pole, and props held on a bone. They were written from the issue, the design and base commit 2f549b7ecb only. No implementation of #527 was read.

## What was read

- Issue #527's body and its acceptance criteria. Each criterion's id is the sha256 of its trimmed text.
- `docs/canvas-primitives.md`: Constraint, Driver, Channel, Shot and Transition. Also the scene3d sections of the design that the issue links.
- The base surfaces, as their suites and crates write them:
  - `deep-gpu run` and its `view3d` call, with `evaluate`, `seeks` and frame `notices` (`crates/deep-gpu-layer/src/view3d*.rs`, `view3d/history.rs`, `fed.rs`).
  - Bone channels on `items/<id>#<bone>/at/{rot,pos,scale}` and the bone world reading `items/<id>#<bone>/world`, as #5416's suite and `crates/deep-canvas-scene3d/src/skinning*.rs` write them.
  - The constraint and driver fields that `crates/deep-canvas-motion/src/doc.rs` reads.
  - Shots and transitions as `crates/deep-canvas-scene3d` reads them.
- Helpers from `tests/acceptance/526/gpu`, `526-redraft-b`, `5416` and `1988`, imported as they stand.

## Criteria, tests and twins

| Criterion | Test file | Twins |
|---|---|---|
| AC1 #527.cd19f6ba | `ac1-closed-form.test.ts` | `reach2_keeps_previous_bend_side`, `reach2_iterates_to_tolerance` |
| AC5 #527.fc73d67f | `ac5-look-at-camera.test.ts` (two tests: the cut and the cross-fade) | `look_at_camera_reads_document_camera` |
| AC8 #527.9cede3e0 | `ac8-bone-order.test.ts` (two tests: the accepted order and the two refusals) | `bones_scheduled_per_item` |
| AC9 #527.55ec5d0c | `ac9-influence-order.test.ts` | `influence_zero_drops_reads` |
| AC10 #527.b51d1b01 | `ac10-pole-sweep.test.ts` | `reach2_raw_cross_product` |
| AC11 #527.7c96e038 | `ac11-prop-list-order.test.ts` | `constraints_sorted_by_kind` |
| AC12 #527.e96686cf | `ac12-prop-bone-scale.test.ts` | `prop_scales_after_rotating`, `copy_target_in_bone_space` |

AC8 to AC12 name their planted programs. AC1 and AC5 name none, so their twins are the wrong programs that the criterion's words rule out:
- AC1: "keep no bend side from an earlier frame" and "never iterate".
- AC5: aiming at the document's camera rather than the shot's.

Each test runs with `--planted <twin>`, and the twin must fail that test's own check, naming what the criterion names.

## How each test reads its criterion

The fixtures are built from three rigs, with dyadic bone lengths so f32 glTF values are exact.
- A figure: chest, neck, head and a two-bone arm.
- An arm bent at rest.
- A single hand bone at (1, 2, 0) m.

Each test computes its references in f64 in `reference.ts`.

- **AC1.** A cup moves on keys, and a pole circles the root–cup line in 45° steps. The head's look_at must aim at the cup within 1e-6 rad. The reach2 must put the hand on the cup and the elbow on the closed-form point on the pole's side, both within 1e-6 m, at all 40 frames (20 fps over 2 s). The 40 frames are then reached again by seeks that jump half a turn of the pole at every step, and they must equal the played frames bit for bit. "Never iterate" reads as: the answer equals the closed form, and does not depend on where the previous frame was. "No bend side from an earlier frame" reads as: seeks across half a turn give the played values.
- **AC5.** Shot a, from camera A, and shot b, from camera B, are joined by a cut in one document and by a 0.4 s cross-fade in another. The look_at's target is `camera` and its limits hold both cameras. Under the cut, every frame's head aims within 0.5° of its active shot's camera. That covers frame 10, the first frame after the cut. In the cross-fade, the two frames inside the window (t = 0.9 s and 1.0 s) must carry one side per shot, and each side's head aims within 0.5° of that side's camera.
- **AC8.** A driver on `hand#forearm` sets the forearm's z rotation to minus upper_arm's world z rotation, while upper_arm turns 0° to 60° over 2 s. If the driver evaluates after upper_arm at each time, the forearm stays level at the point that upper_arm's rotation at that same time gives. This is checked within 1e-6 at all 20 frames. A driver on upper_arm that reads its own world must come back as `code: cycle` naming `upper_arm`. A reach2 on upper_arm, forearm and wrist whose target is the finger beyond the wrist must come back as `cycle` naming all three bones. The item-level scheduler twin refuses the first document and fails.
- **AC9.** A head look_at follows a rolling ball. Its influence is keyed 1 from 0 to 0.4 s, 0 from 0.8 to 1.2 s, and 1 again from 1.6 s. The same document without the constraint is the masked one. At influence 1, the head aims at the ball within 1e-6 rad. At influence 0, the head's and neck's world matrices equal the masked document's bit for bit, played and seeked. Every frame reached by a seek equals the same frame played. One run of seeks that crosses the fade both ways cannot pass with two different evaluation orders, so this checks that the order is the same at every time.
- **AC10.** The target sits 0.5 m along x from the root. The pole moves from 0.05 m above that line to 0.0025 m below it over 1 s, sampled at 1,000 fps. It enters the 1° cone at frame 870 and crosses the line between frames 952 and 953. At each pair of consecutive frames, the elbow's turn as seen from the root must be no more than the pole's own turn seen from the root, plus 1e-9 rad. `reach2_degenerate` must be raised on exactly the frames inside the cone, naming upper_arm, forearm, hand and the frame's time (in flicks or as a document time). Frames reached by seeks around the cone, including 952 → 953 backwards, must equal the played ones, notices included. The raw-cross-product twin flips the elbow about 77° at t = 0.953 s, and its failure names that time.
- **AC11.** The hand bone is held at +90° about z by a replace channel. The cup is held by `child_of` at (1, 0, 0) and must read (1, 3, 0) m. With a world `copy` of location toward (4, 5, 0) then a world `limit` of x to 3 m, it must read (3, 5, 0) m. With the two in the other order, it must read (4, 5, 0) m. Each is within 1e-6 m. "List order" is the order of the document's `constraints` map. The kind-sorting twin reads one position for both orders, and its failure names `cup`.
- **AC12.** The same hand also gets a scale channel at (2, 1, 1), so the cup must read (1, 4, 0) m. A world `copy` toward (5, 4, 0) at influence 0.5 then reads (3, 4, 0) m. Each is within 1e-6 m. The scale-after-rotate twin (1, 3, 0) and the bone-space-target twin (−1, 8, 0) each fail naming `cup`.

## How to run

The suite is alone and `binary`, as `lane.json` says: every file builds `deep-gpu` through `scripts/lease` and draws on the Metal device.

```
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 CARGO_TARGET_DIR=<worktree>/target \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/527/constraints --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
```

A run without a Metal device, or one where `deep-gpu` reports `unsupported_platform`, ends `INCONCLUSIVE`, never as a pass.

## Surfaces invented here

The issue and the design name these, but the base does not have them. Their spelling here is this suite's guess:

- `items/<prop>/world`: a plain item's evaluated world matrix as a `view3d` `evaluate` path, 16 numbers in column-major order, like a bone's.
- `item#bone` as a constraint `owner`, `parent`, `target` and `chain` entry: `figure#hand`, `hand#finger`.
- `space: 'world'` on `copy` and `limit`.
- Look_at `up` and `limits: {yaw: [lo, hi], pitch: [lo, hi]}` in degrees. `target: 'camera'` means the camera of the shot that draws the frame.
- reach2's `pole` as an item id, with the owner being the chain's first bone.
- A constraint `influence` written as `{keys: {id: {t, value, interp}}}`, like a channel's keys.
- Driver targets and variables on bones: `items/<id>#<bone>/at/rot/2` and `items/<id>#<bone>/world/rot/2`.
- `cycle` as a `view3d` reply's `code`, with the reply's text naming the bone, or each of the chain's bones.
- `reach2_degenerate` as an entry of a frame's `notices`, `{code: 'reach2_degenerate', ...}`, whose text names the chain's bones and the frame's time in flicks or as a document time.
- `sides: [{shot, values}]` on a frame inside a cross-fade, with one entry per shot, each carrying that side's `evaluate` values.
