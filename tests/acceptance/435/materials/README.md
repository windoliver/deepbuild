# #435 acceptance tests, part M: materials and maps

Blind acceptance tests for windoliver/deepbuild#435 ("glTF import: instances kept, extensions mapped or listed as
dropped, basisu maps and animation pointers"), part M of three (I: import and probe, M: materials and maps, U:
updates). Written at base `f982cff48a` from the issue, the design and the base commit alone; no implementation was
seen.

## What was read

- The issue's body and its one comment (`gh issue view 435`), and `node scripts/design-section.mjs --issue 435`.
- `docs/canvas-primitives.md`: Asset, Asset: meshes, Asset: skinned playback (its Pointers line), Material, Material:
  texture maps, Operator output, Check input: asset kinds.
- For surfaces only: `tests/acceptance/423/` and `423/redraft/` (the Khronos fetch by hash, `imports`, `receipt`,
  KTX2 UASTC files), `tests/acceptance/428/` (`helpers.ts`, `reference.ts`, `taste.test.ts`),
  `tests/acceptance/1729/`, `tests/acceptance/1984-redraft-a/` (`fixtures.ts`'s GLB writer),
  `tests/acceptance/2044/`, `packages/jobs/asset-tools/check/outside.mjs` and `packages/jobs/test/outside.test.ts`
  (how `importHolds` is called).
- The owner's surface brief for this job (the probe call, `kept`/`dropped`, `imports[]` additions, `receipt.maps`
  formats by role, the decoded-image cap's refusal, `importHolds(file, report, log, expect)`, the planted programs).

Helpers are imported read-only from `../../428/helpers.ts`, `../../428/reference.ts`, `../../423/helpers.ts` and
`../../1984-redraft-a/fixtures.ts`.

## Criteria to tests

IDs are the first 8 hex digits of SHA-256 of each checkbox's text (trimmed, whitespace collapsed, `- [ ] ` dropped).

| AC | ID | Test (file: title start) | Planted twin |
|---|---|---|---|
| AC1 | `#435.15e175f2` | `vertex-color-iridescence.test.ts`: `AC1 #435.15e175f2 VertexColorTest, fetched by hash, shows each test check…`; `AC1 #435.15e175f2 IridescenceLamp imports transmission, volume and iridescence…` | `AC1 #435.15e175f2 planted drops_iridescence_thickness_texture fails the asset.import check…` |
| AC3 | `#435.d8580cac` | `unlit.test.ts`: `AC3 #435.d8580cac UnlitTest, fetched by hash, imports unlit true…` | `AC3 #435.d8580cac planted unlit_unread refuses UnlitTest…` |
| AC5 | `#435.8bbcc95a` | `basisu.test.ts`: `AC5 #435.8bbcc95a the four UASTC maps import with nothing refused…` | `AC5 #435.8bbcc95a planted basisu_unread refuses the first file…` |
| AC10 | `#435.d197c026` | `clearcoat.test.ts`: `AC10 #435.d197c026 ClearCoatTest, fetched by hash, imports clearcoat factor…` | `AC10 #435.d197c026 planted skips_clearcoat_normal lists nothing and fails…` |
| AC11 | `#435.93634452` | `variants.test.ts`: `AC11 #435.93634452 MaterialsVariantsShoe, fetched by hash, imports its three variant names…` | `AC11 #435.93634452 planted variants_ignored draws the default material…` |
| AC12 | `#435.323adb7c` | `emissive-strength.test.ts`: `AC12 #435.323adb7c EmissiveStrengthTest, fetched by hash, renders each cube's emission…` | none named |
| AC16 | `#435.f0f1df8d` | `lobe-textures.test.ts`: `AC16 #435.f0f1df8d IridescenceLamp, AnisotropyBarnLamp, SpecularTest, AttenuationTest, TransmissionTest and SheenChair…` | `AC16 #435.f0f1df8d planted drops_lobe_texture fails, naming the material and the texture` (on SpecularTest) |
| AC17 | `#435.e2fa10f4` | `lobe-textures.test.ts`: `AC17 #435.e2fa10f4 thickness, iridescence thickness, roughness, anisotropy and specular strength decode as linear data…` | `AC17 #435.e2fa10f4 planted thickness_from_srgb fails on AttenuationTest…` |
| AC18 | `#435.653323c6` | `cap.test.ts`: `AC18 #435.653323c6 a material with six 2,048 px lobe textures counts them…` | none named |
| AC24 | `#435.b7c6da53` | `taste.test.ts`: `AC24 #435.b7c6da53 the run writes VertexColorTest, UnlitTest, IridescenceLamp and the 1,000 instanced trees…` | none (a taste call) |

`twins.json` maps each criterion ID to its planted switches. Parts I and U hold AC2, AC4, AC6 to AC9, AC13 to AC15
and AC19 to AC23.

## What each test holds

- **AC1, VertexColorTest**: drawn orthographically from +Z (1.8 m across 900 px) under a sun behind the camera at
  0.03π lx and a black sky, tone map none. In each of the test row's three quads (the corners whose COLOR_0 is pure
  red, green or blue), 4 px in, on pixels whose nearest front face is the VertexColorTest node: every value in the
  other two channels of the final PNG is at most 2 of 255, and on the texels whose own channel is at least 200 the
  median drawn own channel is at least 0.75 of the lit texture's. The dim sun keeps a correct renderer's white
  dielectric specular (about 1.2% of a white diffuse at roughness 0.9) near 1 of 255.
