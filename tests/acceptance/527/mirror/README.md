# #527 blind acceptance tests, part mirror: `mirror: true` on a skinned clip placement

Written from the issue, the design and the base commit `2f549b7ecb` without reading any implementation of #527.
This part covers criteria 16 to 20, the mirror criteria. The suite builds its own fixture character in code, runs the
real bone_map job on it, and computes its own f64 references.

## What was read

- The issue: `gh issue view 527 --repo windoliver/deepbuild`, its Scope lines on `mirror` and clip facts, and
  criteria 16 to 20. The criterion IDs are computed as `scripts/proof-change.mjs` computes them.
- The design: `node scripts/design-section.mjs --issue 527` (Skinned playback, The order of one evaluation,
  Placement, Placement: only, Placement: root motion, Constraint: bones), plus Asset: skinned playback, its plants
  and bounds sections, Curve `curve@1`, Marker, Content key and Asset job in `docs/canvas-primitives.md`. The design
  has no words on `mirror` beyond the issue's own.
- The issues the criteria lean on: #1060 (clip facts and `anim.agree`, open and not built at the base) and #1614
  (`rig.audit`'s rest-length and rest-position measures, open and not built at the base).
- For surfaces only: `tests/acceptance/526/{gpu,evaluation}`, `526-redraft-b`, `5416` (the `view3d` call, `evaluate`
  paths `items/<id>#<bone>/world`, `seeks`, `--planted`, `deep-show run` with `verdict` and animation.contacts),
  `1938/helpers.ts` (the scenario and the verdict's row), `1988/glb.ts` and `526/evaluation/rig.ts` (glTF writing and
  f64 sampling), `packages/jobs/asset-tools/mesh/{bones,humanoid,serve}.mjs` (the bone_map job and the tool protocol),
  `crates/deep-gpu-layer/src/view3d_args.rs`, `crates/deep-canvas-loop/src/animation.rs` (the contacts check's input
  fields) and `crates/deep-canvas-scene3d/src/skinning.rs` (how an asset carries its bone map:
  `assets.<name>.bone_map`).

## The fixture character

`character.ts` writes one skinned glTF: hips, spine, head, both arms (upper_arm, lower_arm, hand) and both legs
(upper_leg, lower_leg, foot), node names the humanoid profile's IDs, left on +x. Its rest pose is symmetric across the
sagittal plane x = 0. The bone_map job (`boneMap`, profile humanoid, all fifteen bones required) maps it, and the map
rides on the asset as `assets.rig.bone_map`, so the sides come from the bone map. Two clips:

- `walk` (2.4 s): the hips travel +z at 0.5 m/s; the spine sways about (0, 1, 0.5); arms and legs swing about axes
  with a sideways part, so the reflection of a rotation differs from the rotation; the feet are keyed in the hips'
  space so their world paths hold still through each stance. In f64 the feet plant (3 cm, 5 cm/s, 0.1 s) at frames
  2 and 38 (right) and 20 and 56 (left) at 30 fps, and never slide.
- `turn` (1.2 s): the hips travel (1.2, 0, 0.4) m and yaw −90° over the first second, then hold; a spine key at
  1.2 s gives the clip its span, so the end pose is read at 1 s inside the placement's half-open span.

`characterGlb(LONGER_UPPER_ARM)` is the same rig with the left upper arm 8% longer (0.2484 m against 0.23 m).

## Criteria to tests

| Criterion | ID | Test | Planted twins |
|---|---|---|---|
| AC16 mirrored walk | `#527.08aa2fff` | `ac16-mirror-walk.test.ts`: "every bone of the mirrored walk, at 50 sampled times played and seeked, is within 1e-5 m of the reflection …" | `mirror_without_reflected_rotations` |
| AC17 mirrored turn | `#527.100009b1` | `ac17-mirror-turn.test.ts`: "the turn … plays mirrored with a yaw of +90 degrees and a travel of (-1.2, 0, 0.4) m within 1e-6"; "placed root: along a curve, the mirrored turn keeps the item's arc length within 1 mm …" | none named |
| AC18 contacts and clip facts | `#527.6b502bbe` | `ac18-mirror-facts.test.ts`: "the mirrored walk passes animation.contacts at 5 cm/s, its clip facts list a left-foot plant at each frame …" | `facts_keep_sides` |
| AC19 uneven rig refused | `#527.04504da4` | `ac19-mirror-refused.test.ts`: "a rig whose left upper arm is 8% longer than its right is refused for mirror …" | none named |
| AC20 one clip | `#527.e010e91d` | `ac20-one-clip.test.ts`: "with the walk placed as written and mirrored, the document's content keys list one clip …" | `mirror_writes_second_clip` |

Each twin runs inside its own test through the surface's planted switch (`deep-gpu run --planted <name>`, or
`DEEP_527_PLANT=<name>` for the facts job) and must make that test's own check fail, naming what the criterion says.

## How each test reads its criterion

- **AC16.** One document places `walk` on two items at the origin: `walker` as written and `mirrored` with
  `mirror: true`. One `deep-gpu run` draws it twice: played (frames 0 to 49 at 25 fps) and seeked (the same 50 frames
  through a scrambled chain of `seeks`). At every frame, every bone of `mirrored` must lie within 1e-5 m of
  (−x, y, z) of its mirror bone's position in `walker` as the same call read it (`_l` ↔ `_r`, centre bones their own),
  and `walker` itself must read its clip's f64 pose within 1e-5 m, so the reflected play is the walk. Failures are
  listed by call, then time, then bone in the skeleton's order. The planted mirror's first failure must name
  `mirrored#head` at frame 0 (t = 0 s): in f64, swapping channels without reflecting rotations first moves the head,
  as the spine's sideways sway at t = 0 is kept unreflected, whether or not translations are reflected.
