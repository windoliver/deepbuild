# Acceptance tests for #284: bone poses from logic arrays

Written blind from issue #284 (its Scope, eight acceptance criteria, Proof line and suggested pose case), the design sections it links (`node scripts/design-section.mjs --issue 284`: Cut, or deferred; Decided; Skinned playback; Asset: skinned playback; Logic `logic@1`; Logic: interpolated writes), its oracle page (`doneright/oracles/issues/284.md`: no upstream test for any criterion) and the base commit `a98f272d5d6e012480139cb519aba0a00769452d`. No implementation of #284 was read. The implementer doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft.

At the base, for surfaces and conventions only: `crates/deep-gpu-layer` (`view3d`'s `evaluate`, `counts`, `timings` with `skinning.cpu_us`, `notices`, `seeks`, `--planted`), `crates/deep-logic` (a quat write is 32 bytes, four f64), `crates/deep-canvas-loop/src/animation.rs` and `crates/deep-canvas-scene3d/src/skinning/tracks.rs` (animation.contacts: frames at the document's rate, backward differences, a slide's `actual {bone, t, speed, height}`), the Driver and Channel sections of `docs/canvas-primitives.md`, `scripts/benchmark.mjs` (`judgeLimit`), and the suites `526/`, `526-redraft-b/`, `527/`, `537/`, `545/`, `545-redraft-ac3/`, `446/`, `194-redraft-ac11/` and `1700/`, whose helpers this suite imports where they fit (`526/gpu/helpers.ts`, `526-redraft-b/helpers.ts`, `526/evaluation/rig.ts`, `1988/glb.ts`, `527/placements/helpers.ts`, `419/helpers.ts`, `428/helpers.ts`) and whose assembler it builds in place (`545/wat`, read only, into `target/acceptance-284-wat`).

## Run them

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 CARGO_TARGET_DIR=$PWD/target \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/284 --testTimeout=600000 --hookTimeout=7200000 --no-file-parallelism
npx tsc -p tests/acceptance/284/tsconfig.json
```

Each file builds `deep-gpu` (`ac4` also `deep-show`) and #545's assembler through `scripts/lease`, so `lane.json` runs the suite alone with every file slow and `ac7-budget.test.ts` timed. Off macOS, or where `view3d` answers `unsupported_platform` or `gpu_unavailable`, a drawing test fails `INCONCLUSIVE:`; an assembler that doesn't build or refuses a program fails `BLOCKED:`; a build with no grant fails `INCONCLUSIVE:`. None is a pass. `BASE-FAILURE.txt` records the base: the type check is clean, and the suite got no test grant in its 60-minute wait, so it has not yet run there.

## Criteria, tests and twins

IDs are `scripts/proof-change.mjs`'s: `#284.` and the first 8 hex digits of the SHA-256 of each criterion's text, trimmed, white space collapsed. Each test's title starts `AC<n> #284.<id>`. `twins.json` maps each criterion to its planted twin, a value of `deep-gpu run --planted <name>` that its own test must fail.

| Criterion | ID | Tests | Planted twin |
| --- | --- | --- | --- |
| AC1 an 87-bone walk against f64 forward kinematics | `#284.1b614933` | `ac1-walk.test.ts`: every bone's `items/walker#<bone>/world` at 50 sampled steps (0, 3, … 147), played and seeked backwards through the same 50, within 1e-5 of `fk` (rig.ts) of the stored rotations; the twin's first failure names `walker#hips` | `pose_in_joint_order` |
| AC2 eight characters reading one array | `#284.69b850e1` | `ac2-eight.test.ts`: `c0` … `c7` with `from` 0, 87, … 609, each bone at steps 0, 5, 10, 15 and 20 within 1e-5 of its own slice; the twin's first failure names `c<i>#<bone>` | `pose_from_off_by_one` |
| AC3 clip, then pose, then an added bone channel | `#284.55ee6569` | `ac3-order.test.ts`: over the `sway` clip placed with `blend: replace`, a pose of x-rotations and four `blend: add` channels of 15° about x; every bone at the pose's rotation plus its channel's, within 1e-5 at 0, 0.5, 1 and 1.5 s; the twin's first failure names `walker#hips` | `clip_after_pose` |
| AC4 20 Hz logic drawn at 60 fps with `interpolate: linear` | `#284.dbc6b23f` | `ac4-interpolated.test.ts`: at frames 3k + 1 (k = 1 … 12), each bone's local rotation (its parent's world inverted, times its own) within 1e-6 of the rotation of `nlerp(q(k − 1), q(k), 1/3)`; the twin's first failure names frame 4. animation.contacts through `deep-show`'s verdict raises the slides the stored steps give and no others: each foot at every frame 3k, k = 1 … 59, at 0.1312 m/s within 1e-3; the drawn blend moves no foot faster than 0.044 m/s, so a check that read it would pass | `blend_toward_next_step` |
| AC5 a zero quat, a NaN and a quat of length 1.01 | `#284.b2674f51` | `ac5-out-of-range.test.ts`: step 12 writes `[0, 0, 0, 0]` on `upper_arm_l`, `[NaN, 0, 0, 1]` on `lower_leg_r` and 1.01 × (40° about z) on `head`; at step 12 those three bones are at rest and every other bone at its stored rotation, steps 11 and 13 as stored; frame 12 alone raises `column.out_of_range`, once for each of the three, naming the item, the bone, the value and step 12 | `pose_normalizes_long_quat` (fails naming `walker#head`) |
| AC6 one palette per changed slice | `#284.7d40396d` | `ac6-palette-uploads.test.ts`: eight characters whose slices hold still but `c3`'s, which changes at step 20; frame 20's `palette_uploads` is exactly `["c3"]`; the twin fails with `writes 8 palettes` | `palette_uploads_every_item` |
| AC7 budget beside 2,784 drivers | `#284.1a8c5511` | `ac7-budget.test.ts`: first both documents pose the same eight characters (each bone within 1e-5 of the stored slice at step 3); then, where `judgeLimit` can judge, five runs of 120 frames, each run's reading the median over frames 10 to 119 of `skinning.cpu_us` ÷ 8, against 100 µs; one run through 2,784 drivers, its reading printed beside. FAIL fails; anything but PASS is `INCONCLUSIVE:` | none named |
| AC8 shown to you | `#284.9da0562a` | `ac8-taste.test.ts`: the check run (below) | none named |

