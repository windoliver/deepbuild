# Acceptance tests for #526, blind redraft a: criteria 11 and 12

Written blind, before any implementation, by a redraft job that saw only issue #526, the design sections it links and
commit `fc9e080d15` (base `fe5c2e690b` plus the first draft in `../526/`). It redrafts the tests of two criteria from
their text; the first draft stays as it is. The implementer never edits these files (AGENTS.md, Proof).

## What was read

- Issue #526 (Scope, Fields, the 15 criteria, Proof) and its Oracle page (`doneright/oracles/issues/526.md` on
  DeepBuildAI/deepbuild's `doneright` branch), which lists no upstream test for criteria 11 and 12.
- `node scripts/design-section.mjs --issue 526`: Skinned playback; Asset: meshes; The order of one evaluation; Clip;
  Placement; Motion blur; Check input: loop kinds; Asset: skinned playback, its bounds and its plants.
- `AGENTS.md` and the owner's surface brief for this job (the `deep-gpu run` and `deep-show run` calls, `view3d`'s
  `evaluate`, `preskin`, `counts` additions, bone IDs, documents with clips and placements, the planted programs, and
  the base fact that a report check's verdict row carries a wall-clock `timing: {check_ms}`).
- For surfaces only: the first draft's `gpu/helpers.ts` (imported: the leased builds, `cleanEnv`, `writeAsset`,
  `writeJson`, `blurLook`, `LICENSE`), `gpu/walker.ts`, `gpu/README.md`, `gpu/BASE-FAILURE.txt`,
  `evaluation/helpers.ts`, `evaluation/rig.ts`, `evaluation/fixtures.ts` and `evaluation/BASE-FAILURE.txt`; not the
  first draft's AC11 or AC12 test files. `423/helpers.ts` (`look`), `419/helpers.ts` (motion blur fields),
  `1729/helpers.ts`, `1938/helpers.ts` and README (`scenarioOf`, `claimOf`, `verdict`, `rowOf`, `putEvidence`,
  `gpuGate`), `1988/glb.ts` (`GlbWriter`, `readGlb`, `worldMatrices`), `422/` (the sun's `cascades`, `split`,
  `shadow_far`), `2888/helpers.ts` (shadowed spots, `light_policy`), `2516/helpers.ts` (the look's `ao`).
- At the base, for call shapes only: `crates/deep-gpu-layer/src/view3d_args.rs` (`from`, `seeks`, `counts`,
  `evaluate`), `view3d/history.rs` (how a chain of seeks is walked), `view3d_reply.rs` (counts written on the frame row),
  `crates/deep-show/src/verdict.rs` (a report row's `results` and `timing`), `crates/deep-show/Cargo.toml`.

## Criteria to tests

IDs are the first 8 hex digits of SHA-256 of each checkbox's text (`criterionId`). Every test's name starts with them.

| AC | ID | Criterion (short) | Tests |
|---|---|---|---|
| 11 | `#526.338d5225` | One pre-skin per evaluated time on a pass-count fixture; read-back within 1e-5 m at 20 times, seeked or played; bounds and checks unchanged under the vertex-stage twin; two twins | `ac11-preskin.test.ts`: (1) 10,000 vertices through the palette in each of 20 played and 20 sought frames, 80,000 in 8 rows at 8 motion-blur samples, and the read-back against the CPU-skinned vertices (themselves held to this folder's f64 linear blend) within 1e-5 m at the 20 times played and sought; (2) the bounds at 20 times and the `animation.loop` and `animation.contacts` readings byte for byte with and without `preskin_per_pass`; twin `preskin_per_pass` fails the count naming `prepass`, `color`, `cascade.0`–`cascade.2` and both spot maps; twin `preskin_previous_palette` fails the read-back at a frame reached by a seek |
| 12 | `#526.d5f99fad` | A clip keying only the third joint of a chain whose first two joints sit 1 m along x and y; f64 reference within 1e-6; two twins | `ac12-chain.test.ts`: (1) each joint's world and own transform at 48 played times against the f64 reference within 1e-6; twin `unkeyed_joints_identity` fails naming `first` and `second`; twin `channels_by_position` fails naming `first` (the joint the channel reached) and `third` (the keyed joint) |

`twins.json` maps each criterion to its planted programs. `TWINS-REFERENCE.txt` holds, for each twin, what this
folder's own check functions report on what the twin would read, computed in f64 by `twins-reference.ts`.

## Fixtures (`figure.ts`, `chain.ts`)

- **The walking figure**: 11 joints in node order (hips, spine, head, two arms, two legs of thigh, shin and foot), a
  tube of 8-vertex rings around each joint, exactly 10,000 vertices, the rings near a joint blended with its parent;
  POSITION, NORMAL, JOINTS_0 (u8), WEIGHTS_0; inverse binds from the bind pose. Its clip `walk` keys the hips'
  translation and the spine, arms, thighs and shins' rotations, LINEAR, 9 keys over 1 s, the last equal to the first.
  Its feet pass under 3 cm at metres a second, so `animation.contacts` has slides to read. The document draws it on a
  floor with the look's ambient occlusion on (the prepass), `targets: ['final', 'ids']` (color and object ID), a sun
  with 3 cascades over 2.4 m and two shadowed spots straight above it; the camera looks down on it from 0.2 m above the
  head, so its vertices reach into all three cascade slices (`TWINS-REFERENCE.txt` lists the depths).
- **The chain**: nodes `first` (translation 1 m along x), `second` (1 m along y), `third` (1 m along z), a box of 24
  vertices on each; the skin lists its joints `third, second, first`, so position 2 of the list is `first`, not the
  keyed node 2; the clip `bend` keys only `third`'s rotation, LINEAR, 5 keys over 2 s about an oblique axis.
- **The f64 references**: the figure's skinned positions as the linear blend of joint world × inverse bind over the
  file's own f32 keys and weights (renormalized), through `1988/glb.ts`'s `worldMatrices`; the chain's locals as the
  node translations and the keyed rotation slerped along the shorter arc.

## Run them

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  CARGO_TARGET_DIR=<this tree>/target node scripts/throttle.mjs test --wait 60 -- npx vitest run \
  --root tests/acceptance/526-redraft-a --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
```

Each file builds `deep-gpu` through `scripts/lease`; `ac11-preskin.test.ts` builds `deep-show` too. Every test draws
on macOS's Metal device and reads INCONCLUSIVE elsewhere. `node tests/acceptance/526-redraft-a/twins-reference.ts`
rewrites `TWINS-REFERENCE.txt` without building anything.

## Surfaces this job chose beyond the owner's brief (mine)

1. **Where the skinning rows sit.** The base writes its counts as fields of each frame row, so a test reads
   `frames[i].counts.skinning` when `counts` is an object, and else the row's own `skinning` list.
2. **Seeking.** A sought run is one `view3d` call with `from` and the base's chain of `seeks: [{after, to}]` visiting
   the 20 frames in a fixed scrambled order; each frame is read by its `frame` number.
3. **Motion blur.** #419's look field `motion_blur: {scope: 'declared_moves', method: 'samples', samples: 8,
   adaptive: false, …}` with `class: 'export'`, one frame at t = 0.5 s, the placement as the declared move; "one per
   sample" is read as 8 skinning rows of 10,000.
4. **The 8 passes.** The prepass by the look's `ao`, object ID by the `ids` target, the cascades by `light.sun@1`'s
   `cascades: 3, split: 0.5, shadow_far: 2.4`, the spot maps by `light_policy: {shadowed: {spots: 2}}`; a spot map's
   pass is matched by the prefix `local.<light ID>.`.
5. **The CPU read.** `items/walker/skinned` has one entry `{node: "body", primitive: 0}`; positions are compared (the
   criterion's 1e-5 m), normals are not.
6. **Byte for byte.** The bounds are compared as the JSON of each frame's value; a check's reading is its verdict
   row with `timing` removed (the base fact: `timing.check_ms` is wall-clock), compared as JSON. Both rows must decide
   (PASS or FAIL); the loop row must carry a numeric `{item, pose_deg, root_m}` result and the contacts row an
   `animation.contacts` issue with `actual`, so two empty readings can't agree. Both requirements sit on one claim.
7. **A joint's own transform** is read as its parent's world⁻¹ × its world, from `items/rig#<joint>/world` at 48
   played frames (24 fps over the 2 s clip).

## Where this suite reads the criteria narrowly

- **AC11's "80,000 for one time" under the vertex-stage twin.** The owner's base facts draw color and object ID in one
  pass (`color`), so the twin as defined writes 7 rows, 70,000 vertices, for one time. The twin test holds it to
  failing the count and naming the passes (`prepass`, `color`, `cascade.0`–`2`, `local.spot_a.`, `local.spot_b.`),
  not to the number 80,000.
- **"The CPU-skinned vertices"** are the program's own CPU evaluation (`items/walker/skinned`); the test also holds
  that evaluation to this folder's f64 linear blend within the same 1e-5 m, so a read-back and a CPU read that are
  both the bind pose don't pass.
