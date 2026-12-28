# Blind acceptance tests for #526, part I (import and conformance)

Written blind by a job that saw only issue #526, the design and the base commit `fe5c2e690b`, with the owner's surface
brief. No implementation of #526 was read. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute
goes to a blind redraft (design: Dogfooding). This folder covers AC3, AC4, AC8, AC9 and AC10; the other criteria are
parts E and G.

## What was read

- Issue #526: scope, fields, the 15 criteria, Proof, and its Oracle page (`doneright/oracles/issues/526.md` on
  DeepBuildAI/deepbuild's `doneright` branch), with the vendored glTF Validator test folders it links.
- `node scripts/design-section.mjs --issue 526`: Skinned playback, Asset: meshes (with "As built (#435)"), The order of
  one evaluation, Clip, Placement, Decided (its skinning and oracle-lane rows), Check input: loop kinds, Asset: skinned
  playback, and its bounds and plants sections.
- `AGENTS.md`, its Proof section above all.
- For surfaces only: `tests/acceptance/423/` (the build, `readGltf`, `accessor`, `none`), `428/` (the Khronos cache
  folder), `435/import/` (`runGpu`, the `probe` call, `GlbWriter`), `125/probe-redraft-b/` (`samples.json`, `layOut`,
  the pinned Khronos glTF Validator 2.0.0-dev.3.10), `1988/glb.ts` (column-major `trs`, `multiply`), `1729/` (documents
  naming mesh assets in `assets`), `492/` and `1801/` (clips and placements in a document), and at the base
  `crates/deep-gpu-layer/src/view3d*.rs` and `crates/deep-canvas-scene3d/src/gltf/probe.rs` for what `view3d` and the
  probe already answer (a frame's `values`; an unnamed animation's name).

Helpers come read only from those suites. The validator's loader is copied from `../../125/probe-redraft-b/helpers.ts`,
which doesn't export it.

## Criteria and tests

The ID is the first 8 hex characters of the SHA-256 of the checkbox's text (trimmed, whitespace collapsed, `- [ ] `
dropped), as `scripts/proof-change.mjs` computes it. None of these criteria names a planted twin; `twins.json` is empty,
and each test fails at the base for the reason below.

| AC | ID | File | Tests |
|---|---|---|---|
| AC3 | `#526.8065aff4` | `ac3-limits.test.ts` | A vertex with 6 nonzero influences over `JOINTS_0`/`JOINTS_1` is refused `skin_influences` with `count: 6`, its `what` naming 6, and a vertex with 4 imports; a skin of 300 joints is refused `skin_bones` with `count: 300`, its `what` naming 300, and one of 256 imports |
| AC4 | `#526.6d772301` | `ac4-joint-order.test.ts` | The probe's `bones` table of a six-node rig (joints listed child first as `[3, 2, 1]`, a non-joint node `""` between two joints, a non-joint scene root, a mesh node with its own translation and scale, two nodes named `Bone`, one unnamed) is exactly `rig_root`, `bone_1`, `bone_2`, `node_3`, `body_mesh_`, `node_5` with names and joint flags; and at the bind pose every node's `items/rig#<bone>/world` is the item's transform × the node's world in the file, and every vertex of `items/rig/skinned` is Σ w × (joint world × inverse bind) × v placed by the item, the mesh node's own transform ignored, within 1e-5 m |
| AC8 | `#526.e33775a5` | `ac8-conformance.test.ts` | Over `fixtures/parity/io/gltf-conformance.scene`: negative and duplicate input times, a non-unit rotation key and a one-key CUBICSPLINE sampler are each refused with exactly the code and JSON pointer the scene gives, and the Khronos glTF Validator gives each that same one error; the fifth-influence fixture, in which the validator finds no error, is refused `skin_influences` with `count: 5`. The skin with no `inverseBindMatrices` imports, and its skinned vertices are Σ w × joint world × v (identity inverse binds), within 1e-5 m |
| AC9 | `#526.29d1a6ef` | `ac9-validator-folders.test.ts` | Each of the 37 `.gltf` files of the validator's `test/base/data/animation`, `animation_data` and `skin` folders at `602c54043b`: one whose `.report.json` lists no error (severity 0) imports; any other is refused, its `issues` holding exactly the report's errors as distinct (code, pointer) pairs, its `code` and `path` its first issue's |
| AC10 | `#526.050e9fa6` | `ac10-samples.test.ts` | RiggedSimple, RiggedFigure, CesiumMan, Fox, SimpleSkin, RecursiveSkeletons and InterpolationTest, fetched by hash at `edc7c9e67c`, aren't committed and import; each of their 17 animations then plays through a clip and a placement, and at 20 sampled times every joint and every keyed node's `items/model#<bone>/world` is within 1e-5 of the f64 reference in `reference.ts` |

