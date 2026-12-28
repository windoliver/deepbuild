# Blind acceptance tests for #125, part V, AC5 redraft a: the mesh probe's counts

Written blind by a job that saw only issue #125 (its body and its one comment), the design and the base commit
`1c55869618`, with the owner's surface brief. No implementation of #125 was read. The implementing agent doesn't edit
these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding). This folder is a
redraft of part V for AC5 alone; AC18 (Shown to you) is not covered here.

## What was read

- Issue #125: scope, fields, the 18 criteria, Proof, and the owner's comment of Dec 10 (old AC9 and part of AC8 moved
  to #530).
- `node scripts/design-section.mjs --issue 125`: Blocks for extensions that do real work, Generation job, Device gate,
  Asset: licences through jobs, Check input: loop kinds, Asset: meshes (with its As built (#435) notes on the probe),
  Check input: asset kinds: painted light.
- `AGENTS.md`, its Proof section above all.
- For surfaces only: `tests/acceptance/423/helpers.ts` (the build, the temp folders, `none`, `failsNaming`, `blocked`),
  `tests/acceptance/428/helpers.ts` and `tests/acceptance/435/import/` (the Khronos fetch by hash into
  `~/.cache/deepbuild-acceptance/khronos`, never committed; `deep-gpu run`'s `probe` call), `tests/acceptance/1984/helpers.ts`
  (the Khronos glTF Validator 2.0.0-dev.3.10 fetched by hash from npm, `validateBytes`, `deep-gpu run --backend noop`);
  at the base, `crates/deep-gpu-layer/src/mesh_probe.rs` and `crates/deep-canvas-scene3d/src/gltf/probe.rs` (the probe's
  entry today, and that it reads a `.gltf` file's buffers and images beside it by URI).
- KhronosGroup/glTF-Sample-Assets at `edc7c9e67c` (the commit 423 and 428 pin): `Models/model-index.json` and each
  model's `metadata.json`.

Helpers come read only from `../../423/helpers.ts`. The fetch by hash and the validator's fetch follow 428's and 1984's,
which don't export them.

## Criteria and tests

The ID is the first 8 hex characters of the SHA-256 of the checkbox's text (trimmed, whitespace collapsed, `- [ ] `
dropped); AC5 is the fifth checkbox. Recomputed here: `71e60e06`, as the brief gives it.

| AC | ID | File | Tests (twin marked) |
|---|---|---|---|
| AC5 | `#125.71e60e06` | `ac5-probe-counts.test.ts` | the 111 models of `samples.json`, each fetched by hash, checked never committed and probed in one `deep-gpu run --backend noop`, one `probe` call per model: for each, `probe.mesh.triangles`, `vertices`, `uv_sets`, `materials` and the length of `animations` equal the validator's `totalTriangleCount`, `totalVertexCount`, `maxUVs`, `materialCount` and `animationCount`; a refused entry fails naming the model, unless it is the refusal `samples.json` pins for that model (six models, below). Twin `probe-counts-instances`: the same comparison under `--planted probe-counts-instances` fails naming `SimpleMeshes: probe.mesh.triangles` (its two nodes place one mesh of one triangle) |

`twins.json` lists the planted switch.

## The sample set

`samples.json` pins KhronosGroup/glTF-Sample-Assets at `edc7c9e67c639d230715049ee31f9a96a6babbbe` and, for each model,
its variant, its licenses, and each file's path, SHA-256 and size. The set is every model in `Models/model-index.json`
whose `metadata.json` lists only `CC0-1.0` or `CC-BY-4.0` in its `legal` entries: 111 of the 150. Each uses its
`glTF-Binary` variant where the index lists one (84); the 27 without one use their `glTF` variant, the `.gltf` and the
buffers and images it names. The files are fetched on first use into `~/.cache/deepbuild-acceptance/khronos` by
SHA-256 (the cache 428 and 435 share, about 450 MB), checked against their pinned hash and size, and checked never
committed to this suite: no blob under this folder in HEAD or the index has their bytes. (The whole tree can't be the
scope: `tests/acceptance/1729/fixtures/Box.glb` at the base is the sample's `Box.glb`, byte for byte.) With no network
and no cache the test is BLOCKED, never PASS.

## Run them

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/125/probe-redraft-a --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/125/probe-redraft-a/tsconfig.json
```

The file builds `deep-gpu` (`cargo build --locked --bin deep-gpu`, through `../../423/helpers.ts`) into the checkout's
target folder, or `$CARGO_TARGET_DIR`. The probe draws nothing, so it runs with `--backend noop` on any machine. The
suite strips `GIT_*` from its environment before it runs git or anything else.

At the base both tests fail and none passes (`BASE-FAILURE.txt`): the base's probe has no `uv_sets`, so 105 models
fail on it alone (none on the other four counts, and the six pinned refusals are what the base answers), and deep-gpu
refuses the planted name this suite adds with `bad_input`.

## Surfaces this job invented beyond the brief (mine)

1. **The set's license rule**: a model counts as CC0 or CC BY when every `legal` entry of its `metadata.json` is
   `CC0-1.0` or `CC-BY-4.0`; a model that adds a trademark `LicenseRef-LegalMark-*`, a non-commercial license or any
   other is left out (39 models).
2. **The glTF variant where there's no glTF-Binary one**: the `.gltf` is handed to the probe by its SHA-256, at a path
   whose folder holds the buffers and images it names under their URIs, which is how the base's probe reads them. The
   validator reads the same files through `externalResourceFunction`.
3. **One `probe` call per model**, all in one run of `deep-gpu run --backend noop` (the noop backend that 1984's
   suite probes with); the planted twin is `deep-gpu run --backend noop --planted probe-counts-instances`, the decode
   worker taking the plant as #435's planted probes do.
4. **The animation count** is the length of `probe.mesh.animations` (a list, as the brief says); the materials count is
   `probe.mesh.materials`.
5. **Six pinned refusals in place of counts.** Asset: meshes says a file whose `extensionsRequired` names an extension
   the probe can't read is refused `extension_required`, and a mesh with nothing but point or line primitives is refused
   `mode_unread`, naming the primitive. Six models of the set are such files at the base, so each may answer either the
   validator's counts or exactly the refusal `samples.json` pins for it (same `code`, same `path`, `what` naming the
   extension or `mode/points`): CubeVisibility and LightVisibility (`KHR_node_visibility`), SheenWoodLeatherSofa
   (`EXT_texture_webp`), SpecGlossVsMetalRough (`KHR_materials_pbrSpecularGlossiness`), MeshPrimitiveModes and
   PrimitiveModeNormalsTest (`mode_unread` at `/meshes/0/primitives/0`). Any other refusal, of any model, fails. This
   is a reading of "each CC0 or CC BY model" against the design; the owner may overrule it, and the stricter test is
   the same file with the six `refused` entries deleted.

## Readings

- "Triangles and vertices summed over meshes": each mesh counted once, whatever nodes place it, as the validator sums
  its `meshes` array; the twin counts once per placing node.
- "UV sets": the most `TEXCOORD_n` sets any primitive has, the validator's `maxUVs`.
- "Fetched by hash on first use": the cache is read first and every byte checked against the pinned SHA-256.
