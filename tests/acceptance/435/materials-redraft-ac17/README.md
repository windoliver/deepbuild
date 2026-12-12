# #435 AC17: lobe textures decode by role (blind redraft)

The acceptance test of one criterion of windoliver/deepbuild#435, written blind from the issue, the design and the
base commit `f982cff48a` only (REDRAFT.md says how and why each choice was made).

## What was read

- Issue #435: its body, its comment and its 24 criteria.
- `node scripts/design-section.mjs --issue 435`; in `docs/canvas-primitives.md`: Material, Material: texture maps
  (whole, with its Cost line), Asset: meshes.
- The job brief for #435's blind tests (the owner's surface brief: `deep-gpu run`, `view3d`, `receipt.maps[]`, the
  planted programs).
- For surfaces only: `tests/acceptance/423/` (`helpers.ts`, `encoding.test.ts`, `ktx2.test.ts`),
  `tests/acceptance/428/` (`helpers.ts`, `reference.ts`, `volume-dispersion-iridescence-specular.test.ts`),
  `tests/acceptance/1729/helpers.ts`, `tests/acceptance/1984-redraft-a/gltf.ts` (the glTF Validator, used once by hand
  on the fixture) and their lane files. Their helpers are imported read only.

## Criteria to tests

| AC | ID | Criterion | Test (`decode-by-role.test.ts`) | Planted |
|---|---|---|---|---|
| 17 | `#435.e2fa10f4` | Lobe textures decode by role: thickness, iridescence thickness, roughness, anisotropy and specular strength as linear data, sheen color and specular color from sRGB. A planted importer that decodes thickness from sRGB fails on AttenuationTest, naming the texture | `AC17 #435.e2fa10f4 iridescence thickness, roughness, anisotropy and specular strength textures decode as linear data and sheen color and specular color textures from sRGB: …` and `AC17 #435.e2fa10f4 AttenuationTest's thickness texture decodes as linear data, …; the planted thickness_from_srgb fails, naming the texture` | `thickness_from_srgb` |

The ID is the first 8 hex digits of SHA-256 of the checkbox text, trimmed, whitespace collapsed, the leading `- [ ] `
dropped.

Test 1, every role but thickness, on a fixture the suite writes: a .glb of 21 spheres in seven rows, one row per role
(iridescence thickness, clearcoat roughness, sheen roughness, anisotropy, specular strength, sheen color, specular
color). Each row holds a sphere whose material reads a uniform 16 px PNG in that role, a sphere with no texture whose
factor is the texel decoded the role's way, and one whose factor is the texel decoded the other way. Drawn orthographic
from +Z, the spheres 200 px apart, black base color, under one sun and a dark sky, tone map none, the linear target
read. Per role: every channel value at or over 0.02, 2 px inside both spheres, of the textured sphere equals its
same-offset pixel on the right-decode sphere within 2%, with at least 200 compared; the right- and wrong-decode
spheres differ by over 2% on at least 50 values and a tenth of those compared, else the drawing can't show that
texture's decode and the test fails saying so; and each texture's `receipt.maps` row (by the SHA-256 of the image's
bytes) is held in an sRGB format (`…-srgb`) for sheen color and specular color and in a linear one for the rest.
Failures name the material, the texture's input (`<extension>/<key>`), its image index and its SHA-256.

Test 2, thickness, on AttenuationTest: drawn in #428's view of it (orthographic, 80 px per m, an unlit white backdrop
between the blocks and the sample's grid, no light). Row R3's blocks take their thickness from the thickness texture
(G 32, 64, 128, 191 and 255 under factor 2, uniform over each front face's UV rectangle and a texel around it); row
R2's blocks, the same shapes 3 m (240 px) above, take 0.25, 0.5, 1, 1.5 and 2 from `thicknessFactor`. Every channel
value at or over 0.02, 2 px inside an R3 block, equals the pixel 240 px above it on the R2 block of its column within
2% (the texels' 8-bit rounding moves it at most 0.9%), with at least 50 compared per column; R2's thinnest block must
read over twice as red as its thickest, else the drawing can't show thickness; and the texture's `receipt.maps` row is
in a linear format. Decoded from sRGB the four lower texels give thicknesses of 0.03, 0.10, 0.43 and 1.04 m in place of
0.25, 0.5, 1 and 1.5, 66% to 270% off in red: `--planted thickness_from_srgb` must fail, a failure naming
`KHR_materials_volume/thicknessTexture` and the image's SHA-256.

Wrong programs each test fails: the base (lobe textures listed in `dropped` and not drawn, so each textured sphere and
each R3 block draws as its factor alone); a role decoded in the other space; a texture held in a format of the wrong
space; the planted `thickness_from_srgb`.

## Samples and fixtures

- AttenuationTest, `Models/AttenuationTest/glTF-Binary/AttenuationTest.glb` at glTF-Sample-Assets `edc7c9e67c`,
  SHA-256 `7ca161b7f8a9e4b2ac1f7f75816b5848bb31f3b4c226c4cb731b487c8809b756`, 57,532 B, CC BY 4.0, fetched by hash on
  first use into `~/.cache/deepbuild-acceptance/khronos/` through #428's `khronos()` (which also checks it's never
  committed). Its three PNGs (512², 256², 256²) take 2.1 MB decoded at 4 B a texel × 4/3, far under the 64 MB cap.
- The role fixture, written by `writeRoleFixture` into the test's temp folder: seven 16 px PNGs (9.6 kB decoded).
  It validates with the Khronos glTF Validator 2.0.0-dev.3.10 with no errors.

## How to run

```
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 CARGO_TARGET_DIR=$PWD/target \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/435/materials-redraft-ac17 \
  --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
```

macOS with Metal only; elsewhere each test reads INCONCLUSIVE. The first run needs the network for AttenuationTest;
without it test 2 reads BLOCKED. BASE-FAILURE.txt records the base run: no grant came within its 60 minutes, so it is
not run (INCONCLUSIVE), with the failures expected there.

## Surfaces this folder invented (beyond the brief)

- `view3d` with `receipt: true` lists an imported glTF's images in `receipt.maps`, each row's `sha256` the SHA-256 of
  the image's own bytes as the file stores them (the brief names the rows' fields, not what an embedded image is
  hashed as).
- Only the color space of `receipt.maps[].format` is read (`-srgb` or not), not the block format: the design decodes a
  PNG map to RGBA8 where the brief names BC formats, and either holds the role's space.
- An imported node draws under the pick ID `asset#<node name>` in the ID target, as #428's suite reads it.
