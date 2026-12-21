# #286 blind acceptance tests, a redraft of AC6

Written blind from issue #286, the design sections it links (`node scripts/design-section.mjs --issue 286`) and Compile, validate and cache, its oracle page, the owner's blind brief and the base commit `31ee05376bc179bf1228b105e3093f2c4a4bd951`. No implementation of #286 and no other `tests/acceptance/286*` folder was read.

## Why a redraft

The first draft wrote its NaN normal with a graph of `origin: composed`. The operator check's values stage refuses a composed graph with a step it can't prove finite (`operator.value`, naming the step), so the check refuses that operator and it never writes a NaN normal. Only a first-party operator, one whose `origin` isn't `composed`, is admitted with an unproven step (`first_party` in `crates/deep-canvas-effects/src/values.rs`). Here the operator that writes the NaN is `origin: pack`; the one that writes the zero normal stays composed.

## Correction of test 1

As first committed (`eb0e4594e6`), test 1 read the check's verdict from `view3d`: the pack's document draws a frame, the composed one is refused with `operator.value`. Its run at the base showed that `view3d` doesn't carry that verdict: the composed document's reply was a drawn frame with no `code`. The base's code says why. `view3d` draws an item whose operator the check refuses without that operator, and its `operators` rows name every `gpu.material@1` item as `drew: operator` (`report` in `crates/deep-gpu-layer/src/effects/authored.rs`), so the pack's drawn frame showed no admission either.

Test 1 now asks the base's `check_operator` call, which answers with the check's own `outcome` and `issues`. The same graph is sent twice, only `origin` differing. Its meaning is unchanged, and so are tests 2 and 3, the tolerances and the twin.

## What was read

- Issue #286: criterion 6, its expected values and its planted twin. The oracle page: criterion 6 has no upstream test.
- Design: GPU operator; Operator output; Operator output: vertex steps before skinning; Asset: skinned playback; Asset: meshes; Compile, validate and cache.
- At the base, for surfaces only: `crates/deep-canvas-effects/src/{values,check,check/inner,graph/read,module,emit}.rs`, `crates/deep-canvas/src/steps.rs`, `crates/deep-gpu-layer/src/{opframe,effects,effects/check_operator,effects/authored}.rs`, `crates/deep-effects-render/src/{compile,docops/methods}.rs`, `crates/deep-scene3d-render/src/{op,skins}.rs`, `crates/deep-canvas-scene3d/src/{skinning,shore}.rs`, `crates/deep-physics-rapier/src/shapes.rs`, and the suites `487`, `526/gpu`, `526/evaluation`, `528/bounds`, `927`, `1988` and `2009`. Helpers are imported from `526/gpu`, `526/evaluation`, `528/bounds`, `1988` and `2009`.

## Criterion, tests and twin

| Criterion | ID | Tests in `ac6-invalid-normal.test.ts` | Planted twin |
| --- | --- | --- | --- |
| AC6 an invalid normal keeps the vertex's own | `#286.5706b22b` | the NaN operator is one the check admits; two waving flaps with zero and NaN normals; the planted twin | `normal_invalid_written` |

1. **The NaN operator is admitted.** The same steps, with `position@1` and `normal@1` in place of the `bind` inputs, written to `emission`, go to `check_operator`. As `origin: pack` the outcome is `accepted` with no issues, which includes one run on the GPU. As `origin: composed` it is `refused`, and `operator.value` names exactly `x_out`, `y_out` and `z_out`, the steps that give the NaN's bits back as f32. Every surface here is the base's, so this test should pass at the base; the corrected test has not run yet (`BASE-FAILURE.txt`).
2. **The criterion.** One `view3d` of three frames (t = 0, 0.25 and 0.5 s):
   - `preskin` reads back `flap_zero` and `flap_nan`: each vertex past x = 0.25 m, written a zero or a NaN normal, keeps its own normal, posed, within 1e-4; every other vertex takes the normal the operator wrote, posed; every vertex is lifted 3 cm in bind space, within 1e-5 m.
   - Each frame's `notices` holds exactly one `operator.normal_invalid` for `zero_normal` on `flap_zero` and one for `nan_normal` on `flap_nan`, each naming vertex 3, the first of twelve.
   - `items/<item>/skinned`, which checks read, holds the unmoved positions and the mesh's own normals.
   - `deep-physics`'s `built_shapes` builds the slab's mesh collider from its unmoved vertices, while `preskin` reads the slab back 3 cm higher.
3. **The twin.** `deep-gpu run --planted normal_invalid_written` writes the zero normal in place of the vertex's own. The drawn normals' check must fail, naming `flap_zero vertex 3`.

## The fixtures (`fixture.ts`)

- **The flap**: 6 × 4 vertices, 10 cm apart, skinned to `base` and its child `hinge`, each vertex to one bone, each with its own normal. The clip `wave` turns both bones through one second, so each frame is its own evaluated time with its own palette. The f64 reference poses it with `526/evaluation/rig.ts`.
- **The operators**: a valid vertex is written its normal with the lanes rolled, (y, z, x), so no step does arithmetic. The NaN is carried as bits: each lane is `bitcast@1` to u32, `select@1` picks 0x7fc00000 past x = 0.25 m, and `bitcast@1` returns it to f32 last, so no f32 operation runs on a NaN and a compiler that assumes finite arithmetic can't drop it.
- **The slab**: a box with one morph target at weight 0 and no skin, since physics refuses a skinned item as a collider's source (`physics.source_moves`, #927). Its operator only lifts, so no notice may name it.
- Both glbs pass the pinned glTF Validator 2.0.0-dev.3.10 with no error, warning or info.

## How to run

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 CARGO_TARGET_DIR=$PWD/target node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/286-redraft2-ac6 --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/286-redraft2-ac6/tsconfig.json
```

The file builds `deep-gpu` and `deep-physics` through `scripts/lease` and draws on the Metal device; elsewhere it reads INCONCLUSIVE. `lane.json` runs it alone.

## Surfaces invented here

- `origin: pack` on a document's `gpu.material@1`, as the base's operator reader already takes it.
- The notice's `op` and `item` are the document's item IDs, and its `vertex` is the vertex's place in the primitive's POSITION accessor, counted from 0.
- A material with an operator reaches a mesh asset through the item's `material`.
- The twin's name, `normal_invalid_written`, is the first draft's, as the brief says.
