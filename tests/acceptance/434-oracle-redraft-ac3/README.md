# Acceptance tests for #434, Oracle lane, criterion 3: blind redraft

A blind redraft of `../434-oracle/ac3-meshopt.test.ts`, written by a job that saw only issue #434, the design
(`node scripts/design-section.mjs --issue 434`), the base commit `f39ffa4a52` (`1c55869618` plus the issue's three blind
suites and the Oracle lane's first draft), the Oracle page and its cases, and the owner's surface brief. No
implementation of #434 existed or was read, and no other worktree, branch, stash or PR was looked at. #136's rule
applies: a linked test counts only when run against our output, so both tests export through `deep-show run` and judge
what it answers and writes. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to
another blind redraft (design: Dogfooding).

Criterion AC3 `#434.140453bf`: "A planted meshopt-compressed twin whose decoded positions move one quantization step
past the uncompressed file's fails the round trip, naming the mesh, whatever the validator reports; the validator also
runs on each file before compression".

## The dispute

The first draft placed MeshoptCubeTest's `glTF-Meshopt` files as a `mesh.asset@1` item as delivered. That file's
`extensionsRequired` names KHR_meshopt_compression, and the base's glTF import refuses, by design, any file requiring an
extension it doesn't read (`extension_required`, "convert it in with the convert job"), so both first-draft tests stopped
at the input and no program could pass them. This redraft decodes the sample's compressed buffer views with the pinned
meshoptimizer 1.3.0 decoder, filters applied, into one plain .glb whose `extensionsRequired` is only
KHR_mesh_quantization (which the import reads), checks that file passes the pinned Khronos glTF Validator with no
errors, places it as the item `cube`, exports it with a `meshopt` output, and judges the uncompressed file and the
meshopt output by upstream's exponent filter rule and the criterion's quantization step.

## What was read

- `gh issue view 434 --repo windoliver/deepbuild`; the design sections it links; `AGENTS.md`.
- The Oracle page and cases (`doneright/oracles/issues/434.md`, `doneright/oracles/cases/434.json`, branch `doneright`
  of `DeepBuildAI/deepbuild`). Nothing is read from the private repo at run time.
- The first draft `../434-oracle/` (README, `helpers.ts`, `ac3-meshopt.test.ts`, `BASE-FAILURE.txt`); the blind suites'
  `../434/geometry/` (README, `helpers.ts`, `ac3-meshopt.test.ts`) and `../434/export/helpers.ts`; `../1938/helpers.ts`;
  `../423/helpers.ts`; `../1984-redraft-a/gltf.ts`; at the base, `crates/deep-canvas-scene3d/src/gltf.rs` (which
  extensions the import reads, and its `extension_required` refusal).
- Upstream, once, from the public repositories at the pinned commits: meshoptimizer's `demo/tests.cpp` (lines 849-876,
  978-1036, 1206-1235), `src/vertexfilter.cpp` (`meshopt_encodeFilterExp`'s rounding), `src/indexcodec.cpp` (the index
  encoder rotates a triangle's corners) and `src/meshoptimizer.h`; MeshoptCubeTest's `.gltf` and `LICENSE.md`.

## Sources

Upstream data is fetched at run time from the public upstream at its pinned commit, checked against the SHA-256 and
size written in `helpers.ts`, and cached at `~/.cache/deepbuild-acceptance/upstream/<sha256>` (the first draft's
`upstreamFile`, imported read-only). meshoptimizer 1.3.0 comes from npm, checked against its sha512, into
`~/.cache/deepbuild-acceptance/meshoptimizer-1.3.0/` (the blind suites' pin); the Khronos glTF Validator
2.0.0-dev.3.10 likewise, through `../434/export/helpers.ts`. No upstream code is copied; each rule is re-expressed.

| Upstream | Pinned commit | File, and what was ported | Planted program it rejects | License |
|---|---|---|---|---|
| zeux/meshoptimizer | `9e1f07b159d3cb777f1c67ed31fc11fd117986f4` | `demo/tests.cpp:849-876` (`decodeFilterExp`): the exponent rule (a word is a 24-bit signed mantissa m and an 8-bit signed exponent e, decoding to m × 2^e in f32) and its four words and expected bit patterns; `:978-1036` (`encodeFilterExp`) and `:1206-1235` (`encodeFilterExpClamp`): their four inputs and four encoded word sets, each word decoding within upstream's 1e-3 of its input and within its own step 2^e. The rule decodes our meshopt output's POSITION words; 2^e is each word's quantization step | `meshopt_one_step_off` | MIT |
| KhronosGroup/glTF-Sample-Assets | `edc7c9e67c639d230715049ee31f9a96a6babbbe` | `Models/MeshoptCubeTest/glTF-Meshopt/` (the .gltf, .bin and ten PNGs): 35 meshes, 320 triangles in three vertex layouts, decoded by the pinned decoder into the item `cube`; its triangles must reach the uncompressed export | `meshopt_one_step_off` | CC0-1.0 for the model files, CC-BY-4.0 for its metadata (its `LICENSE.md`) |

Not ported: meshoptimizer's index and vertex codec tests (`tests.cpp:151-400`, `:501-760`), its octahedral, quaternion
and color filter tests and `quantizeFloat`/`quantizeHalf` (`:2819-2860`). They exercise the library alone on their own
buffers; the pinned decoder is that library, and our output is held by the exponent rule and the step.

## Criterion to tests

| ID | File (tests) | Upstream assertion, on our export | Rejects |
|---|---|---|---|
| AC3 #434.140453bf | `ac3-meshopt.test.ts` (2) | (1) the ported rule reproduces upstream's numbers; the decoded sample requires only KHR_mesh_quantization and passes the pinned validator; placed as `cube` and exported with `outputs.packed` meshopt: `receipt.validator` is the pinned tool with 0 errors on the uncompressed file's SHA-256, and the pinned validator finds no error there itself; every one of the sample's 35 primitives is in the uncompressed file, its triangles within f32 rounding; `outputs.packed` names the written file's SHA-256 and `meshopt`; the output requires EXT_meshopt_compression and keeps the uncompressed file's meshes and primitives; each primitive's POSITION is EXT_meshopt_compression with the EXPONENTIAL filter, and its triangles, decoded by the pinned decoder and the ported rule, each match one of the uncompressed file's under a rotation of corners, every component strictly within its word's step 2^e and the receipt's `steps[<mesh>]`. (2) under `meshopt_one_step_off`: `failed` with code `asset.roundtrip`, no file at `out` or `packed`, and a `roundtrip.quantization` issue whose `ids` hold `cube` and that names a mesh | `meshopt_one_step_off` |

`twins.json` maps the criterion to its planted name.

## Readings

- "Within its quantization step": strictly less than one step, so a decoded position one step from the uncompressed
  file's fails. meshoptimizer's encoder rounds its mantissa to nearest (`vertexfilter.cpp`), so a faithful output is
  within half a step; upstream's own encoded words pass this rule (the port check), and one mantissa step added to the
  same encoding of the cube fails it at every triangle.
- "Whatever the validator reports": the twin's export fails `asset.roundtrip`, not `asset.validate`, on a file the
  validator passes.
- "The validator also runs on each file before compression": `receipt.validator.file` is the SHA-256 of the
  uncompressed file at `out`, with 0 errors, and the pinned validator agrees on that file.
- Triangles, not vertices, are compared: meshoptimizer's index encoder may rotate a triangle's corners and an exporter
  may reorder vertices or triangles, so each triangle is matched once, under one of its three rotations.

## Run

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 CARGO_TARGET_DIR=$PWD/target node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/434-oracle-redraft-ac3 --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/434-oracle-redraft-ac3/tsconfig.json
```

The file builds `deep-show` through `../1938/helpers.ts` (`cargo build --locked --bin deep-show --no-default-features
--features full`). The first run needs the network for the sample and the two pinned tools; a fetch that fails or
doesn't hash to its pin is `BLOCKED`, never a pass. The suite strips `GIT_*` from its environment. `lane.json` runs it
alone.

## Surfaces this job invented beyond the brief (mine)

1. **The decoded sample as the asset**: every KHR_meshopt_compression buffer view decoded with its filter by the pinned
   decoder into one buffer, the fallback buffer dropped, KHR_meshopt_compression removed from `extensionsUsed` and
   `extensionsRequired`, images packed as buffer views (the first draft's `packGltf`). The item is `cube`, licensed as
   the first draft's `assetsDoc` writes it.
2. **The sample reaches the uncompressed file in its own mesh space**: each sample primitive's triangles appear in some
   exported primitive, untransformed, within f32 rounding (2.4e-7 of the larger of 1 and the value); meshes may be
   shared.
3. **The meshopt output keeps the uncompressed file's mesh and primitive indices**, and `outputs.packed.steps` is keyed
   by that mesh index (as the first draft and part B read it); compressed data sits in the .glb's binary chunk
   (`EXT_meshopt_compression.buffer` 0).
4. **Naming the mesh**: the `roundtrip.quantization` issue holds the item `cube` in `ids` and names a mesh by a `mesh`
   field (an index or a name) or a `path` holding `/meshes/<n>`.
5. **The output file names**: `out` is `<evidence>/oracle.glb` (the first draft's `exportOnce`) and the output is
   `outputs.packed` at `<evidence>/packed.glb`.