- **AC17.** The turn on `walker` as written and on `mirrored` with `mirror: true`; `items/<id>#hips/world` at t = 0
  and t = 1 s. The travel is the change in position, and the turn is the rotation at 1 s relative to the one at 0,
  compared entry by entry with a pure yaw: −90° and (1.2, 0, 0.4) m as written, +90° and (−1.2, 0, 0.4) m mirrored,
  each within 1e-6 (metres for the travel; the rotation's entries, about 1e-6 rad, for the yaw). Then both placements
  take `root: {along: {curve: path}}` on a linear curve@1 (0, 0, 0) → (1, 0, 0) → (1, 0, 2), so arc length and straight
  distance differ past the corner; at 24 frames of 20 fps each item's position must lie, by arc length along the curve,
  within 1 mm of the clip's horizontal root travel at that local time, read in f64 from the file's keys.
- **AC18.** One test, since animation.contacts alone would also pass a program that ignores `mirror`. The clip_facts
  job runs three times on the asset and its bone map: the source (`mirror: false`), the mirror (`mirror: true`) and
  the planted job (`mirror: true`, `DEEP_527_PLANT=facts_keep_sides`). The source must list at least one right-foot
  plant, and the mirror a left-foot plant at each frame the source lists one. Then one `deep-show run` verdict on the
  mirrored walk's placement judges animation.contacts (`bones: [foot_l, foot_r]`, `speed: 0.05`), which passes with
  nothing raised, and `anim.agree` twice: with the mirror's facts it passes; with the planted job's facts it fails,
  and an anim.agree issue names one of that job's footstep markers by its name.
- **AC19.** The uneven rig in two documents drawn by one `deep-gpu run`: placed with `mirror: true`, the reply is
  refused (`code` set) and its text names `upper_arm_l`, `upper_arm_r`, 0.2484 m and 0.23 m (each within 1 mm); placed
  as written, it is drawn and every bone reads its clip's f64 pose within 1e-5 m at 20 frames of 10 fps.
- **AC20.** The walk on `walker` as written and on `mirrored` with `mirror: true`; at 20 frames each item's
  `items/<id>/clips` lists the clips it plays, each with its content key. Over both items and all frames the keys must
  be exactly one; the planted job that writes a second, mirrored clip must read two and fail the count.

## How to run

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 CARGO_TARGET_DIR=<this tree>/target \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/527/mirror \
  --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
```

Each file builds `deep-gpu` or `deep-show` through `scripts/lease`. The `deep-gpu` files draw on macOS's Metal device;
off macOS they read INCONCLUSIVE. `BASE-FAILURE.txt` records the one run asked for at the base.

## Surfaces invented here

1. **`mirror` on the placement.** `mirror: true` sits on the clip placement beside `clip`, `slots` and `blend`, as the
   issue writes it.
2. **Sides from the bone map.** The asset carries the bone_map job's output as `assets.<name>.bone_map: <sha256>`,
   the file passed in `view3d`'s `assets` map by that sha256 and kept in deep-show's evidence store, as the base reads
   it for bone IDs.
3. **"First bone and time".** Failures are ordered by call (played, then seeked), then sampled time, then bone in the
   skeleton's order (hips, spine, head, the left arm, the right arm, the left leg, the right leg), so the first
   failure of a planted run names the first bone and time it moves.
4. **The yaw's tolerance.** "within 1e-6" reads as metres for the travel and as the rotation matrix's entries (about
   1e-6 rad) for the yaw: the clip's −90° key is stored in f32, and its own yaw is 2e-6° off 90° when read without
   normalizing.
5. **The item's arc length.** `items/<id>/at/pos` read through `evaluate` is the item's position as root motion moves
   it; its arc length is that of the nearest point on the curve's polyline.
6. **The clip facts job.** Kind `clip_facts`, run as the asset tools run their kinds: `node
   packages/jobs/asset-tools/mesh/run-clip-facts.mjs`, stdin `{params, inputs: {mesh, bone_map}}` in base64, stdout
   `{outputs: {facts}}`. Params `{animation, mirror: bool, rate: Hz}`. Its planted program is chosen by
   `DEEP_527_PLANT` in its environment.
7. **The facts layout.** The `facts` output is JSON (`clip.facts@1`) with `markers: [{name, t, bone}]`; a footstep
   marker carries `bone` (`foot_l` or `foot_r`) and `t` in flicks of the clip's local time, read as the frame
   round(t × rate ÷ 705,600,000).
8. **`anim.agree`'s input.** A requirement `{kind: "anim.agree", item, placement, facts: <sha256>}`, the facts file in
   the evidence store. Its failure names a marker when an anim.agree issue's JSON holds the marker's `name`.
9. **The refusal for mirror.** The mirrored placement on the uneven rig refuses the `view3d` call (its reply's
   `code`, as `skeleton_mismatch` does at the base); no code is fixed, and the reply's text carries the pair's bone
   IDs and both lengths in metres.
10. **The clips a document plays.** `evaluate: ["items/<id>/clips"]` reads, at each frame, the clips the item plays
    as `[{clip, key}]`, `key` the clip's content key (32 lowercase hex); "the document's content keys" are those keys
    over every item and frame.
11. **The planted programs' names**: `mirror_without_reflected_rotations` and `mirror_writes_second_clip` for
    `deep-gpu run --planted`, and `facts_keep_sides` for the facts job.