## Assumed surfaces

The issue names the `pose` fields, `column.out_of_range` and its four names, the counts and the budget, but no call or reply field. These are this job's choices, the most natural extensions of the base's surfaces; the implementer provides exactly these, or a dispute goes to a blind redraft.

1. `params.pose: {array: "<logic>.<name>", bones: [bone, …], from: u32, blend: "replace"}` on `mesh.asset@1`, beside `sha256` and `node`; `bones` lists bone IDs (here every node name, in the node order the glb lists them, which is the reverse of its skin's joints array).
2. A pose quat is `[x, y, z, w]`, glTF's order, as the logic module lays a quat out (four f64); the rig's bones have no rest rotation, so a pose quat is each bone's local rotation at its rest translation.
3. `deep-gpu run`'s `view3d` steps a document's `logic@1` items over the frames it draws, as #537's suite has it, and `evaluate: ["items/<id>#<bone>/world"]` reports 16 column-major numbers per frame, in world space with the item's own `at.pos`, as the frame drew the bone (with `interpolate: linear`, the blend).
4. With `counts`, each frame reports `palette_uploads`: a list holding one item ID for each write the frame made to a skinned item's palette buffer.
5. A frame of `view3d` that reads an out-of-range quat lists in its `notices` a `{code: "column.out_of_range", item, bone, value, step}`, `value` the four numbers as stored (a NaN as `null`, `"NaN"` or a NaN), on the frame whose step wrote it.
6. With `timings`, each frame's `skinning.cpu_us` (a base field) is the CPU the frame spent posing its skinned items, applying a pose array or the channels and drivers that write the bones, and evaluating their bones.
7. A bone's rotation driven number by number: a `quat` channel `items/<id>#<bone>/at/rot` with `blend: replace` holding `[0, 0, 0, 1]`, and four drivers `{target: "items/<id>#<bone>/at/rot/<k>", expr: "v", vars: {v: "drv.n<NNNN>"}}`, `k` 0 to 3, each var a scalar f64 write (`count: 1`) of the logic item `drv`.
8. A bone channel `items/walker#<bone>/at/rot` of `type: "vec3"` (degrees about x, y, z) with `blend: "add"` adds onto the posed rotation.
9. `deep-show`'s verdict runs a document's logic items and evaluates its skinned items' poses from them for animation.contacts, reading the values the steps stored; the program is listed in the document's `assets` as `<name>_program: {sha256, license}` and kept in the evidence store, as #537's suite did.
10. The planted names `pose_in_joint_order`, `pose_from_off_by_one`, `clip_after_pose`, `blend_toward_next_step`, `pose_normalizes_long_quat` and `palette_uploads_every_item`, each reachable only through `deep-gpu run --planted <name>`.

## The fixtures

- **The character** (rig.ts): 87 bones, node names as bone IDs: hips, spine, chest, upper_chest, neck, head, jaw, two eyes; per side a shoulder, upper and lower arm, hand and five fingers of three bones; per side an upper and lower leg, a foot and toes (each foot 2 cm above the ground at rest); four hair strands of four, three cape strands of four and two holsters of two. Each bone skins a box from its head to its first child's (a 2.5 cm cube for a leaf). Its skin lists the joints in the reverse of the node order. The glb carries one clip, `sway`, which turns every bone 20° to 39° about z.
- **The programs** (`tableProgram`, helpers.ts): a table of poses (rows of 87 quats) and a schedule; step k copies, for each of its slices, the row the schedule names for step k (the last schedule entry from then on) into the write region at 4096. Each run's expected values are `storedAt(table, k, slice)`.
- **The walk** (`walkPose`): a 60-row cycle, a second at 60 Hz. **The creep** (AC4): hips turned 1.2° more each step about y, the legs at rest so the feet stay 2 cm up and move 2.2 mm at each step, every other bone on a 12-step cycle.

## The taste call

`ac8-taste.test.ts` draws through `view3d` in #428's show look: `walk.png` (the walker at step 15, 960 × 720), `crowd.png` (the eight at step 20, 1280 × 720) and `walk.apng` (the walk's first second at 30 frames a second, 480 × 360), each from the frame's final target, written to `docs/evidence/284/` (ignored by git; `node scripts/evidence-media.mjs push 284 <file>…` puts them on `refs/evidence/284`), and prints their SHA-256s. It then reads `tests/acceptance/284/TASTE.json`: `{"issue": 284, "criterion": "#284.9da0562a", "verdict": "looks_right" | "looks_wrong", "who", "when": ISO 8601, "screenshots": {"walk.png", "crowd.png", "walk.apng": sha256}, "note"?}`. None, or a call on other pictures, fails `INCONCLUSIVE:`; `looks_wrong` fails; `looks_right` on exactly this run's pictures passes. No test judges a picture. This job recorded no call.

## Readings where the issue leaves a choice

- **"Seeked or played"**: one session plays steps 0 to 147; another starts at 147 and seeks back through the same 50 steps.
- **"Naming the first bone that differs"**: failures run in sampled-time order, then bone order; under joint order the first is `walker#hips`, which the test checks from the reference before it runs the twin.
- **"Draws each bone at the nlerp … within 1e-6"**: the bone's local rotation, compared as a rotation matrix, so a quat's sign never counts. nlerp takes the shorter arc. The issue's suggested q / −q case isn't a criterion and isn't run: at a third of the way, nlerp of q and −q is the same rotation with or without the sign choice.
- **"animation.contacts reads the stored values"**: the creep's stored steps jump a planted foot 2.2 mm once a step (0.131 m/s on that frame), while the drawn blend moves it 0.044 m/s, under the default 5 cm/s; so the check's slides tell which it read.
- **"Only their bone at rest"**: the bone's local rotation is its rest's; its children keep their own stored rotations.
- **The budget**: `judgeLimit` (five runs; INCONCLUSIVE off a reference Mac or under load) on each run's median `skinning.cpu_us` ÷ 8 µs; the drivers' run is one reading, printed beside, never gated.

## Not tested, because no criterion reaches it

`bones: all`, `blend: add` on a pose, `pose_positions` and `pose_scales`, bone constraints and spring chains over a pose, the logic guide's footsteps and muzzle, and the suggested q / −q case. They are follow-ups for the implementer's own tests.
