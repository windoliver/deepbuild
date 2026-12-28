# Blind acceptance tests for #125, part V: probe parity and pictures

Written blind by a job that saw only issue #125 (its body as edited on Dec 10 and its one comment), the design, the base
commit `1c55869618` and the owner's surface brief. No implementation of #125 was read. The implementing agent doesn't
edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding). Part P
(`../jobs/`) and part C (`../checks/`) cover the other criteria.

## What was read

- Issue #125: scope, fields, the 18 criteria, the Proof line and the owner's comment moving the old AC9 and half of AC8
  to #530.
- `node scripts/design-section.mjs --issue 125`: Blocks for extensions that do real work, Generation job, Device gate,
  capture and export, Asset: licences through jobs, Check input: loop kinds, Asset: meshes (with its "As built (#435)"
  notes on the `probe` call) and Check input: asset kinds: painted light.
- `AGENTS.md`, its Proof section above all.
- For surfaces only: `tests/acceptance/435/import/` (the `probe` call, `runGpu`, `probeCall`), `tests/acceptance/423/`
  and `tests/acceptance/428/` (the Khronos samples fetched by hash into `~/.cache/deepbuild-acceptance/khronos`,
  `view3d`, the show look and sky, the taste test and `TASTE.json`), `tests/acceptance/435/materials/taste.test.ts`,
  `tests/acceptance/1984/helpers.ts` (the Khronos glTF Validator 2.0.0-dev.3.10 fetched by hash from npm),
  `tests/acceptance/1984-redraft-a/fixtures.ts` (`writeGlb`), `scripts/evidence-media.mjs` (the `media.json` rows),
  `scripts/lease`, and in the base's code only the `probe` call's reply shape (`crates/deep-gpu-layer/src/mesh_probe.rs`,
  `crates/deep-canvas-scene3d/src/gltf/probe.rs`) and how `--planted` is parsed.

Helpers come read only from `../../423/helpers.ts` (`none`, `failsNaming`), `../../428/helpers.ts` (the Khronos cache
folder, `view3d`, documents, looks, PNG encoding), `../../428/reference.ts` (`lum`), `../../435/import/helpers.ts`
(`runGpu` with `--planted`, `probeCall`) and `../../1984-redraft-a/fixtures.ts` (`writeGlb`).

## Criteria and tests

Each ID is the first 8 hex characters of the SHA-256 of the checkbox's text (trimmed, whitespace collapsed, `- [ ] `
dropped); AC numbers are the checkbox's place in the issue as it reads now (18 checkboxes). Both IDs recomputed here
match the brief's.

