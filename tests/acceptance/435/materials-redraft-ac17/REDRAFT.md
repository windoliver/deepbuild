# Blind redraft of #435's AC17 test

This is a blind redraft of the acceptance test for one criterion of windoliver/deepbuild#435, AC17 `#435.e2fa10f4`,
written by a fresh run of the acceptance-test job (technical design: Dogfooding) from the issue, the design and the
base commit `f982cff48a` only. No implementation of #435, no later commit, branch, stash or pull request, and no other
folder under `tests/acceptance/435/` was opened.

> Lobe textures decode by role: thickness, iridescence thickness, roughness, anisotropy and specular strength as
> linear data, sheen color and specular color from sRGB. A planted importer that decodes thickness from sRGB fails on
> AttenuationTest, naming the texture

## What was read

The issue (body, comment, criteria); `node scripts/design-section.mjs --issue 435`; Material, Material: texture maps
(whole, its Cost line included) and Asset: meshes in `docs/canvas-primitives.md`; the job brief and its surface
contract; AGENTS.md. For surfaces only: #423's, #428's, #1729's and #1984-redraft-a's helpers, #423's encoding and
KTX2 tests and #428's volume test. README.md lists the files.

## Choices, and the design text behind each

1. **A role's decode is read by drawing, against a factor twin.** Material: texture maps: "Base color and emission
   decode from sRGB and every other map as stored … as glTF requires", and the issue's scope makes each lobe texture
   "a generated material operator that writes that lobe". A texel decoded the right way must then shade exactly as
   the factor it decodes to. Each texture is held to a sphere whose factor is that decoded value, and to a control
   sphere at the other decode, so the test proves in its own run that a wrong-space decode would show; #423's AC4
   (TextureEncodingTest) reads its metallic-roughness decode the same way, by comparing like with like.
2. **Every role but thickness on a hand-written fixture.** The criterion names no sample for its first sentence, and
   the samples that carry these textures don't fit: AnisotropyBarnLamp's four 2,048 px PNGs take 89.5 MB decoded
   ("w × h × 4 B × 1.33 per decoded map … within the document's 64 MB decoded-image cap"), over the cap, so a program
   built to the design refuses it and it can't show any role's decode; IridescenceLamp's three take 67,108,860 B, 4 B
   under 64 MiB and over 64 MB, too close to the cap to count on; SheenChair carries no sheen texture and
   AnisotropyStrengthTest no anisotropy texture. The fixture's seven 16 px PNGs take 9.6 kB. "Roughness" is read as
   the lobe roughness textures the scope lists ("clearcoat roughness", "sheen … roughness"); anisotropy's texture
   holds its direction in R and G and its strength in B, and R = 255 decodes to 1 either way, so its twins differ in
   direction and strength only by the G and B decode.
3. **Thickness on AttenuationTest, R3 against R2.** The criterion names it for the planted importer. The sample is
   built so its R3 row, whose thickness comes from the texture (`thicknessFactor` 2 × G), matches its R2 row, whose
   blocks of the same shapes carry 0.25 to 2 in `thicknessFactor`. Its maps take 2.1 MB decoded, under the cap. It is
   drawn in #428's view (orthographic, a white unlit backdrop, no light), where each front face's transmitted point
   lies straight behind it on a flat white copy, so R3 and R2 differ only by where their thickness comes from
   (Material: "Absorption multiplies that light by attenuation's color raised to the path's length ÷ distance").
   "Naming the texture": a failure names `KHR_materials_volume/thicknessTexture`, the brief's `input` for it, and the
   image's SHA-256.
4. **The format's color space from the receipt.** Material: texture maps: "The format follows the map's role, never
   the file's tag … The receipt names each map's format." The brief lists lobe textures in `receipt.maps`. Only the
   `-srgb` suffix is read, since the design decodes a PNG map to RGBA8 where the brief names BC formats; either holds
   the role's space.
5. **Tolerances.** 2% per channel value at or over 0.02, 2 px inside each part: identical materials draw identically,
   and AttenuationTest's 8-bit texels move R3 at most 0.9% from R2. A wrong decode moves the textured part tens of
   percent where its lobe shows.
6. **Only the planted program the criterion names**, `thickness_from_srgb`, on test 2. Test 1's wrong programs are
   shown by its control spheres and by the base.
7. **No CPU reference.** AC16 holds the six samples to a CPU reference; this criterion is about the decode, which a
   comparison of a texture with its own factor reads without a model of the lobe.
