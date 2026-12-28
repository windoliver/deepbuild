# #286 blind acceptance tests, part inputs

Written blind from issue #286, the design sections it links (`node scripts/design-section.mjs --issue 286`: GPU operator, Operator output, Operator output: vertex steps before skinning, Asset: skinned playback, Asset: meshes), its oracle page, `AGENTS.md`, the owner's blind brief for this part and the base commit `31ee05376bc179bf1228b105e3093f2c4a4bd951`. No implementation of #286 was read or looked for.

## What was read

- Issue #286: criteria AC4 and AC7, their expected values, and the planted program AC4 names.
- The oracle page for #286: criteria 4 and 7 have no upstream test; the glTF Validator's `invalid_attribute` cases test names that break the naming rule, not the listing of valid application-specific attributes, so every comparison here is ours.
- At the base, for surfaces only: `crates/deep-canvas-effects/src/graph.rs` (an input's `from` and its closed list), `crates/deep-canvas-effects/src/check.rs` (`position@1` takes only `space: world`, `normal@1` takes `object`, `world` or `view`), `crates/deep-canvas/src/steps.rs` (the step names), `crates/deep-gpu-layer/src/columns.rs` (how a compute operator's `attribute` input is written today) and `crates/deep-canvas-scene3d/src/builders.rs` (which kinds are builders), and the helpers of `tests/acceptance/487`, `526/gpu`, `526-redraft-b`, `528/bounds`, `435/import`, `125/probe-redraft-b`, `419` and `1988`, which this suite imports from or copies.

## Criteria, tests and twins

| Criterion | ID | Tests | Planted twins |
| --- | --- | --- | --- |
| AC4 a glb's `_lid` and `_wave` probed, read on every vertex, a missing name refused | `#286.55598682` | `ac4-attributes.test.ts`: `AC4 #286.55598682 a skinned glb carrying _lid (f32) and _wave (vec3) lists both with their types in probe.mesh.attributes, a bind-space operator reading them moves each of its 49 vertices by that vertex's own values in the pre-skin read-back, and one reading _blink, which the mesh lacks, is refused at check naming patch_mesh and _blink`; `AC4 #286.55598682 the planted import drops_app_attributes, which drops application-specific attributes, fails the probe listing and the per-vertex read, naming _lid and _wave` | `drops_app_attributes` |
| AC7 bind space on a builder item with no skin and no targets | `#286.302a4703` | `ac7-unskinned.test.ts`: `AC7 #286.302a4703 on a turned and moved ball@1, an operator shearing each vertex by its stored normal under vertex_space: bind, read from bind_normal, draws the final target byte for byte as the same shear under vertex_space: object, read from normal@1 in object space`; `AC7 #286.302a4703 a bone input under vertex_space: bind is refused at check on the ball@1, naming the input lid_bone, while the same operator on a skinned glb item draws` | none |

`twins.json` lists the twin. It runs inside AC4's second test as `deep-gpu run --planted drops_app_attributes`, an import that drops a glb's application-specific vertex attributes, and must fail that test's own checks, naming `_lid` and `_wave`. AC7 names no twin.

## The fixture

`patch.ts` builds the glb in code with `tests/acceptance/1988/glb.ts`'s writer: a 7 × 7 grid of 49 vertices, 0.2 m square in the xy plane facing +z, 72 triangles, `POSITION`, `NORMAL`, `JOINTS_0` and `WEIGHTS_0` skinning every vertex wholly to one joint, `root`, at the origin with an identity inverse bind matrix, and two application-specific attributes: `_lid`, a SCALAR float accessor (f32) holding (v mod 11) / 10, and `_wave`, a VEC3 float accessor (vec3) holding (cos 0.7v, sin 0.7v, ((v mod 5) − 2) / 2) for vertex v, so no two vertices carry the same pair. It was checked while writing with the pinned Khronos glTF Validator 2.0.0-dev.3.10 (the release `tests/acceptance/125/probe-redraft-b` loads): no errors, warnings or infos, only the seven `BUFFER_VIEW_TARGET_MISSING` hints every glb from that writer carries.

## How each test reads its criterion

