# Acceptance tests for #434, Oracle lane: upstream glTF tests, pinned by commit, run against our export

Written blind by a job that saw only issue #434, the design (`node scripts/design-section.mjs --issue 434`), the base
commit `f5e367b6ea` (`1c55869618` plus the issue's three blind suites) and the owner's surface brief. No implementation
of #434 existed or was read, and no other worktree, branch, stash or PR was looked at. #136's rule applies: a linked
test counts only when run against our output, so every test here builds a document, exports it through `deep-show
run`, re-imports the file through `deep-gpu run`'s `probe` where the upstream test re-imports, and asserts upstream's
own expectation, with upstream's numbers and codes, on what we answer. Each test that a #434 planted program bears on
also runs it and requires the same upstream assertion to reject what it delivers. The implementing agent doesn't edit
these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

Scope: criteria 1, 3, 4, 5, 7, 10 and 12, the seven the Oracle page links upstream tests to. Criteria 2, 6, 8, 9 and 11
have none (the page's "No upstream test" table) and stay with `../434/`.

## What was read

- `gh issue view 434 --repo windoliver/deepbuild`; the design sections it links; `AGENTS.md`.
- The Oracle page and cases (`doneright/oracles/issues/434.md`, `doneright/oracles/cases/434.json`, branch `doneright`
  of `DeepBuildAI/deepbuild`), and once, to port setups, numbers and codes, the linked files under
  `doneright/oracles/vendor/` on that branch: the files the Sources table names. Nothing is read from the private repo
  at run time.
- The surfaces: `../434/{export,geometry,motion}/README.md` and their `helpers.ts`; `../1938/helpers.ts` (deep-show's
  build and `run`), `../423/helpers.ts` (deep-gpu's build, `blocked`), `../435/import/` (`probe`, the .glb writer),
  `../1984/helpers.ts` (the fetch-by-hash pattern), `../191-oracle/README.md` (the shape of an Oracle suite).

## Sources

Every upstream data file is fetched at run time from the public upstream at its pinned commit
(`https://raw.githubusercontent.com/<repo>/<commit>/<path>`), checked against the SHA-256 and size written in the test,
and cached at `~/.cache/deepbuild-acceptance/upstream/<sha256>`; nothing upstream is committed and no upstream code is
copied. Each setup and assertion is re-expressed in the receiving file. The Khronos glTF Validator 2.0.0-dev.3.10 and
meshoptimizer 1.3.0 are the blind suites' pinned tools, fetched from npm by their sha512 through their helpers.

| Criteria | Upstream, pinned commit | File, and what was ported from it | Use | Planted program it rejects | License |
|---|---|---|---|---|---|
| 1 | the upstream 3D suite at `0a185570987c77ae54d4f77fa7888f08609e2b96` | `tests/python/io_gltf_roundtrip_test.py`: its method only (import, export again, compare a dump rounded to 3 decimals with a stored reference); `tests/files/io_tests/gltf/roundtrip/test_roundtrip.gltf`, `.bin` and `texture/Albedo.png` as the case; `reference/test_roundtrip.txt`: the numbers (POSITION and target bounds, target names, 36 and 2904 indices, base color [0.1, 0.2, 0.3, 1], 2 joints, `extras_float` 1, Suzanne at (−4, 0, 0)) | run on our code | none bears: no planted program changes this case's geometry, targets, skin or extras | the script is GPL-2.0-or-later, so none of it is ported, only the case's values; the case files are read at run time |
| 1 | KhronosGroup/glTF-Validator at `602c54043ba66856b2e68c40fdf2bced975cdb8a` | `test/base/base_test.dart` and `test/utils.dart` (each case's report against its stored `.report.json`); `test/base/data/mesh/valid.gltf` and its report (`numErrors` 0) | run on our code | none bears | Apache-2.0 |
| 4 | the same commit | `test/base/data/mesh/valid.gltf.report.json`'s `info`: `totalTriangleCount` 2, `totalVertexCount` 4, `maxUVs` 0, `materialCount` 1, `animationCount` 0 | run on our code | none bears: no planted program changes a count | Apache-2.0 |
| 3 | zeux/meshoptimizer at `9e1f07b159d3cb777f1c67ed31fc11fd117986f4` | `demo/tests.cpp:849-876` (`decodeFilterExp`): the exponent rule and its four input words and expected bit patterns | port | `meshopt_one_step_off` | MIT |
| 3 | KhronosGroup/glTF-Sample-Assets at `edc7c9e67c639d230715049ee31f9a96a6babbbe` | `Models/MeshoptCubeTest/glTF-Meshopt/` (the .gltf, .bin and ten PNGs), the decoder case the round trip must read | run on our code | `meshopt_one_step_off` | CC0-1.0 and CC-BY-4.0 (its LICENSE.md) |
| 5 | an upstream engine at `ed1daf0bf001b61586d9930840f2f1394092c079` | `modules/gltf/tests/test_gltf_extras.h`, both cases: node `node3d`, child `mesh_instance_3d`, mesh `planemesh`, material `material` (base color red) and bones `parent` and `child`, each with its `extras` value, checked after export and import | port | none bears: no planted program touches extras | MIT |
| 5 | a second upstream engine at `396c9f059903aed5fec78ecd3d437a40c6415368` | its static mesh import test functions: UV channel count and vertex colors as import-check expect keys (`uv_sets`, `vertex_colors`) on our exported file | port | none bears | its source license; only the check's keys are ported |
| 5 | the upstream 3D suite at `0a185570987c77ae54d4f77fa7888f08609e2b96` | `tests/files/io_tests/gltf/export/00_extras_scene.blend`, `id_props_export.blend` and their reference dumps | needs the suite: `BLOCKED` | — | — |
| 7 | KhronosGroup/glTF-Validator at `602c54043ba66856b2e68c40fdf2bced975cdb8a` | `test/base/data/mesh/morph_unequal_targets_count.gltf`: its mesh 1 (a primitive with no targets first, two with 2), and its `.report.json`: `MESH_PRIMITIVES_UNEQUAL_TARGETS_COUNT`, severity 0, at `/meshes/1/primitives/1/targets` and `/meshes/1/primitives/2/targets` | run on our code | `teeth_without_targets` | Apache-2.0 |
| 10 | KhronosGroup/glTF-Asset-Generator at `3d99767e9a67fbfe109f0d298c1e8d909bcac9db` | `Output/Positive/Node_Attribute/Node_Attribute_05`, `_07` and `_08` (.gltf, .bin): Node1 under Node0 with the xyzw quaternion [0, 1, 0, 0], with T(−2, 2, −2)·R·S(1.2), and as the column-major matrix that draws alike | run on our code | `quaternion_wxyz` | the generator repository's |
| 12 | KhronosGroup/glTF-Sample-Assets at `edc7c9e67c639d230715049ee31f9a96a6babbbe` | `Models/SimpleInstancing/glTF-Binary/SimpleInstancing.glb`: its EXT_mesh_gpu_instancing layout (TRANSLATION VEC3, ROTATION VEC4, SCALE VEC3, 125 rows) and its rows | run on our code | `instances_as_meshes` | CC0-1.0 and CC-BY-4.0 (its LICENSE.md) |

**Not ported**, each with why:

- meshoptimizer's index and vertex codec tests, its reject tests, `encodeFilterExp`, `quantizeFloat` and `quantizeHalf`:
  they exercise the library alone on their own buffers; our output is held by `decodeFilterExp`'s rule and the decoded
  values within the receipt's step.
- The validator's other `mesh` and `mesh_data` cases: each is invalid by design (its report holds errors), and
  `uv.gltf`'s report holds 7 errors, so none is a file our export could be asked to keep; `morph_unequal_targets_count`'s
  mesh 0 mixes 2 and 1 targets, which #435's import refuses by the validator's own code, so only its mesh 1 is used.
- The second engine's animation curve checks (key times, values, arrive and leave tangents): the brief's export writes
  a mesh asset's clips only when a clip names them; part A's `ac5-fixture.test.ts` holds `curve_tangents` on the probe.
- `test_gltf_extras.h`'s metadata outside extras: glTF has nowhere to carry it, so a file can't show it dropped.
- The round-trip test's other files, and the page's 1, 4 `test/base/data/mesh_data` folder: no criterion here reads
  their values.

## Criteria to tests

Each test's name starts with its criterion's ID (`#434.<8 hex>`, as `../434/`'s tables).

| ID | File (tests) | Upstream assertion, on our export | Rejects |
|---|---|---|---|
| AC1 #434.f8285f6a | `ac1-roundtrip.test.ts` (2) | (1) the round-trip case placed as `roundtrip` exports with no pinned-validator errors; read from the file, each mesh (found by its reference index count) has the reference's POSITION and target bounds rounded to 3 decimals, target names, base color, skin of 2 joints and `extras_float` 1, Suzanne's node at (−4, 0, 0); the probe draws 980 triangles. (2) valid.gltf placed as `valid` exports with the errors its stored report gives (0), in the pinned validator's run and `receipt.validator`, and its one round-trip row's hash is a geometry hash of the source primitive and of the exported one | — |
| AC3 #434.140453bf | `ac3-meshopt.test.ts` (2) | the ported rule reproduces upstream's four bit patterns; MeshoptCubeTest placed as `cube`, exported with `outputs.packed` meshopt: `receipt.validator` is the pinned tool with 0 errors on the uncompressed file; `outputs.packed.file` is the output's SHA-256; every primitive's POSITION view is EXT_meshopt_compression with the EXPONENTIAL filter, its raw words decode by upstream's rule to the pinned decoder's bits, and its triangle corners sit within `steps[<mesh>]` of the uncompressed file's | `meshopt_one_step_off`: failed `asset.roundtrip` with an issue carrying `mesh`, or its output failing the same assertion |
| AC4 #434.e9cb8223 | `ac4-counts.test.ts` (1) | valid.gltf exported: the receipt's `triangles[0]`, `vertices`, `uv_sets`, `materials` and number of `clips`, the stored report's and the pinned validator's `info` on our file each equal upstream's stored counts | — |
| AC5 #434.cfc1af65 | `ac5-extras.test.ts` (2) | (1) the extras scene placed as `scene`: after export, `node3d`, `mesh_instance_3d`, `planemesh`, `material` and the skin's joints `parent` and `child` carry upstream's extras values, the probe admits the file and `importHolds` passes `uv_sets: 2, vertex_colors: 1`. (2) `BLOCKED`: the 3D suite's export cases need that suite | — |
| AC7 #434.25910af4 | `ac7-targets.test.ts` (1) | upstream's mesh 1 placed as `unequal`: exported, the pinned validator reports no `MESH_PRIMITIVES_UNEQUAL_TARGETS_COUNT` and every primitive carries 2 targets | `teeth_without_targets`: failed `asset.validate` whose `MESH_PRIMITIVES_UNEQUAL_TARGETS_COUNT` issues point, within the mesh, exactly where upstream's report does (`/primitives/1/targets`, `/primitives/2/targets`), or its file raising that code |
| AC10 #434.81f19798 | `ac10-node-attribute.test.ts` (1) | models 05, 07 and 08 placed as `n05`, `n07`, `n08`: re-imported, each Node1's world is Node0 × Node1 from upstream's file within 1e-6, and 07's equals 08's | `quaternion_wxyz`: failed `asset.roundtrip` naming `Node1`, or its file failing the same check |
| AC12 #434.f8e0a0c7 | `ac12-instancing.test.ts` (1) | an `instance@1` `cubes` of the sample's 125 rows (prototype `unit`, a 1 m box): one node with EXT_mesh_gpu_instancing on a mesh, its attributes the sample's names and types with 125 rows each; the probe lists one instanced node of 125 rows, each row's world the sample's T·R·S within 1e-5 | `instances_as_meshes`: failed `asset.roundtrip` naming 125 meshes, or its file failing the same check |

Test count: 10. `twins.json` maps each criterion ID to the planted names its tests run.

## Run

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 CARGO_TARGET_DIR=$PWD/target node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/434-oracle --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/434-oracle/tsconfig.json
```

Each file builds `deep-show` through `../1938/helpers.ts` (`cargo build --locked --bin deep-show --no-default-features
--features full`); `ac1`, `ac5`, `ac10` and `ac12` also build `deep-gpu` through `../423/helpers.ts`. The first run
needs the network for the upstream files and the two pinned tools; a fetch that fails or doesn't hash to its pin is
`BLOCKED`, never a pass. The round-trip case of `ac1`'s first test sits in its upstream's large-file store, which the
public mirror answers with pointer files and whose own host refuses automated fetches: that test is `BLOCKED` until the
three files are placed at `~/.cache/deepbuild-acceptance/upstream/<sha256>` (the SHA-256s are the pointers' own oids,
written in the test). The suite strips `GIT_*` from its environment. `lane.json` runs it alone.

`BASE-FAILURE.txt` records the base attempt: no test grant came within its 60-minute wait, so it is `INCONCLUSIVE`, not
run; it lists each test's expected base reason, read from the tests and not observed.

## Surfaces this job invented beyond the brief (mine)

1. **A .gltf case as a mesh asset**: packed into a .glb with its buffer as the binary chunk and its images as buffer
   views, kept in the evidence store; the validator's cases, which have no nodes, get one node named by the item and a
   scene. Node_Attribute's three 3–4 MB textures are left out: they bear on no transform.
2. **A mesh asset's names and extras pass through**: its node, mesh and material names reach the file, a node as
   `<item>#<name>` (or ending `/<name>`), the material by its own name; its mesh's `extras.targetNames`, its nodes' and
   materials' extras, its skin's joint order and its primitives' order stay as delivered.
3. **The probe's `ids` rows** name an asset's node by a text holding both the item ID and the asset node's name (in
   `id` or `name`); `world` is that node's world.
4. **A rejected planted run**: `failed` with the named check's code, no file left at `out` or an output, and an issue
   whose JSON holds the subject (`"mesh":`, `Node1`, the 125 meshes, the validator's code with its pointer in `path`
   and `severity: "error"`); or `exported` with a file the same upstream assertion fails.
5. **`instance@1`'s columns**: `rot` holds glTF's (x, y, z, w) quaternions and `scale` a vec3 per row; rows keep their
   order through the export and re-import; an instancer at the origin puts row k's world at its T·R·S.
6. **The meshopt output keeps the uncompressed file's mesh and primitive order**, so primitives compare by index, in
   the accessor's own units at triangle corners; `outputs.packed.steps` is keyed by mesh index, as part B reads it.
7. **The upstream-file cache** `~/.cache/deepbuild-acceptance/upstream/<sha256>`, and each case's license entry
   (CC-BY-4.0, crediting the upstream cases) in the document's `assets`.
