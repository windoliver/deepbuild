# Blind acceptance tests for #528, part import (the Khronos samples, glTF's morph layouts and the validator's mesh folder)

Written blind by a job that saw only issue #528, the design it links, its oracle page and the base commit `a98f272d5d`,
with the owner's surface brief. No implementation of #528 was read. The implementing agent doesn't edit these files
(AGENTS.md, Proof); a dispute goes to a blind redraft (design: Dogfooding). This folder covers AC1, AC4 and AC5; the
other criteria are other parts.

## What was read

- Issue #528: scope, fields, the 7 criteria, Proof, and its oracle page (`doneright/oracles/issues/528.md` on
  DeepBuildAI/deepbuild's `doneright` branch), with the upstream files it links at their pinned commits: the Khronos
  glTF Validator's `test/base/data/mesh` folder at `602c54043b` (listing, the morph files and their reports) and the
  three Khronos sample models at `edc7c9e67c`.
- `node scripts/design-section.mjs --issue 528`: Skinned playback, Asset: meshes (with "As built (#435)"), Asset: morph
  targets.
- glTF's own text, for the layout example AC4 names: the Morph Targets section of `specification/2.0/Specification.adoc`
  in KhronosGroup/glTF (its example of three primitives with default weights `[0.5, 1.75]`, "the number of morph
  targets of the mesh is the number of morph targets of the first mesh primitive that has morph targets", and the
  formula A' = A + Σ ΔA_m × W_m).
- `AGENTS.md`, its Proof section above all.
- For surfaces only: the helpers of `tests/acceptance/423/`, `428/`, `435/import/`, `526/import/`, `526/gpu/`,
  `526-redraft-b/`, `527/placements/`, `125/probe-redraft-b/`, `1988/glb.ts` and `1994/`, and at the base
  `crates/deep-gpu-layer/src/view3d_args.rs` and `view3d/history.rs` (how `seeks: [{after, to}]` orders frames) and
  `crates/deep-canvas-scene3d/src/gltf/walk.rs` (a dropped primitive is named `<mesh>/<index>`).

Helpers come read only from those suites. `pinnedBytes` is copied from `../../526/import/helpers.ts`, which doesn't
export it.

## Criteria and tests

The ID is the first 8 hex digits of SHA-256 of the checkbox's text (trimmed, whitespace collapsed, `- [ ] ` dropped), as
`scripts/proof-change.mjs` computes it.

| AC | ID | File | Tests | Planted twins |
|---|---|---|---|---|
| AC1 | `#528.d2b7b2af` | `ac1-khronos-morph-samples.test.ts` | AnimatedMorphCube, MorphPrimitivesTest and MorphStressTest, fetched by hash at `edc7c9e67c`, aren't committed and import. Each of their animations plays through a clip and a placement (MorphPrimitivesTest has none and is read at its own default weight 0.5), and at 20 sampled times every vertex of every primitive in `items/model/skinned` is within 1e-5 of the f64 reference in `reference.ts`. The same 20 frames reached by a chain of seeks (20, 1, 19, 2, … 10) equal the played frames bit for bit | `morph_weights_kept_between_frames` must fail, naming AnimatedMorphCube |
| AC4 | `#528.40953725` | `ac4-gltf-morph-layouts.test.ts` | Over `fixtures/parity/io/gltf-morph-layouts.scene`: glTF's example imports with `probe.mesh.targets` counting 2 targets on mesh 0 and listing COLOR_0 in its row's `dropped`, and the probe's `dropped` lists `{primitive: "0/2", input: "targets/1/COLOR_0"}`. At the file's own weights (0.5, 1.75), and at (1.75, 0.5), (0.5, 0.5) and (1.75, 1.75) through `params.weights`, primitives 1 and 2's positions and primitive 1's normals match the f64 reference within 1e-5, primitive 0's positions and normals equal its base bit for bit, and the receipt holds a warning on the item naming COLOR_0. The twin whose third primitive has one target is refused exactly MESH_PRIMITIVES_UNEQUAL_TARGETS_COUNT at `/meshes/0/primitives/2/targets`, its `what` naming `morph_layouts`; the twin whose third primitive's first target moves NORMAL is refused exactly MESH_PRIMITIVE_MORPH_TARGET_NO_BASE_ACCESSOR at `/meshes/0/primitives/2/targets/0/NORMAL` | `targets_count_strict` must fail naming MESH_PRIMITIVES_UNEQUAL_TARGETS_COUNT; `untargeted_primitive_morphed` must fail naming primitive 0 |
| AC5 | `#528.3a40e1b1` | `ac5-validator-mesh-folder.test.ts` | The 7 morph files of the validator's `test/base/data/mesh` at `602c54043b`: each imports if its report keeps no error, else is refused with exactly the report's errors as distinct (code, pointer) pairs, its `code` and `path` its first issue's, where a MESH_PRIMITIVES_UNEQUAL_TARGETS_COUNT message that counts a primitive with no targets against the others is no error; so `morph_unequal_targets_count.gltf` is refused only at `/meshes/0/primitives/1/targets`. Its second mesh on its own imports, and the entry's `warnings` hold exactly the two messages the report gives on it, re-pointed to `/meshes/0/…` | `targets_count_strict` must fail, naming `morph_unequal_targets_count.gltf` |

`reference.ts` is the f64 reference: glTF's A' = A + Σ ΔA_m × W_m on the file's own f32 values, an attribute a target
leaves out reading as zero deltas, positions placed by the mesh node's world (T × R × S from the scene's roots, the item
at the origin); normals morphed the same way and turned by the node's world, then made unit length. Weights at t come
from the clip's own `weights` channel (LINEAR lerps, a time before the first key or past the last holds that key), and
with no animation from the node's `weights`, else the mesh's, else zeros.