`reference.ts` is the f64 reference: glTF's samplers (STEP holds; LINEAR lerps translation and scale and slerps rotation
on the shorter arc; CUBICSPLINE is the Hermite form with tangents scaled by the key interval, rotations normalized after;
a time before the first key or past the last holds that key) on the file's own key values, each node T × R × S (or its
`matrix`), composed parent × child from the scene's roots under the item's transform, and linear blend skinning with the
weights renormalized.

## The fixtures

- `fixtures.ts` builds every `.glb` in code with `../../435/import/fixtures.ts`'s `GlbWriter`; nothing binary is
  committed. Each format fixture was run once through the pinned validator while writing: the five AC3 and AC4 rigs and
  the no-IBM and fifth-influence rigs have no error, and each refusal fixture has exactly the one error its scene entry
  names.
- `fixtures/parity/io/gltf-conformance.scene` names AC8's fixtures in two separate groups, `format_rules` (the glTF
  format's own rules, with the validator's codes and pointers) and `our_limits` (ours, with our code and count).
- `validator-files.json` pins the 77 files of the validator's three folders (37 `.gltf`, their 37 reports, 3 `.bin`
  buffers) by path, SHA-256 and size at `KhronosGroup/glTF-Validator@602c54043ba66856b2e68c40fdf2bced975cdb8a`. They are
  fetched on first use into `~/.cache/deepbuild-acceptance/khronos` by hash, as the sample models are, and laid out under
  the test's temp folder with each `.bin` beside its `.gltf`. The oracle page also lists `skin_data`; the criterion names
  three folders, so that one isn't in.

## Run them

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 scripts/lease cargo build --locked -p deep-gpu-layer --bin deep-gpu
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/526/import --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/526/import/tsconfig.json
```

Each file builds `deep-gpu` (`cargo build --locked --bin deep-gpu`, through `../../423/helpers.ts`) into the checkout's
target folder, or `$CARGO_TARGET_DIR`. AC3 and AC9 need only the probe; AC4, AC8's second test and AC10 run `view3d`,
which needs macOS's Metal device and reads INCONCLUSIVE elsewhere. The first run fetches the samples (about 1.3 MB),
the validator's test files and the validator's tarball; without the network and an empty cache, those tests read
BLOCKED.

## Surfaces this suite invented (mine, beyond the brief)

1. A clip names an unnamed glTF animation by the name the probe gives it in `probe.mesh.animations[k].name` (the base
   probe already names one by its index as a string, `"0"`). RiggedSimple, RiggedFigure, CesiumMan and SimpleSkin have
   unnamed animations.
2. A bones row's `name` is the file's own string, so a node named `""` has `name: ""`; `null` is for a missing name.
3. Documents declare `requires.modules: {scene3d: "^1", motion: "^1"}` (as 1801's and 1051's do); each clip is
   `clip<k>` and each placement `play<k>` with `order: "a<k>"`, `start: "0s"`, and the document's `transport.span`
   covers the clip.
4. `items/<id>/skinned` and `items/<id>#<bone>/world` are read with no placement playing, at the bind pose.
5. A `view3d` frame n at `fps` is at t = n / fps (the base's frame clock); each fps is a divisor of 705,600,000, so every
   sampled time is a whole number of flicks, and the 20 frames 1 to 20 all fall inside the clip's span.
6. A refusal's `issues` is compared with the expected errors as a set of distinct (code, path) pairs, both ways; a
   report that lists one (code, pointer) twice (`animation/empty_objects.gltf`) needs it once.
7. For our own limits nothing is asserted about the refusal's `path` or `issues`; the count must stand in its `what` as
   a whole number.
8. AC10 holds every node a skin lists as a joint and every node the playing animation keys (InterpolationTest has no
   skin, so its keyed nodes are its bones) to the reference, on all 16 numbers of the world matrix.

## At the base

`BASE-FAILURE.txt` holds the run at `fe5c2e690b`: all 8 tests fail, none passes, each for the expected reason. The base
probe has no `bones`, no `skin_influences` or `skin_bones` refusal and no animation or skin format rules (it admits 28 of
the 30 validator files that have an error, and refuses the two byteStride files `out_of_range` with no `issues`), and
`view3d` answers null for `items/<id>#<bone>/world` and `items/<id>/skinned`. The pinned validator agrees with every
AC8 fixture's expected errors, and the seven samples are fetched, uncommitted and admitted at the base.
