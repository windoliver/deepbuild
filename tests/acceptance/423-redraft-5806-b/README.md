# Blind redraft of #423's AC2 (NegativeScaleTest), AC3 and AC4 for #5806

This suite was written blind at base commit `1675e699fe`. It did not read `tests/acceptance/423/` or any other `423-redraft-*` folder.

## What was read

- The issue's acceptance criteria. The criterion IDs were recomputed the way `scripts/proof-change.mjs` does.
- The design sections in `docs/canvas-primitives.md`:
  - Material and Material: texture maps
  - Asset, Asset: meshes (with its As built (#435) list) and Asset: skinned playback
  - ID and sub-address
  - Camera `camera@1` and Look `look@1`
- The `deep-gpu run` calls `probe` and `view3d`, together with:
  - the import report and image store in `crates/deep-gpu-layer/src/textures.rs`
  - the planted programs in `crates/deep-gpu-layer/src/main.rs` and `crates/deep-canvas-scene3d/src/gltf`
- `tests/acceptance/428/helpers.ts` and `tests/acceptance/428/reference.ts`, imported read-only. The CPU reference is `trace`, `sampleTexture` and `orthoProject`. The other helpers used are `useGpu`, `readLinear`, `readIds`, `readPng` and `failsNaming`.
- `tests/acceptance/435/materials-redraft-ac16`, as the pattern for a redraft that imports those helpers.

## Criteria

| Criterion | ID | Text |
|---|---|---|
| AC2 | `#423.5a4d9d3b` | The Khronos sample models TextureTransformTest, TextureSettingsTest, TextureCoordinateTest, AlphaBlendModeTest and NegativeScaleTest, fetched by hash on first use and never committed, import with every texture, sampler, texCoord set, UV transform and alpha mode their files declare, and NegativeScaleTest's mirrored parts keep their front faces outward |
| AC3 | `#423.57db7d87` | A licensed glTF asset keeps its texture maps and UV transforms, each texture stored by hash with its license |
| AC4 | `#423.4c6dcf97` | In the Khronos sample TextureEncodingTest, fetched by hash on first use and never committed, the four models of each row (factors only, a 1 × 1 texture, the same texture with a gamma value, and with an ICC profile) render within one 8-bit code value of each other with tone map none; a planted importer that decodes the metallic-roughness map from sRGB, or one that applies the image's gamma, fails, naming the row and the column |

AC2 is covered here only for NegativeScaleTest, as this redraft was asked to do.

## Samples

`helpers.ts` pins each sample by SHA-256 and size at glTF-Sample-Assets commit `edc7c9e67c`. These are the same commit and cache folder (`~/.cache/deepbuild-acceptance/khronos`) that `428/helpers.ts` uses.

- Each sample is fetched on first use and checked against its pin.
- `fetchByHash` checks that no blob in `HEAD` or in the index has the sample's bytes.
- Each sample is given its license from its folder in the samples repository:

| Sample | License |
|---|---|
| NegativeScaleTest | CC BY 4.0 |
| TextureTransformMultiTest | CC BY 4.0, credit taken from the file's `asset.copyright` |
| TextureEncodingTest | CC0 1.0 |

## Tests and surfaces

Every test runs `deep-gpu run`, built from this checkout. Each sends one `probe` call and one `view3d` call. The whole sample is placed as a `mesh.asset@1` item named `asset`, under an orthographic `camera@1` looking down −Z. The look uses tone map `none`.

### `negative-scale.test.ts` (AC2)

The view is 10 m wide on a 1000 × 900 frame. Light comes from the sky's environment plus a sun at rotation [−30, 30, 0].

**First test: mirrored spheres.** Three spheres have a negative world determinant: NotShinyMinus1, Shiny1 and Dark1. Each must meet three conditions:

- **Place.** Its pixels in the `ids` target (picked as `asset#<import id>`) are centred within 1 px of its node's world origin.
- **Coverage.** It covers within 1% of the pixel count of its unmirrored sibling.
- **Shading.** Every pixel 2 px inside both spheres matches the sibling's `linear` pixel at the same offset, within 1% of max(value, 0.02).

**First test: single-sided planes.** The test traces PositiveScaleTest, NegativeScaleBack and the mirrored NegativeScaleFront on the CPU, keeping only front faces under glTF's winding rule (counter-clockwise when the determinant is positive, clockwise when it is negative).

- Where the traced texel neighbourhood is all green check, the drawn pixel must be green.
- No pixel may show the red X, which the texture carries only on the back-face half.
- A failure names the plane and the cell.

**Second test: the planted twin.** It runs the same checks under `--planted winding_ignores_determinant` and must fail, naming each mirrored sphere and NegativeScaleFront.

### `texture-transform-multi.test.ts` (AC3)

There is one test. It runs on the licensed TextureTransformMultiTest, with the `view3d` call's `store` set.

**The import report.** For every material, each map the file references must meet these conditions:

- The map is one of base color, metallic-roughness, emission and occlusion (`params.maps.*`), or `normal_map`.
- It is in the probe's `kept` and not in `dropped`.
- It carries the hash of its image's bytes.
- It carries the file's texCoord set as `uv`.
- It carries the file's KHR_texture_transform as `transform`: offset, scale, and rotation in degrees.
- It carries the file's sampler wrap.

Every other texture a material references, here its clearcoat lobe's textures, must be in `kept` or in `dropped`.

**The store.** Each of the file's images must appear in the report's `textures`, by hash with the asset's license. The store must hold a file at `<sha[0..2]>/<sha[2..]>` whose bytes hash to that name.

**The drawn cells.** There is no light. The Emission and Unlit rows (UV0, UV1 and Sample) are drawn into `linear`. Each must match, within 0.01, a CPU bilinear sample of its image decoded from sRGB, taken at the file's transform of the file's texCoord set.

**Twins.** No planted program fits this criterion, so its twins are `lines.json` overlays on `crates/deep-canvas-scene3d/src/gltf/walk.rs`:

- `map-rotation-unread`: the import reads no transform rotation.
- `uv1-lobe-texture-unlisted`: a lobe texture on texCoord 1 is listed nowhere.

### `texture-encoding.test.ts` (AC4)

The view is 12 m wide on a 720 × 600 frame. The light is a sun behind the camera and the sky is dark. The test reads the `final` PNG.

**First test: the base.** In each row, every pair of the four spheres must be within one 8-bit code value at every pixel 2 px inside all four.

- A sphere is found by its material (index 4 × row + column) and its node's import ID.
- A failure names the row (base color, emission or metallic-roughness) and both columns, using the criterion's own column names.

**Second test: the planted twins.**

- Under `--planted mr_from_srgb`, the test must fail naming the metallic-roughness row and its textured columns.
- Under `--planted applies_image_gamma`, it must fail naming every row's gamma column.

## Assumed surfaces and design sentences followed

- **Import IDs** follow ID and sub-address: "An import ID is its parent's ID, a `/`, then the node's name". Shared or unnamed siblings take `name~k` or `~k`. A whole-scene item is picked in `ids` as `<item>#<import id>`.
- **"Its texture maps"** (AC3) are the maps named in Material: texture maps' **Fields**, with `uv`, `transform` (rotation in degrees) and `wrap` on each.
- **Lobe textures.** The criterion speaks only of texture maps and UV transforms. These two sentences disagree, so this suite accepts either `kept` or `dropped` for a lobe texture, but never neither:
  - The As built (#435) sentence: "A material's lobe textures draw through a material operator generated per material", and its check "fails a report that … leaves a referenced texture in neither `kept` nor `dropped`".
  - The older Material: texture maps sentence, which lists a lobe's own texture in `dropped`.

  The suite follows the "never dropped silently" half of the older sentence, not its "listed in `dropped`" half.
- **Stored by hash** follows Asset: a store file is named by the 64-hex SHA-256 of its bytes, and its license has the shape `{id, terms, shareable, credit}`. The store layout `<sha[0..2]>/<sha[2..]>` is assumed from the `view3d` store.
- **AC4's decoding** follows Material: texture maps: "Base color and emission decode from sRGB and every other map as stored, whatever gamma or ICC profile its image file carries".
- **AC2's "front faces outward"** is read as glTF's winding rule under a negative determinant. A mirrored sphere therefore shades like its unmirrored sibling, and a single-sided plane shows its front-face texels and never its back-face X.

## Files

- `helpers.ts`: pins, fetch by hash with the never-committed check, `runGpu` with any planted name, the import-ID walk, and one `probe` plus `view3d` run per sample.
- `lane.json`: the suite runs alone. Each file runs `cargo build` of `deep-gpu` in this checkout's `target/` and draws on the Metal device.
- `twins.json` and `twins/*/lines.json`: each criterion's twins.
- `BASE-RUN.txt`: the run at the base and each twin's failure.