- AC4, first test: one `deep-gpu run` of three calls. A `probe` of the glb must list exactly `{mesh: 0, name: "_lid", type: "f32"}` and `{mesh: 0, name: "_wave", type: "vec3"}` in `probe.mesh.attributes`, in any order and nothing else. A `view3d` of the glb as item `patch_mesh`, in its bind pose (no placement), whose material's operator runs with `vertex_space: bind` and `offset_max` 0.05 m, reads `_lid` as an f32 input and `_wave` as a vec3 input and writes `vertex_offset` = (0, 0.02 × `_lid`, 0) + 0.01 × `_wave`, at most 0.0373 m. Its `preskin: ["patch_mesh"]` read-back at frame 0 must hold the patch's one primitive with all 49 vertices, each at its bind position plus its own offset within 1e-5 m: at the bind pose the palette is identity and the item stands at the origin, so the posed vertex is the moved bind vertex. A second `view3d` with the same operator reading `_blink` in place of `_lid` must be refused at check, its reply carrying a `code` and naming `patch_mesh` and `_blink`.
- AC4, second test: the same calls under `--planted drops_app_attributes`; the probe and read checks above must fail, and their failures must name `_lid` and `_wave`.
- AC7, first test: one `deep-gpu run` of two `view3d` calls drawing a `ball@1` (radius 0.12 m, 64 segments) at (0.03, 0.02, 0) turned (20°, 35°, 0°), lit by a sun under a sky, with one frame's `final` target at 320 × 240. The two documents are identical but for the operator: under `vertex_space: object` it reads `normal@1 {space: object}`, under `vertex_space: bind` an input `{from: {bind: normal}, type: vec3}`; both write `vertex_offset` = (0, 0.04 × n.x, 0) in the ball's own space and the same `base_color`. With no skin and no targets, bind space is object space and the steps run as object runs them, so the two decoded final targets must match byte for byte; the failure counts the pixels that differ and names the first. The ball is turned and moved so a bind normal read in world space would differ.
- AC7, second test: one `deep-gpu run` of two `view3d` calls over documents that hold both the glb as `skinned_patch` and the ball. The operator runs with `vertex_space: bind` and has one input, `lid_bone: {from: {bone: {of: "skinned_patch#root", what: "rest_relative"}}, type: "mat4x4"}`, and writes `vertex_offset` = the matrix times (0.01, 0, 0, 0). On `skinned_patch` it must draw; on the ball it must be refused at check, its reply carrying a `code` and naming `lid_bone`. The bone it names exists in both documents, so the refusal comes from the ball having no skin and no targets.

## How to run

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/286/inputs --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
```

Each file builds `deep-gpu` through `scripts/lease` into `CARGO_TARGET_DIR` (or `target/`) and draws on the machine's Metal device, so `lane.json` runs the suite alone with both files slow. Off macOS each test reads INCONCLUSIVE, never PASS.

## Surfaces invented here

The issue, the design and the brief name the surfaces; this suite picks these where they leave them open.

- An operator's inputs are referred to by their names in its steps, as a texture input is in `tests/acceptance/487`; an `attribute` input on a mesh asset reads one value per vertex in the vertex steps, `f32` as a scalar and `vec3` as a vector.
- `probe.mesh.attributes` lists only application-specific attributes, so `POSITION`, `NORMAL`, `JOINTS_0` and `WEIGHTS_0` have no rows; the rows are compared as a set.
- `frames[0].preskin["patch_mesh"]` holds one entry for the patch's one primitive, its `positions` in the order of the primitive's `POSITION` accessor, as `tests/acceptance/526/gpu` reads them; a `view3d` with `capture: []` still reports frame 0 with its read-back.
- "Refused at check" is the `view3d` reply's `code`, and "naming" means the reply's JSON carries the name: the item ID `patch_mesh` and `_blink` for a missing attribute, the input's name `lid_bone` for a bone input.
- The planted program's name, `drops_app_attributes`.
- `normal@1 {space: object}` in an object-space operator's vertex steps reads the vertex's stored normal, the same value `{from: {bind: normal}}` reads on a builder item, so the two operators compute the same offset.
- A `const@1` of type `vec4`, and `mul@1` of a `mat4x4` input by a `vec4`, which the brief names.
- The tolerances: 1e-5 m on a read-back position; zero on the final target's bytes.
- The stage: a perspective camera at (0, 0, 0.8) looking at the origin, a sky, a sun, a plain material, and the look of `tests/acceptance/419/helpers.ts` (`plainLook` as `526-redraft-b` exports it).