- **AC1, IridescenceLamp**: the probe admits it with nothing in `dropped`; `importHolds(file, entry, '', {dropped:
  0})` returns nothing; `view3d` `imports` puts transmission, IOR, volume and iridescence on their `material@1` fields
  (428's `lobeFieldProblems`); for materials 1 and 2, `kept` holds `{material, input:
  "KHR_materials_iridescence/iridescenceThicknessTexture", field: "iridescence_thickness"}` and
  `operator.outputs.iridescence_thickness` is `{sha256: <the image's SHA-256>, input: <that input>}`. The twin's
  `importHolds` failures name `iridescenceThicknessTexture`.
- **AC3**: probe admits UnlitTest; both materials import `unlit: true`; under a 100,000 lx sun and under no light,
  every pixel 3 px inside each object's pick reads its `baseColorFactor` on the linear target within 0.5% + 1e-4. The
  twin's failures include an `extension_required` refusal naming `KHR_materials_unlit`.
- **AC5**: a hand-made .glb (one panel) requiring `KHR_texture_basisu`, four 256 px UASTC KTX2 maps (base color,
  metallic-roughness, normal, emission; 423's `ktx2Uastc`). The probe admits it; `importHolds` passes; `receipt.maps`
  names each image `source: ktx2`, `transcoded: true`, in `bc7-rgba-unorm-srgb`, `bc7-rgba-unorm`, `bc5-rg-unorm`,
  `bc7-rgba-unorm-srgb`. The same file with image 2 cut to half its bytes is refused `unreadable_image` at
  `/images/2`. The twin's failures include `extension_required` naming `KHR_texture_basisu`.
- **AC10**: probe admits ClearCoatTest with nothing dropped; `importHolds` passes; each clearcoat material's `coat`
  and `coat_roughness` equal the file's factors (default 0); each clearcoat texture is in `kept` with its lobe output
  (`coat`, `coat_roughness`, `coat_normal`) and drives that output of the generated operator. The twin's `importHolds`
  failures name `CoatNorm_Coated` and `clearcoatNormalTexture`.
- **AC11**: the probe's `probe.mesh.variants` is the file's `["midnight", "beach", "street"]`; for each variant a
  document with `params.variant` answers `imports[].primitives` where the shoe's primitive (node ID
  `Shoeobj/g_Shoe/Shoe`) has the material its mapping names. The twin fails naming `variant beach`.
- **AC12**: EmissiveStrengthTest from +Z, black sky, no light, tone map none; every pixel 4 px inside each cube's
  pick reads `emissiveFactor × emissiveStrength` on the linear target within 1% per channel.
- **AC16**: each of the six samples drawn with `imports` and `receipt`; the probe and the import list nothing in
  `dropped`; 20 pixels per sample, picked in a fixed scattered order among the pick's pixels 2 px in, an equal share
  per judged material first (so each lobe-texture material is read where it is in view), are held per
  channel (where the reference is at least 0.02) within 1% to a CPU reference (`lobes.ts`) built on 428's
  `sampleReference`, which samples the lobe textures at the hit's uv: metallic-roughness, sheen color (sRGB) and
  roughness (A), specular strength (A) and color (sRGB), iridescence (R) and thickness (G, min + (max − min) × G),
  anisotropy (RG direction, B strength), transmission (R), thickness (G), clearcoat (R), roughness (G) and normal,
  emission × strength. Only pixels whose four neighbours hit the same node and material and read every used texture
  channel within 2 of 255 are judged. Lighting per sample: samples whose lobe-texture materials are all transmissive
  (AttenuationTest, TransmissionTest) are backlit by a white unlit backdrop with no light; samples whose judged
  materials are black dielectric mirrors (SpecularTest) sit in the white furnace sky, where the reference is
  `specular × Schlick(min(F0 × specular color, 1), 1, n·v)` at n·v ≥ 0.9; the rest get a π lx sun behind the camera
  and a black sky. Views: 428's tuned orthographic views for SheenChair, SpecularTest and AttenuationTest;
  IridescenceLamp 0.1 m, AnisotropyBarnLamp 0.08 m and TransmissionTest 0.6 m across 960 px, centred on the largest
  camera-facing triangle of a judged material. Each failure names the sample, the material and its lobe
  textures. A sample with nothing drawn fails. A sample where fewer than 20 drawn pixels are ones the reference can
  judge reads INCONCLUSIVE, naming it, after every other sample's failures, and never passes. A CPU probe of the
  reference at these views found 20 judgeable pixels on SpecularTest (furnace), AttenuationTest, TransmissionTest,
  SheenChair and AnisotropyBarnLamp, and none of 20,001 tried on IridescenceLamp at 0.1 m: its metallic-roughness
  texture varies between neighbouring pixels there. Tighter views were not checked within the time box, so expect
  IridescenceLamp to read INCONCLUSIVE until a view is found where the reference can judge it. The twin (SpecularTest) fails naming `M2_SpecTex` and `specularTexture`.
- **AC17**: for each lobe texture of the six samples, its `receipt.maps` entry (by image SHA-256, and by `roles`
  where one image has several) is an sRGB format exactly when its role is sheen color or specular color. The twin runs
  AC16's and AC17's checks on AttenuationTest and fails naming `thicknessTexture`.
- **AC18**: a hand-made .glb with one material holding six 2,048 px UASTC lobe textures (clearcoat normal, sheen
  color, specular color, anisotropy, iridescence thickness, thickness). With one 2,048 px PNG base-color map beside it
  the document is drawn, `receipt.maps` names the six in `bc5-rg-unorm`, `bc7-rgba-unorm-srgb` (two),
  `bc7-rgba-unorm`, `bc4-r-unorm` (two), and `decoded_bytes` is within 1% of the six at their formats' bytes plus the
  PNG at 4 B, each × 2,048² × 4/3; with two such PNGs it is refused `over_budget`, `decoded_bytes` within 1% of the
  sum, and `textures` names the six lobe textures.
- **AC24**: one run draws VertexColorTest, UnlitTest and IridescenceLamp framed three-quarter under a daylight sky and
  sun (428's showcase), and a hand-made forest: one node scaled 2 carrying `EXT_mesh_gpu_instancing` with 1,000 rows
  of a two-material tree; it writes the renderer's final PNGs byte for byte to `docs/evidence/435/` and reads
  `tests/acceptance/435/materials/TASTE.json`. No call, or one made on other pictures: INCONCLUSIVE. `looks_wrong`:
  fails. `looks_right` on exactly these hashes: passes.

## Readings

- **AC18's "about 33.6 MB"** is 6 × 2,048² × 1 B × 4/3. Under the role formats the brief gives, only four lobe roles
  go to a 1 B format (clearcoat normal BC5; sheen color, specular color BC7 sRGB; anisotropy BC7); every other lobe
  texture is single-channel data, BC4 at 0.5 B. Six distinct lobe textures on one material therefore count 27.96 MB,
  not 33.6. The test holds the count to the formats the receipt must name (4 × 1 B + 2 × 0.5 B); a reviewer who reads
  33.6 MB as binding should say which six roles give it.
- **AC16 and the 64 MiB cap**: IridescenceLamp's three 2,048² PNGs and AnisotropyBarnLamp's four count 67.1 MB and
  89.5 MB at RGBA8 (the design: "A PNG or JPEG map decodes to RGBA8"), at or over the cap. The criterion says they
  render; if the implementation refuses one `over_budget`, the test fails naming the refusal, and the conflict goes to
  the owner. AC1's and AC11's import checks read the import from an `over_budget` refusal (423 redraft's surface 12),
  since they don't need a picture; MaterialsVariantsShoe's five 2,048² JPEGs are over the cap the same way.
- **AC11 "draws every primitive with the material its mapping names"** is read from `imports[].primitives`, which the
  brief defines as the material in effect under `params.variant`.
- **AC12 passes at the base** (BASE-FAILURE.txt): the base already renders EmissiveStrengthTest's emission at
  strength × factor within 1%, which is all the criterion's text asks, and it names no planted twin. The test holds
  the text as written rather than a stricter reading made up to fail at the base; whether AC12 is met at the base is
  the owner's call.
- **AC3 "under any light"**: a bright sun at an angle, and no light at all.
- **The coat in the CPU reference** follows KHR_materials_clearcoat: base × (1 − coat × Fc) + coat × Fc × D × V ×
  n·l, Fc = Schlick(0.04, 1, n_c·v), with emission under the coat by the same (1 − coat × Fc), as the design's
  Material row writes it. No multiple-scattering compensation is applied to the coat lobe.

## Surfaces this suite assumes beyond the brief (this job's own)

1. **Pick IDs**: the `ids` target names an imported node `asset#<import ID>` (423's `<item>#<node name>`, with the
   brief's import IDs in place of names).
2. **`imports[]` from an `over_budget` refusal** (423 redraft's assumed surface 12), for AC1 and AC11.
3. **`receipt.maps[].roles`** names a lobe texture's role by its lobe output (e.g. `thickness`) or its input (e.g.
   `KHR_materials_volume/thicknessTexture`); it is read only where one image has more than one entry.
4. **The over_budget refusal's `textures`** lists every texture the count holds (the test requires the six lobe
   textures among them).
5. **`tests/acceptance/435/materials/TASTE.json`** records the taste call: `{issue: 435, criterion:
   "#435.b7c6da53", verdict: looks_right | looks_wrong, who, when, screenshots: {<file>: <sha256>}, note?}`.

## How to run

```
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/435/materials \
  --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
```

Each file builds `deep-gpu` (`cargo build --locked --bin deep-gpu`) into `CARGO_TARGET_DIR` (or the tree's
`target/`). The Khronos samples are fetched from glTF-Sample-Assets at `edc7c9e67c` into
`~/.cache/deepbuild-acceptance/khronos/` by SHA-256 on first use, checked against their pins and checked absent from
HEAD and the index; without the network and the cache, a test reads BLOCKED. A test that draws needs macOS's Metal
device and reads INCONCLUSIVE elsewhere.

## The taste call

AC24 writes `docs/evidence/435/khronos-vertex-color.png`, `khronos-unlit.png`, `khronos-iridescence-lamp.png` and
`instanced-trees.png`, printing each SHA-256. Show them to the owner, and record the answer in `TASTE.json` here with
those hashes. The pictures go to the PR through `node scripts/evidence-media.mjs`, never into main's tree.