| AC | ID | Criterion (short) | File | Tests (twins marked) |
|---|---|---|---|---|
| AC5 | `#125.71e60e06` | The mesh probe of each CC0 or CC BY Khronos sample model, at a pinned commit and fetched by hash, gives the validator's counts: triangles and vertices summed over meshes, UV sets, materials, animations | `probe.test.ts` | `AC5 #125.71e60e06 the probe of each of the 139 pinned CC0 or CC BY Khronos sample models gives the validator's triangles, vertices, UV sets, materials and animations`; twin: `AC5 #125.71e60e06 a planted probe that counts a mesh once per node that places it fails on the models that place a mesh twice, naming the triangles` (`probe-counts-instances`) |
| AC18 | `#125.46a2224d` | Shown to you: screenshots of a generated character and the lit-sphere fixtures for asset.lighting, from the renderer's own output, attached to the PR; one taste call recorded, else INCONCLUSIVE | `pictures.test.ts` | `AC18 #125.46a2224d the run writes a generated character and the four lit spheres from the renderer's own output, attached by media.json, and the recorded call on exactly those says they look right` |

`twins.json` maps AC5's ID to its planted switch. AC18 names no planted program: without a recorded call on exactly this
run's pictures it reads INCONCLUSIVE, never PASS.

### AC5: what the probe is held to

For each model, one `probe` call (`{call: "probe", files: {<sha256>: <path>}}`) in one `deep-gpu run`, and the Khronos
glTF Validator's `validateBytes` on the same bytes, with every pinned file of the model given as its external resources.
The entry must be admitted (a refusal gives no counts and fails, naming the model and the refusal), and:

| Probe field | Validator `info` field |
|---|---|
| `probe.mesh.triangles` | `totalTriangleCount` |
| `probe.mesh.vertices` | `totalVertexCount` |
| `probe.mesh.uv_sets` | `maxUVs` |
| `probe.mesh.materials` and the entry's `materials` | `materialCount` |
| the length of `probe.mesh.animations` and the entry's `animations` | `animationCount` |

The validator sums triangles and vertices over the file's meshes' primitives, each mesh once however many nodes place
it, which is the criterion's "summed over meshes". The planted `deep-gpu run --planted probe-counts-instances` counts a
mesh once per node that places it; the twin runs it on the 13 pinned models where some mesh is placed by two or more
nodes (ABeautifulGame, AnisotropyRotationTest, AttenuationTest, CesiumMilkTruck, CubeVisibility, GlassVaseFlowers,
InterpolationTest, NegativeScaleTest, PointLightIntensityTest, RecursiveSkeletons, SimpleMeshes, TextureTransformTest,
TransmissionOrderTest) and must see a failure naming `probe.mesh.triangles`.

### AC5: the pinned set (`samples.ts`)

KhronosGroup/glTF-Sample-Assets at `edc7c9e67c639d230715049ee31f9a96a6babbbe` (the commit #423 and #428 pin). Its
`Models/model-index.json` lists 150 models; each model's `metadata.json` gives its `legal` entries. A model is in the set
when every entry's license is `CC0-1.0` or `CC-BY-4.0`, ignoring `LicenseRef-LegalMark-*` entries, which are trademark
notices on a logo in the model, not a license of the model (this reading is mine). That keeps 141 models and leaves out
9: BrainStem (LicenseRef-Poser-EULA), DamagedHelmet (CC-BY-NC-4.0 beside CC-BY-4.0), DragonAttenuation and
DragonDispersion (LicenseRef-Stanford-Graphics), Duck (SCEA), EnvironmentTest (LicenseRef-Adobe-Stock), PlaysetLightTest
(CC-BY-NC-SA-4.0), Sponza (LicenseRef-CRYENGINE-Agreement) and VirtualCity (LicenseRef-3DRT-Testing).

Two of the 141 are left out too, MeshPrimitiveModes and PrimitiveModeNormalsTest: each has a mesh holding nothing but
point or line primitives, which the design refuses with `mode_unread` (Asset: meshes: "a mesh with nothing but those is
refused with `mode_unread`"), so no probe the design allows gives their counts (my reading of "each" beside the design;
the base refuses both that way). That leaves 139.

Each model's `glTF-Binary` variant is pinned where it has one (113 models); the 26 without one pin their `glTF` variant,
every file in that folder (the .gltf, its .bin files and images), written beside the .gltf by their relative paths so the
probe reads each URI beside the file, as the base's probe does. That is 252 files, 531 MB, each pinned by SHA-256 and
size, fetched on first use from `raw.githubusercontent.com` at the commit into `~/.cache/deepbuild-acceptance/khronos/`
by hash (the folder #428 uses), outside the checkout and never committed (no never-committed assertion: #1729
already commits a copy of `Box.glb` as its own fixture, which isn't this suite's doing). Without the network
and the cache a test fails with a message starting `BLOCKED:`. The validator is fetched as #1984 fetches it, into
`~/.cache/deepbuild-acceptance/gltf-validator-2.0.0-dev.3.10/`.

At pin time the validator reported no errors on any of the 139. Twenty require an extension (AnimationPointerUVs,
ClearCoatCarPaint, CommercialRefrigerator, CubeVisibility and LightVisibility with `KHR_node_visibility`,
DiffuseTransmissionTest, DirectionalLight, GlamVelvetSofa, IridescenceSuzanne, MeshoptCubeTest, NodePerformanceTest,
PotOfCoalsAnimationPointer, SheenChair, SheenCloth, SheenTestGrid, SheenWoodLeatherSofa with `EXT_texture_webp`,
SpecGlossVsMetalRough with `KHR_materials_pbrSpecularGlossiness`, SpecularSilkPouf, TextureTransformMultiTest, UnlitTest),
and `Box With Spaces` names its images by percent-encoded URIs (`Normal%20Map.png`), which the validator decodes. The
criterion says "each", so a refusal of any of them fails the test, naming it. At the base the probe refuses five of
them: CubeVisibility and LightVisibility (`extension_required`, `KHR_node_visibility`), SheenWoodLeatherSofa
(`EXT_texture_webp`), SpecGlossVsMetalRough (`KHR_materials_pbrSpecularGlossiness`), and Box With Spaces (`out_of_range`:
`Normal%20Map.png isn't resolved by hash`, the URI read undecoded). None of those extensions changes a count, so the
probe can read them for counts; if the implementation holds that the design's `extension_required` refusal must stand
for them instead, that is a dispute for a blind redraft, not an edit here.

