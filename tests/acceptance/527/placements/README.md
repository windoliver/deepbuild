# #527 blind acceptance tests, part placements

Written blind from issue #527, the design sections it links (`node scripts/design-section.mjs --issue 527`), its oracle page, the owner's blind brief for this part, and the base commit `2f549b7ecb70b9ffc34301674ad5e6bfee212439`. No implementation of #527 was read.

## What was read

- Issue #527: the criteria AC2, AC3, AC4, AC13, AC14 and AC15, their expected values, and the planted programs AC13, AC14 and AC15 name.
- The design sections the issue links, chiefly Placement (`only`, `except`, `with_descendants`, the half-open span `[start, start + span)`, `blend: add` with `add_from`), Placement: root motion (`root: in_place | keep | along {curve, speed | from_clip, start: u | continue}`, `root_bone`), Constraint: bones (`limit {rot: per axis [deg, deg]}`, owners written `item#bone`, binding by bone ID) and the checks animation.contacts reads.
- The oracle page for #527: none of these six criteria has an upstream test; every comparison here is ours.
- At the base, for surfaces only: `crates/deep-gpu-layer/src/view3d.rs` (frame n drawn at n × 705,600,000 ÷ fps flicks, `seeks`), `crates/deep-canvas-motion/src/doc.rs` (placement `repeat`, `span`, `start`), `crates/deep-canvas/src/document/check.rs` (profiles), the animation.contacts check, curve@1 from #441, the bone_map job `packages/jobs/asset-tools/mesh/bones.mjs`, and the helpers of the suites `tests/acceptance/526/gpu`, `526-redraft-b`, `526/evaluation`, `1938`, `1988`, `441`, `492` and `5416`, which this suite imports.

## Criteria, tests and twins

| Criterion | ID | Tests | Planted twins |
| --- | --- | --- | --- |
| AC2 root along a curve with a speed | `#527.8ef4d22f` | `ac2-along-at-speed.test.ts`: `AC2 #527.8ef4d22f a walk whose root travels 1.5 m/s placed along a curve at 1.8 m/s passes animation.contacts at 5 cm/s`; `AC2 #527.8ef4d22f the item runs the curve at 1.8 m/s and the clip plays at rate 1.2: …` | none named |
| AC3 a placement with only: [arm_r] | `#527.a9c1772e` | `ac3-bone-mask.test.ts` on `fixtures/parity/animation/bone-mask.film`: `AC3 #527.a9c1772e the wave placed with only: [arm_r] over the idle clip turns upper_arm_r, lower_arm_r, hand_r and finger_r …, and every other bone's world equals the idle clip alone bit for bit at 20 sampled times` | none named |
| AC4 a walk, then a stop that continues | `#527.cb360e42` | `ac4-walk-then-stop.test.ts`: `AC4 #527.cb360e42 the walk at the default from_clip speed and the stop with the default start: continue keep the item's arc length within 1 mm …`; `AC4 #527.cb360e42 animation.contacts at 5 cm/s passes the walk and the stop across the handoff, while the same stop at a constant speed of 1.4 m/s fails it naming the planted foot foot_r` | none named |
| AC13 a nod added on the head only, then a limit | `#527.52653594` | `ac13-masked-add.test.ts`: `AC13 #527.52653594 the nod pitches the head 14° at its peak …`; `AC13 #527.52653594 with a limit {rot} of ±10° on the head, the head reads 10° …` | `add_ignores_only`, `limit_before_add` |
| AC14 half-open spans | `#527.13477a70` | `ac14-half-open-span.test.ts`: `AC14 #527.13477a70 the elbow reads 40° one flick before 1 s and 90° at 1 s and one flick after, played through those flicks and reached by seeks; …` | `span_includes_end` |
| AC15 masks and constraints bind by bone ID | `#527.4adc2012` | `ac15-bone-ids.test.ts`: `AC15 #527.4adc2012 one skin exported twice, the second with its joints array reversed, poses every bone ID to the same world matrix within 1e-6 …`; `AC15 #527.4adc2012 a mask naming the bone walker#tail, which this skin lacks, is refused at check, naming the address` | `mask_bits_by_joint_index` |

`twins.json` lists the planted twins by criterion. Each twin runs inside its own criterion's test as `deep-gpu run --planted <name>` and must fail that test's own check, naming what the criterion says.

## How each test reads its criterion

