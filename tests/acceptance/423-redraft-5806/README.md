# #423 AC2 (NegativeScaleTest), AC3 and AC4: mirrored parts, kept texture maps and texture encodings

Blind redraft of #423's AC2 (NegativeScaleTest), AC3 and AC4 for #5806.

Written from issue #423, the design sections below and the base commit `1675e699fe` only. Nothing under
`tests/acceptance/423/` was read. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to
another blind redraft.

## What was read

- Issue #423 (`gh issue view 423 --repo windoliver/deepbuild`): scope, the seven criteria, the Proof line.
- `AGENTS.md` (Proof) and the job brief (#5806).
- Design, `docs/canvas-primitives.md`: Material: texture maps; Asset; Asset: meshes with its As built (#435) list;
  Asset: skinned playback; ID and sub-address; Camera `camera@1`; Look `look@1` and Look `look@1`: tone mapping.
- For surfaces only, at the base: `tests/acceptance/428/helpers.ts` and `reference.ts` (imported read only),
  `tests/acceptance/435/materials-redraft-ac16/` (its form), `scripts/fetch-lock.json` (the pins),
  `scripts/proof-runs.mjs` (the twin overlay), and the base's import and view code to learn the shapes it reports:
  `crates/deep-canvas-scene3d/src/gltf.rs`, `gltf/walk.rs`, `gltf/probe.rs`, `crates/deep-gpu-layer/src/textures.rs`,
  `view3d_args.rs` and the `Planted` list in `crates/deep-gpu-layer/src/main.rs`.

## Criteria

IDs are `#423.` plus the first 8 hex digits of SHA-256 of the criterion's text, trimmed, white space collapsed
(`scripts/proof-change.mjs`). They match the brief's.

| AC | ID | Criterion | Test |
|---|---|---|---|
| AC2 | `#423.5a4d9d3b` | The Khronos sample models TextureTransformTest, TextureSettingsTest, TextureCoordinateTest, AlphaBlendModeTest and NegativeScaleTest, fetched by hash on first use and never committed, import with every texture, sampler, texCoord set, UV transform and alpha mode their files declare, and NegativeScaleTest's mirrored parts keep their front faces outward | `negative-scale.test.ts` (NegativeScaleTest only; the other models keep their existing test) |
| AC3 | `#423.57db7d87` | A licensed glTF asset keeps its texture maps and UV transforms, each texture stored by hash with its license | `texture-transforms.test.ts` |
| AC4 | `#423.4c6dcf97` | In the Khronos sample TextureEncodingTest, fetched by hash on first use and never committed, the four models of each row (factors only, a 1 × 1 texture, the same texture with a gamma value, and with an ICC profile) render within one 8-bit code value of each other with tone map none; a planted importer that decodes the metallic-roughness map from sRGB, or one that applies the image's gamma, fails, naming the row and the column | `texture-encoding.test.ts` |

## The tests

Each file builds `deep-gpu` once (428's `useGpu`) and sends one `deep-gpu run [--planted <name>]` with a `probe` call
for the sample and a `view3d` call that draws the sample as one whole-scene `mesh.asset@1` (`node: {scene: 0}`) under
an orthographic `camera@1` looking along −z. Samples are fetched by SHA-256 from glTF-Sample-Assets at
`edc7c9e67c` into `~/.cache/deepbuild-acceptance/khronos/`, checked against their pinned hash and size, and checked
never committed (no blob in HEAD or the index has their bytes).

### AC2: NegativeScaleTest

`negative-scale.test.ts`, 560 × 480 px at 50 px per metre, a π lx sun from the camera, a sky lighting by its environment,
tone map none, targets `linear` and `ids`.

1. `AC2 #423.5a4d9d3b NegativeScaleTest fetched by hash and never committed: each mirrored sphere shows at its world place and shades as its unmirrored twin, and the single-sided planes show their front faces and cull their back faces`.
   - Spheres: each parent holding two spheres holds one whose world matrix has a negative determinant (mirrored) and
     its twin with a positive one. Within 0.8 of the radius around each sphere's world centre, every pixel of `ids`
     shows `asset#<import ID>` of that sphere, and the mirrored sphere's mean linear color is within 3% (+0.002) of its
     twin's.
   - Planes: the single-sided checks-and-X planes stand in two rows of three. For the inner 60% of each panel, a ray
     cast through the file's own triangles (428's tracer, whose front faces follow the world determinant, single-sided
     back faces skipped) names the node facing the camera and its texels. Every pixel of `ids` must show that node;
     the drawn panel must be green over red exactly where those texels are (the check, never the X); and each panel of
     the mirrored row must shade within 3% (+0.002) of the unmirrored panel above it.
2. `AC2 #423.5a4d9d3b a planted renderer that winds mirrored parts without their determinant fails, naming the mirrored plane`:
   the same run under `--planted winding_ignores_determinant` must fail and name `NegativeScaleFront`.

### AC3: TextureTransformMultiTest

`texture-transforms.test.ts`, one test:
`AC3 #423.57db7d87 the licensed TextureTransformMultiTest keeps each texture map with its UV transform, texCoord set and wrap, accounts for every texture it doesn't draw in dropped, and stores each texture by hash with its license`.

The `view3d` call carries `imports: true`, `licenses` (CC BY 4.0 with its credit) and a `store` folder. For each of the
file's 29 materials:

- each core map the file declares (`baseColorTexture`, `metallicRoughnessTexture`, `emissiveTexture`,
  `occlusionTexture`, `normalTexture`) is in the import report's `params.maps.<field>` (or `params.normal_map`) with the
  SHA-256 of the image bytes the file holds, `uv0` or `uv1` from its texCoord (KHR_texture_transform's own `texCoord`
  first), the transform's offset and scale (within 1e-6) and rotation in degrees (within 1e-4°), and the wrap its
  sampler declares; the import holds no map the file doesn't declare, and no core map is in `dropped`;
- every texture the material references (core and extension) is in the probe's `kept` or its `dropped` exactly once; a
  kept extension texture is drawn by an output of the material's operator, and a dropped one by none;
- every referenced image is in the report's `textures` with the license the asset was given, and the store holds a
  file named by its hash whose bytes hash to that name.

Twin: `twins/drops-texture-transforms/lines.json`, an import that reads KHR_texture_transform only where it carries a
`texCoord`, so the file's transforms are lost silently.

### AC4: TextureEncodingTest

`texture-encoding.test.ts`, 520 × 384 px at 40 px per metre, a π lx sun from the camera, a black sky, tone map none,
targets `final` and `ids`. Rows and columns are read from the file: a material with a metallic-roughness texture or
factor is the metallic-roughness row, one with emission the emission row, the rest the base color row; a sphere whose
row map is absent is the factors-only column, and the PNG carrying that map names the others (`gAMA` → gamma, `iCCP` →
ICC profile, neither → 1 × 1 texture).

1. `AC4 #423.4c6dcf97 TextureEncodingTest fetched by hash and never committed: the four models of each row render within one 8-bit code value of each other with tone map none`:
   for every offset within 0.9 of the radius where all four spheres of the row show in `ids` (a 3 × 3 neighbourhood),
   every pair of columns is within one 8-bit code value per channel of `final`; a failure names the row, both columns
   and the offset.
2. `AC4 #423.4c6dcf97 a planted importer that decodes the metallic-roughness map from sRGB, or one that applies the image's gamma, fails, naming the row and the column`:
   under `--planted mr_from_srgb` a failure names row metallic-roughness and column 1×1 texture; under
   `--planted applies_image_gamma` a failure names column gamma in each of the three rows.

## Design sentences each choice follows

- Mirrored parts: the criterion's own words ("mirrored parts keep their front faces outward"), glTF's rule that a
  node's world determinant sets its winding, and Asset: skinned playback's sign(det M) on normals; Asset: meshes ("with
  winding kept"); ID and sub-address and As built (#435) for picking nodes as `<item>#<import ID>`, read from the
  probe's `probe.mesh.ids`.
- Maps, UV sets, transforms and wraps: Material: texture maps, Fields (`maps`, `uv: uv0 | uv1`, `transform` with
  `rotation: deg`, `wrap`), and "An imported glTF keeps its textures".
- Textures an import doesn't draw: the AC3 criterion says the asset "keeps its texture maps", the fields Material:
  texture maps names (`maps` and `normal_map`). For the other textures (the clearcoat lobe's) this suite follows the
  sentence the base implements, As built (#435): a lobe texture draws through the material's operator and counts as
  kept, except one on `texCoord` 1, which is listed in `dropped`. It asserts only what both that list and the older
  sentence in Material: texture maps ("a lobe's own … texture … is listed per material in the probe's `dropped` …,
  never dropped silently") agree on: each such texture is accounted for exactly once, and is drawn exactly when kept.
  Which of the two lists a lobe texture lands in is not asserted.
- Stored by hash with its license: Asset ("Evidence stored by hash"; "license"), Material: texture maps ("A map is an
  asset by hash").
- Decoding: Material: texture maps, "Base color and emission decode from sRGB and every other map as stored, whatever
  gamma or ICC profile its image file carries".
- Tone map none: Look `look@1`: tone mapping (`tone_map: none`), with 428's plain look at the exposure whose scale is 1.

## Surfaces assumed (beyond the brief)

- `view3d`'s `imports` entry for the item: `materials[{index, name, params, operator: {outputs: {<output>: {sha256, input}}}}]`
  and `textures[{sha256, license}]`; `view3d`'s `store` folder, searched for a file whose path relative to it, folders
  joined, is the hash.
- The probe entry's `kept[{material, input, field}]` and `dropped[{material, input}]`, `input` being the glTF property
  name for a core map and `<extension>/<key>` for an extension's texture.
- Planted programs `winding_ignores_determinant`, `mr_from_srgb` and `applies_image_gamma` from the base's `Planted`
  list.

## Files

| File | Holds |
|---|---|
| `helpers.ts` | the IDs, the three pins and licenses, fetching by hash and the never-committed check, `deep-gpu run`, the probe's import IDs |
| `negative-scale.test.ts` | AC2's two tests |
| `texture-transforms.test.ts` | AC3's test |
| `texture-encoding.test.ts` | AC4's two tests |
| `twins.json`, `twins/drops-texture-transforms/lines.json` | the twins |
| `lane.json` | runs alone: the GPU and the checkout's target folder |
| `BASE-RUN.txt` or `BASE-FAILURE.txt` | the run at the base, and each twin's failure |

## Run it

```sh
scripts/lease npm ci --no-audit --no-fund
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 scripts/lease cargo build --locked --bin deep-gpu
node scripts/throttle.mjs test --wait 30 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/423-redraft-5806 --no-file-parallelism
```

Off macOS the tests read INCONCLUSIVE; with an empty cache and no network they read BLOCKED, naming the file.