### AC18: the pictures and the taste call

One `deep-gpu run` draws five `view3d` calls (as #428's `runGpu` drives it), each a document placing one `.glb` through
`mesh.asset@1` (`node: {scene: 0}`), under #428's daylight sky with a sun metered as #428's taste test meters it, at
1280 × 800, `targets: ["final"]`. The character is drawn under #428's show look (filmic, EV100 0); the spheres under the
same filmic look with its exposure raised by log2(0.5 ÷ 0.18), so their middle albedo, 0.5, keys to middle grey where
#428's meter keys an 18% surface (at EV100 0 the 0.2 to 0.8 maps read nearly white):

- `generated-character.png`: a textured humanoid built as a provider would deliver it, facing +Z (boxes for legs, shoes
  pointing +Z, torso, arms, neck, head and nose, on a 256 × 256 base colour atlas whose head front carries eyes and a
  mouth), seen in a three-quarter front view.
- `lit-sphere-painted-light.png`, `lit-sphere-flat.png`, `lit-sphere-painted-noise.png`,
  `lit-sphere-red-cap-white-gills.png`: AC6's four spheres, each a unit UV sphere (64 rings × 128 segments) with a
  512 × 256 equirectangular base colour map: luminance 0.2 + 0.3 × (1 + n·up) in one hue (linear RGB ∝ 0.9, 0.7,
  0.5); the same hue flat at 0.5; the same hue at a luminance drawn per 16-px cell between 0.2 and 0.8 (mulberry32,
  seed 125); a flat red top hemisphere over a flat white lower one.

The test writes each final PNG byte for byte to `docs/evidence/125/` (ignored by git; `node scripts/evidence-media.mjs
push 125 <file>…` puts them on `refs/evidence/125` and lists them in `docs/evidence/125/media.json`), printing each
SHA-256. Then: no `TASTE.json` is INCONCLUSIVE; one recorded on other SHA-256s is INCONCLUSIVE; a `media.json` that
doesn't list each picture with this run's SHA-256 is INCONCLUSIVE (not attached); `looks_wrong` fails; `looks_right`
on exactly these, attached, passes. No other test reads these pictures or the call. Off macOS, or where the renderer
answers `unsupported_platform`, the test reads INCONCLUSIVE.

## The taste call

`tests/acceptance/125/probe/TASTE.json`, the one file anyone adds to this folder, as #428's:

```json
{
  "issue": 125,
  "criterion": "#125.46a2224d",
  "verdict": "looks_right",
  "who": "<who made the call>",
  "when": "<ISO 8601 time>",
  "screenshots": { "generated-character.png": "<sha256>", "lit-sphere-painted-light.png": "<sha256>", "lit-sphere-flat.png": "<sha256>", "lit-sphere-painted-noise.png": "<sha256>", "lit-sphere-red-cap-white-gills.png": "<sha256>" },
  "note": "<optional>"
}
```

## How to run

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/125/probe --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
```

Each file builds `deep-gpu` once with `scripts/lease cargo build --locked --bin deep-gpu` into the checkout's own
`target/` (CARGO_TARGET_DIR set to it), waiting up to 60 minutes for the lease's grant; no grant is BLOCKED, never a
bare build. `lane.json` runs the folder alone: both files build into the tree's target folder, and the pictures draw
on the one Metal device.

## Surfaces invented beyond the brief (mine)

1. The license rule's reading: `LicenseRef-LegalMark-*` entries are trademark notices and don't take a model out of the
   CC0 or CC BY set.
2. The variant fallback: a model with no `glTF-Binary` variant is probed as its `glTF` variant, every file of its folder
   pinned and written beside the .gltf by relative path; the probe's `files` names the .gltf by its SHA-256.
3. One `probe` call per model, all in one `deep-gpu run`; the entry's `sha256` must be the file's.
4. The validator is run with the model's pinned files as its external resources (percent-decoded URIs).
5. The five picture names, the fixtures' geometry, maps and colours, the cameras, the looks (#428's show look, and for
   the spheres its exposure raised by log2(0.5 ÷ 0.18)), the sky and sun (#428's), and the 1280 × 800 size.
6. `TASTE.json` in this folder, shaped as #428's, with `issue: 125` and `criterion: "#125.46a2224d"`.
7. The attachment check: `docs/evidence/125/media.json` (rows as `scripts/evidence-media.mjs push` writes them) must
   list each picture by `name` with this run's `sha256`, else INCONCLUSIVE.
8. `deep-gpu` built through `scripts/lease` rather than bare cargo.