- Every reading is `items/walker#<bone>/world`, 16 column-major numbers, through one `deep-gpu run` of `view3d` calls with `evaluate`, or an animation.contacts row of a `deep-show run` verdict, as `tests/acceptance/526/evaluation/ac2-loop-contacts.test.ts` runs it. References are computed in f64 from the same glb the program reads.
- AC2: a walk clip whose root travels 1.5 m/s over a 1 s cycle, repeated three times and placed `root: {along: {curve: path, speed: 1.8}}` on a curve@1 bezier arc of exactly 6 m (radius 30 m). animation.contacts (feet `foot_l`, `foot_r`, 3 cm, 5 cm/s) must pass. At 40 fps for 2.5 s, the hips' arc length on the curve must be 1.8 t within 1 mm, and each foot's place in the hips' frame must be the clip's pose at local time (1.2 t) mod 1 within 0.1 mm, which reads the rate 1.8 ÷ 1.5. The fixture asserts the feet slide at rate 1 and do not at rate 1.2.
- AC3: `bone-mask.film` places the idle clip, then the wave clip with `only: [arm_r]`; `arm_r` resolves through the humanoid bone_map to upper_arm_r, lower_arm_r and hand_r, and hand_r's child finger_r, which the profile leaves unmapped, rides with it. Both clips key every bone, so the wave would move any bone it reached. At 20 frames the four arm bones must match the wave's pose over the idle parents within 1e-5, and every other bone must equal the same film drawn without the wave, bit for bit. The test asserts the film names this suite's glb and its bone_map by hash.
- AC4: the walk at `from_clip` speed, three cycles to 3 s, then the stop clip (2.2 s, root decelerating from 1.5 m/s to rest 1.5 m later) with the default `start: continue`. At 500 frames (96 fps) the hips' arc length must equal the summed root travel within 1 mm, and from 5 s the hips must be within 1 cm of the curve's end. animation.contacts must pass on that film and fail, with an issue naming foot_r, on the same film with the stop at `speed: 1.4`. The fixture asserts that neither foot slides in the first and that foot_r, planted at the handoff, slides first in the second.
- AC13: hips, spine, neck and head; the base clip holds the head at 6° about x and turns the neck 3° to −3°; the nod keys neck and head 0°, 8°, 0° at 0, 1 and 2 s and is placed `blend: add, only: [head]`. At 200 frames (100 fps) the head's pitch in its parent's frame must be 6° plus the nod within 0.01°, 14° at 1 s, and hips, spine and neck must equal the base clip alone bit for bit. With `limit {rot: [[-10, 10], …]}` on `walker#head` the head must read the limited sum, 10° at 1 s. `add_ignores_only` must fail naming walker#neck; `limit_before_add` must fail naming walker#head.
- AC14: an arm whose elbow `hold` clip holds 40° and `bend` clip holds 90°; placement `bend_90` starts at 1 s and is listed first, placement `hold_40` starts at 0 with `span: 1s`. At fps 705,600,000 frame n is flick n, so frames 705,599,999, 705,600,000 and 705,600,001 are one flick before, at and one flick after 1 s. They are read played (from 705,599,999, three frames) and seeked (from 0, then seeks to each), and must read 40°, 90° and 90° within 0.001°. `span_includes_end` must fail naming hold_40.
- AC15: an 18-bone humanoid exported twice with the same nodes, the second with its skin's joints array reversed (its inverse bind matrices and JOINTS_0 follow), each with its own bone_map. Idle on every bone, the wave with `only: [arm_r]`, and `limit {rot}` holding `walker#lower_arm_r` to ±45° about z while the wave turns it to 80°. At 20 frames every bone must read the same world in both files within 1e-6 and match the f64 reference within 1e-5. `mask_bits_by_joint_index` must fail naming walker#lower_arm_l, the first bone that bits set by joint index on the reversed skin move. The same film with `only: [walker#tail]` must be refused, and the refusal must name walker#tail.

## How to run

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 CARGO_TARGET_DIR=$PWD/target node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/527/placements --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
```

Each file builds `deep-gpu` (and AC2 and AC4 also `deep-show`) through `scripts/lease` and draws on the machine's Metal device, so `lane.json` runs the suite alone with every file slow. `BASE-FAILURE.txt` holds what the base printed.

## Surfaces invented here

The design names these; this suite picks their spelling where the design leaves it open.

- The placement field `only` (the design's `only: [bone | chain]`, beside `except` and `with_descendants`, left at its default `true`), written as an array: chains `["arm_r"]` and `["head"]` as the issue writes them, and the bone sub-address `["walker#tail"]`.
- `root: {along: {curve: <item ID>, speed: m/s}}` and `root: {along: {curve: <item ID>}}` for the design's `root: along {curve, speed | from_clip, start: u | continue}`, as a one-key object the way `interp: {bezier: …}` is written; `from_clip` and `start: continue` are left to their defaults.
- A bone constraint `{kind: "limit", owner: "walker#<bone>", rot: [[lo, hi], [lo, hi], [lo, hi]]}` in degrees about x, y and z, in the document's `constraints` map, for the design's `limit {rot: per axis [deg, deg]}` with an `item#bone` owner.
- The mask's refusal is read as any `view3d` reply carrying a `code` whose text contains `walker#tail`; the code itself is not pinned.
- The planted names `add_ignores_only`, `limit_before_add`, `span_includes_end` and `mask_bits_by_joint_index`, passed as `deep-gpu run --planted <name>`.
- The item is assumed to face along the curve's tangent with its local +z, where the clip's root travels; AC2's and AC4's fixture assertions compute slides on that assumption.