## The fixtures

- `fixtures.ts` builds the three AC4 `.glb` files in code with `../../435/import/fixtures.ts`'s `GlbWriter`; nothing
  binary is committed. The layout follows glTF's own example, with the change AC4 names: the third primitive's second
  target moves COLOR_0 (a VEC4) where the example's is empty. Positions and normals are chosen so every target delta
  turns the normal, and the normal stays well away from zero length at these weights.
- Each was run once through the pinned Khronos glTF Validator 2.0.0-dev.3.10 while writing. It reports on all three
  MESH_PRIMITIVES_UNEQUAL_TARGETS_COUNT at `/meshes/0/primitives/1/targets` and `/meshes/0/primitives/2/targets` and
  MESH_INVALID_WEIGHTS_COUNT at `/meshes/0/weights`, all from counting the targetless primitive 0, and on the NORMAL
  twin also MESH_PRIMITIVE_MORPH_TARGET_NO_BASE_ACCESSOR at `/meshes/0/primitives/2/targets/0/NORMAL`. The scene's
  expected refusals are what is left once glTF's current text is applied.
- `validator-files.json` pins the 7 morph `.gltf` files of the validator's mesh folder and their 7 reports by path,
  SHA-256 and size at `KhronosGroup/glTF-Validator@602c54043ba66856b2e68c40fdf2bced975cdb8a`. They are fetched on first
  use into `~/.cache/deepbuild-acceptance/khronos` by hash, and laid out under the test's temp folder.

## Run them

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 scripts/lease cargo build --locked -p deep-gpu-layer --bin deep-gpu
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/528/import --testTimeout=7200000 --hookTimeout=7200000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/528/import/tsconfig.json
```

Each file builds `deep-gpu` through `scripts/lease` (`../../526/gpu/helpers.ts` `useBin`) into the checkout's target
folder, or `$CARGO_TARGET_DIR`. AC5 needs only the probe; AC1 and AC4's first test run `view3d`, which needs macOS's
Metal device and reads INCONCLUSIVE elsewhere. The first run fetches the samples (about 640 KB) and the validator's 14
files; without the network and an empty cache, those tests read BLOCKED.

## Surfaces invented here (mine, beyond the issue, the design and the brief)

1. "Every morph file" in the mesh folder is the 7 files whose names say `morph`; the 5 other files there with
   `targets` (`empty_object`, `invalid_attribute`, `invalid_attribute_escaped_name`, `invalid_indexed_attribute`,
   `valid`) are about other rules and aren't held here.
2. A MESH_PRIMITIVES_UNEQUAL_TARGETS_COUNT message "counts a primitive with no targets against the others" when its
   pointer names a primitive with no targets, or one whose count equals that of its mesh's first primitive with
   targets (glTF's rule for the mesh's count). Every other error of a report stays an error.
3. AC5's "there the mesh imports and the message becomes a warning" is read on the validator's own file cut to its
   second mesh (`{...file, meshes: [meshes[1]]}`), since the file as a whole is refused for its first mesh. The pinned
   validator 2.0.0-dev.3.10 gives that cut file exactly the two re-pointed errors (and an UNUSED_OBJECT info).
4. In a refusal, `issues` is compared with the expected errors as a set of distinct (code, path) pairs, both ways, and
   its `code` and `path` are its first issue's (as `../../526/import` reads refusals).
5. A target with no `extras.targetNames` is named by its index, so `params.weights` keys glTF's example's targets as
   `"0"` and `"1"`; with no `params.weights` and no clip, the file's own mesh weights hold.
6. `items/model/skinned` rows are matched to the file's primitives by `primitive` alone (each file has one mesh node),
   and their positions are in world space with the item at the origin. "Bit for bit" compares numbers at f32
   precision, `Object.is(Math.fround(got), Math.fround(base))`, so the JSON writer's choice of digits doesn't matter.
   Normals are compared as directions (both made unit length), since glTF's formula leaves them unnormalized and a
   renderer normalizes them; a primitive with no NORMAL attribute has no normals compared.
7. AC4's "at weights 0.5 and 1.75" is read both ways: the file's own weights (0.5 for the first target, 1.75 for the
   second, as glTF's example sets them), their swap, and both targets at 0.5 and at 1.75. "Every weight" is those four.
8. The warning on the item is a `receipt.warnings` row whose `item` is the item and whose text names COLOR_0, read from a
   `view3d` call with `imports: true, receipt: true`.
9. AC1's sampled times are frames 1 to 20 at the lowest frame rate dividing 705,600,000 whose frame 20 falls before the
   end of the animation (5, 3, 12 and 4 fps for Square, Individuals, TheWave and Pulse; 12 fps for MorphPrimitivesTest),
   so the 20 times spread over each animation and each is a whole number of flicks. A frame reached by a seek must
   equal the played frame bit for bit.
10. Planted programs: `morph_weights_kept_between_frames` blends each frame with the weights the frame drawn before it
    evaluated, so vertices lag one drawn frame behind t and a seek lands on the frame it left; `targets_count_strict`
    counts a primitive with no targets against the others, as the validator release does, and refuses the mesh with
    MESH_PRIMITIVES_UNEQUAL_TARGETS_COUNT; `untargeted_primitive_morphed` gives a primitive with no targets the deltas
    of its mesh's first primitive that has them, vertex by vertex.

## At the base

Not run at `a98f272d5d`: `deep-gpu` built there through `scripts/lease`, but no test grant came within the throttle's
60 minutes, so the suite never started. `BASE-FAILURE.txt` gives what the lease and the throttle printed, what did run
without the suite (the TypeScript check, the pinned validator on every fixture, the f64 reference on the cached
samples), and what each test is expected to show at the base.
