# #5416 blind acceptance tests: bone channels, skin pose, clips from another asset and bone_map names

Written from the issue, the design and the base commit `b6558a123c` (the head of PR #5411, #526's skinned playback),
without reading any implementation of #5416. The suite reuses #526's suites read-only for surfaces (building and
calling `deep-gpu`, the `view3d` call, reading frames and `items/<id>/skinned`) and `1988/glb.ts` for glTF writing and
f64 sampling; it builds its own rigs in code and computes its own f64 references.

## What was read

- The issue: `gh issue view 5416 --repo windoliver/deepbuild`, its four criteria and its suggested cross-asset fixture.
- The design: `node scripts/design-section.mjs --issue 5416` (Asset: skinned playback), plus Channel and key, the
  asset job's `bone_map` kind and its As built (#1915) note, and the export's `skin.bone_map` field in
  `docs/canvas-primitives.md`.
- For surfaces only: `tests/acceptance/526/gpu/helpers.ts`, `tests/acceptance/526-redraft-b/` (helpers, reference,
  README, lane), `tests/acceptance/1988/glb.ts`, `packages/jobs/asset-tools/mesh/bones.mjs` and `humanoid.mjs` (the
  bone_map job's output), `tests/asset-mesh-jobs.test.mjs` (how the job is called) and
  `crates/deep-canvas-motion/tests/placements_492.rs` (a quat channel on Euler `at/rot` is refused `bad_type`).

## Criteria to tests

| Criterion | ID | Test | Planted twins |
|---|---|---|---|
| Bone channel, add | `#5416 AC1` | `ac1-bone-channels.test.ts`: "a bone channel with blend add turns the spine by its value on top of the clip's pose …" | `bone_channel_add_replaces` |
| Bone channel, replace | `#5416 AC1` | `ac1-bone-channels.test.ts`: "a bone channel with blend replace sets the spine's rotation to its value whatever the clip keys …" | `bone_channel_replace_adds` |
| Skin pose bind | `#5416 AC2` | `ac2-skin-pose.test.ts`: "skin pose bind draws the item's bind pose at every sampled time while a placement plays its clip …" | `skin_pose_ignored` |
| Skin pose clips | `#5416 AC2` | `ac2-skin-pose.test.ts`: "skin pose clips draws the placement's clip at every sampled time …" | `skin_pose_always_bind` |
| from_asset accepted | `#5416 AC3` | `ac3-from-asset.test.ts`: "a clip from_asset naming another asset with the same bone IDs and rest pose, its sibling legs swapped in the joint table, plays on the item …" | `from_asset_by_position` |
| from_asset refused | `#5416 AC3` | `ac3-from-asset.test.ts`: "… whose leg_l rest pose differs by 0.2 mm … is refused skeleton_mismatch naming leg_l …" | `skeleton_mismatch_unchecked`, `skeleton_mismatch_names_by_position` |
| bone_map IDs | `#5416 AC4` | `ac4-bone-map.test.ts`: "an asset carrying the bone_map job's humanoid profile takes hips, spine, head, upper_leg_l and upper_leg_r as its bone IDs …" | `bone_map_ignored` |

How each test reads its criterion:

- **AC1.** A rig hips → spine → head (translations 1 m, 0.3 m, 0.4 m along y) whose clip `walk` keys the spine's
  rotation about z (LINEAR, 0°, 25°, −15°, 10° at 0, 0.7, 1.4, 2 s). A placement plays it; a vec3 channel on
  `items/walker#spine/at/rot` keys (0, 0, 0°) at 0 s to (0, 0, 60°) at 2 s. All rotations are about z, so the
  add/replace result doesn't depend on Euler order or on which side the add multiplies. The spine's world is read
  through `evaluate: ["items/walker#spine/world"]` at 20 frames of 10 fps and compared on all 16 entries within 1e-6
  of hips world × T(spine) × Rz(clip + channel) for add, × Rz(channel) for replace, the clip's angle read from the
  file's f32 keys.
- **AC2.** The same rig and placement; the item's params carry `skin: {pose: bind}` or `skin: {pose: clips}`.
  `items/walker/skinned` at 20 frames must match, within 1e-5 m, the f64 linear blend skin of the bind pose (bind) or
  of the clip at the frame's time (clips).
- **AC3.** The issue's fixture. Target: hips with sibling children `leg_l` (+0.12, −0.1, 0) and `leg_r`
  (−0.12, −0.1, 0), node table [hips, leg_l, leg_r]. Source: the same joints with leg_l and leg_r swapped in the node
  table (and so in the skin's joints and `JOINTS_0`), the same IDs, rest transforms, hierarchy and channel target.
  Both carry a clip `kick` keying only leg_l about x. The target's own `kick` and the source's `kick` (through
  `from_asset: {asset: "source", animation: "kick"}`) must each read hips, leg_l and leg_r by ID within 1e-6 of the
  f64 reference, which keeps leg_r at rest. The drifted source moves only leg_l's rest translation by 0.2 mm; its
  `kick` must be refused `skeleton_mismatch` with `leg_l` in the refusal.
- **AC4.** A rig named as Mixamo names it (`mixamorig:Hips`, `Spine`, `Head`, `LeftUpLeg`, `RightUpLeg`). The test
  runs the real bone_map job (`boneMap` in `packages/jobs/asset-tools/mesh/bones.mjs`, profile humanoid, those five
  bones required) on the file, stores its output beside the asset, and reads `items/walker#hips|spine|head|upper_leg_l|upper_leg_r/world`
  at 20 frames while the file's own clip turns the spine, each within 1e-6 of the f64 reference for the node the map
  names.

Each twin must make its test's own check fail, naming what the table's test title says; a reply refused under a twin
counts as a failure naming every bone it should have read.

## How to run

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 CARGO_TARGET_DIR=<this tree>/target \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/5416 \
  --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
```

Each file builds `deep-gpu` through `scripts/lease` and draws on macOS's Metal device; off macOS each test reads
INCONCLUSIVE. The suite was not run by this job (see `BASE-FAILURE.txt`).

## Surfaces invented here

1. **Bone channel shape.** A document channel `{target: "items/walker#spine/at/rot", type: "vec3", blend, keys}`
   whose values are Euler degrees as `at/rot` takes them (a `quat` channel on `at/rot` is refused `bad_type` at the
   base); `blend` sits on the channel.
2. **Skin field.** `skin: {pose}` sits in the `mesh.asset@1` item's `params`, beside `sha256` and `node`.
3. **The other asset.** The source asset is declared in the document's `assets` under its own name
   (`{sha256, kind: "mesh", license}`) and named by `from_asset.asset`; its file is passed in `view3d`'s `assets`
   map by its sha256, as the item's own asset is.
4. **The refusal.** `skeleton_mismatch` comes back as the `view3d` call's reply `code` (as `bad_time` does at the
   base), and the bone ID appears somewhere in that reply.
5. **How an asset carries its bone_map.** The base gives a mesh asset no way to carry a bone_map profile (only the
   export's `skin.bone_map` names a job output). The suite assumes `assets.<name>.bone_map: <sha256 of the bone_map
   job's output file>`, the file passed in `view3d`'s `assets` map by that sha256.
