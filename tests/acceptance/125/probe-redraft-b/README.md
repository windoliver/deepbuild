# Blind acceptance tests for #125, part V, AC5 redraft b

Written blind by a job that saw only issue #125 (its body as it reads after the owner's Dec 10 edit, and its one
comment), the design and the base commit `1c55869618`, with the owner's surface brief. No implementation of #125 was
read, and no other draft of this part. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute
goes to a blind redraft (design: Dogfooding). This folder covers AC5 only; AC18 and the other criteria are other parts'.

## What was read

- Issue #125: scope, fields, the 18 criteria, Proof, and the owner's comment moving the old AC9 and half of AC8 to #530.
- `node scripts/design-section.mjs --issue 125`: Blocks for extensions that do real work, Generation job, Device gate,
  Asset: licences through jobs, Check input: loop kinds, Asset: meshes (its probe fields and "As built (#435)"),
  Check input: asset kinds: painted light.
- `AGENTS.md`, its Proof section above all.
- For surfaces only: `tests/acceptance/435/import/` (`deep-gpu run`'s `probe` call, its helpers), `tests/acceptance/423/`
  and `tests/acceptance/428/` (the build, the Khronos fetch by hash into `~/.cache/deepbuild-acceptance/khronos`),
  `tests/acceptance/1984/helpers.ts` (the Khronos glTF Validator 2.0.0-dev.3.10 fetched by integrity from npm);
  `crates/deep-gpu-layer/src/mesh_probe.rs` and `crates/deep-canvas-scene3d/src/gltf/probe.rs` for the probe entry's
  shape at the base.

Helpers come read only from `../../423/helpers.ts` (build, temp folders, `none`, `failsNaming`, `readGltf`),
`../../428/helpers.ts` (the cache folder) and `../../435/import/helpers.ts` (`runGpu`, `probeCall`, `probedOf`). The
validator's loader is copied from `../../1984/helpers.ts`, which doesn't export it.

## Criteria and tests

The ID is the first 8 hex characters of the SHA-256 of the checkbox's text (trimmed, whitespace collapsed, `- [ ] `
dropped); it matches the brief's. AC5 is the fifth of the issue's 18 checkboxes.

| AC | ID | File | Tests (twin marked) |
|---|---|---|---|
| AC5 | `#125.71e60e06` | `probe-counts.test.ts` | `deep-gpu run`'s `probe` of each of the 141 models in `samples.json`: `probe.mesh.triangles`, `vertices`, `uv_sets`, `materials` and the length of `animations` each equal the Khronos glTF Validator's `totalTriangleCount`, `totalVertexCount`, `maxUVs`, `materialCount` and `animationCount` for the same bytes; a refused sample fails, naming the refusal. Twin `probe-counts-instances` (`deep-gpu run --planted probe-counts-instances`): on each of the 13 samples whose own JSON places one mesh by more than one node (SimpleMeshes among them), the same comparison fails naming `probe.mesh.triangles` |

`twins.json` lists the planted switch.

## The sample set

`samples.json` pins the set at KhronosGroup/glTF-Sample-Assets `edc7c9e67c639d230715049ee31f9a96a6babbbe` (the commit
#423's and #428's suites pin): for each model, its licenses, its variant, and each file's path, SHA-256 and size. It was
made once from that commit's `Models/model-index.json`, each model's `metadata.json` and the commit's git tree; each
file's SHA-256 is of bytes whose git blob ID equals the tree's. The files are fetched by hash on first use into
`~/.cache/deepbuild-acceptance/khronos`, outside the checkout, and this folder commits none of them. (Two of them,
Box.glb and BoxTextured.glb, are already in the tree as `tests/acceptance/1729/fixtures/`, so the suite doesn't check
HEAD for the samples' bytes as #423's does.)

- **Which models.** A model is in the set when every `legal` entry of its `metadata.json` is `CC0-1.0` or `CC-BY-4.0`,
  or is a `LicenseRef-LegalMark-*` entry, which marks a logo as a trademark rather than licensing the model: 141 of the
  150. Left out, each for an entry under another license: BrainStem, DamagedHelmet (an earlier version under
  CC-BY-NC-4.0), DragonAttenuation, DragonDispersion, Duck, EnvironmentTest, PlaysetLightTest (CC-BY-NC-SA-4.0), Sponza
  and VirtualCity.
- **Which variant.** The model index's `glTF-Binary` where it lists one (113 models), else its `glTF` with every file of
  that folder (28 models).
- **What the counts are held to.** The validator's `info` on the same bytes, computed in the run, not pinned. At the
  pinned commit it reports no errors on any of the 141. It counts each mesh once however many nodes place it
  (SimpleMeshes: one one-triangle mesh placed by two nodes, `totalTriangleCount` 1), which is the criterion's "summed
  over meshes".

## At the base

`BASE-FAILURE.txt` holds the run: both tests fail. The base probe has no `uv_sets`; on the 134 samples it admits, its
other four counts already equal the validator's. It refuses seven, and the criterion fails those too, since a refusal
gives no counts: Box With Spaces (its image URIs aren't percent-decoded), CubeVisibility and LightVisibility
(`KHR_node_visibility` required), SheenWoodLeatherSofa (`EXT_texture_webp` required), SpecGlossVsMetalRough
(`KHR_materials_pbrSpecularGlossiness` required), and MeshPrimitiveModes and PrimitiveModeNormalsTest (`mode_unread` on a
points-only mesh, though each file also holds triangle meshes). Passing needs the probe to read those three extensions
and to refuse `mode_unread` only for a file with no triangles at all, which is one reading of the design's "a mesh with
nothing but those"; if the owner reads it the other way, those two samples are a dispute for a redraft.

## Run them

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 scripts/lease cargo build --locked --bin deep-gpu
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/125/probe-redraft-b --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/125/probe-redraft-b/tsconfig.json
```

The file builds `deep-gpu` (`cargo build --locked --bin deep-gpu`, through `../../423/helpers.ts`) into the checkout's
own target folder, or `$CARGO_TARGET_DIR`. The first run fetches about 530 MB of samples and the validator's tarball;
without the network and without the cache, a test reads BLOCKED, naming the file. The probe draws nothing.

## Surfaces invented beyond the brief (mine)

- The license rule above: `LicenseRef-LegalMark-*` entries don't take a model out of the set; any other license does.
- A `.gltf` sample's other files sit beside it at their paths in the sample's folder, by their file names (for example
  `Box With Spaces.bin`, `Normal Map.png`), and the `probe` call names only the `.gltf`, by its SHA-256. A `.glb` is
  named at its cache path, which is its SHA-256.
- Each test makes one `deep-gpu run` with one `probe` call per model, as `../../435/import/helpers.ts` drives it.
- `probe.mesh.materials` is held to `materialCount`, and `probe.mesh.animations` (a list) by its length to
  `animationCount`; the entry's top-level counts aren't read.
- A sample the probe refuses, with any `code`, fails the criterion, naming the code, the pointer and `what`.
- The twin runs on the samples whose JSON names one mesh from more than one node, not on all 141, and must name
  `probe.mesh.triangles` on each.
