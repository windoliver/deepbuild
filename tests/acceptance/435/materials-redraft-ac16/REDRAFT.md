# Blind redraft of #435's AC16 test

A fresh run of the acceptance-test job (technical design: Dogfooding) wrote this folder for one criterion of issue
#435, AC16 `#435.f0f1df8d`, from the issue, the design and the base commit `f982cff48a` only. No implementation of
#435, no later commit, branch, stash or pull request, and no other folder under `tests/acceptance/435/` was read.

## What was read

The issue (body and comment), `AGENTS.md`, the job brief's surface contract, `node scripts/design-section.mjs --issue
435`, and in `docs/canvas-primitives.md`: Material, Material: texture maps (whole, with its Cost line), Asset, Asset:
meshes, Asset: skinned playback, Operator output, Check input: asset kinds. For surfaces only: `tests/acceptance/428/`
(`helpers.ts`, `reference.ts`, imported read only), `428/redraft-ac1/`, `1984-redraft-a/`, `2044/`.

## Choices, and the design text behind each

1. **The probe's `dropped`, empty for each sample.** Scope: anything the import can't hold "is listed per material in
   the probe's `dropped`"; Asset: meshes: `dropped: [{material, input}]`. The brief's `probe` call gives one entry per
   file; a refused entry fails too, since a refused sample didn't import.
2. **Lighting chosen per sample so the reference is exact.** The criterion fixes the samples, the 1% and the 20 pixels,
   not the light. A sun behind an orthographic camera makes the view, the light and the half vector one direction, so
   glTF's and the design's Fresnel forms agree (Material: "Iridescence replaces the specular lobe's Fresnel, by weight,
   with a thin film's … as KHR_materials_iridescence and KHR_materials_specular define them"). Transmission is drawn
   with no light over an unlit white backdrop, so only the transmitted copy is lit (Material: transmission "samples a
   copy of the opaque scene … at a level its roughness sets"). SpecularTest's spheres are black and smooth, so under a
   sun they show nothing a pixel can hold; in the white furnace they reflect specular × F0 × color at normal incidence
   (Material: "`specular_level` at half glTF's specular strength").
3. **Judged materials are those holding the lobe textures.** Material: texture maps lists "a lobe's own thickness,
   iridescence or specular texture"; the issue's scope names clearcoat normal, sheen, transmission, thickness,
   iridescence thickness, specular strength and color, anisotropy. SheenChair holds none (its sheen is factors), so its
   fabric material is judged with its core maps.
4. **Read by role.** Material: texture maps: "Base color and emission decode from sRGB and every other map as stored";
   the issue's AC17 adds sheen color and specular color from sRGB.
5. **Pixels the reference can hold exactly.** Material: texture maps: KTX2 and lobe maps may sit on the device in BC4,
   BC5 or BC7 by role, and every mipmapped texture is filtered along its footprint with up to `filter_taps` taps. So a
   pixel is judged only where every shaded texture is magnified (one tap at level 0) and, for lobe textures, where the
   texels within 2 of the sample point move the reference by under 0.25%, so neither the filter nor a block format can
   move it past the 1%. Core PNG maps decode to RGBA8 ("A PNG or JPEG map decodes to RGBA8") and are read bilinearly,
   as 428's reference reads them.
6. **1% of the reference, with a floor.** Values under 0.02 are held to 1% of 0.02 (2 × 10⁻⁴), as 428's reference
   counts only channels at or above 0.02; here they are held rather than skipped, so a texture that zeroes a lobe
   (a transmission texture's opaque texels) still shows when it is dropped.
7. **20 pixels a sample, in a seeded order, spread across its judged materials.** "at 20 sampled pixels each on one
   machine": the order is a fixed seed over the pixels the `ids` target shows as the asset, so the same program picks
   the same pixels; fewer than 20 judged fails, naming the sample.
8. **The twin names each material with exactly one lobe texture.** The brief's `drops_lobe_texture` drops "each
   material's first lobe texture"; where a material holds one, "first" is unambiguous, so the test requires a failure
   naming that material and that texture. AnisotropyBarnLamp's metal holds two and isn't asserted by name.
9. **The coat over the base.** KHR_materials_clearcoat: the base is weighted by 1 − clearcoat × F and the coat's GGX lobe
   at its roughness and its own normal adds clearcoat × F; with the view and light together, F at the coat normal and
   F at v·h agree. Material says a coat's emission leaves as `(1 − coat × F)`; the reference applies the same weight
   to the base lobes.
10. **Each sample drawn once per test, all six in one `deep-gpu run`.** The criterion asks one result per sample on one
    machine; a frame per sample is the smallest surface.

## What isn't here

The picture, the decoded-image cap, decoding by role on AttenuationTest and the other criteria are other folders'.
