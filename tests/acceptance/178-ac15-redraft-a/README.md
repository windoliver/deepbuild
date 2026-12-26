# #178 criterion 15, blind redraft a: the denoiser's albedo through glass and in a mirror

Written blind from issue #178, the design sections it links (`node scripts/design-section.mjs --issue 178`), its oracle
page (which names no upstream test for this criterion) and the base commit `a98f272d5d` with the acceptance folders on
top (`dff8b63ad0`). No implementation was read. Nobody edits these files; a dispute goes to a further blind redraft.

## The criterion

| AC | ID | Criterion |
| --- | --- | --- |
| 15 | `#178.1c504593` | A clear glass slab and a mirror over a checker floor at 16 samples with `denoise: oidn` keep the checker's edge contrast through and in them within 10% of a 4,096-sample undenoised reference; a planted albedo of 1 at the first delta hit lets the denoiser blur the checker and fails, naming the material |

## Tests and twin

`ac15-checker-glass-mirror.test.ts`:

- **The true final:** the checker scene at 16 samples with `denoise: oidn` holds the checker's edge contrast within 10%
  of the same scene at 4,096 samples with `denoise: none`, over the glass slab and over the mirror.
- **The twin `denoise_albedo_one_at_delta_hit`:** the same 16-sample denoised final under that planted program fails the
  same check, with a failure that names the slab's or the mirror's material and finds the edge contrast below the
  reference's, that is, the checker blurred.

Both tests share one 4,096-sample reference, rendered by the honest program. Each final's `receipt.final` must show the
samples asked and its denoise (`"none"`, or a `tool` starting `oidn@`), so a program that draws the same real-time
frame for both requests can't pass.

## The scene

192 × 144, a perspective camera at (0, 0.55, 0.78) looking at (0, 0.02, −0.08), fov 40°, in the uniform environment of
radiance 1 (the first draft's `uniformHdr`):

- A checker of 27 × 19 tiles of 3 cm: a light base (Lambertian 0.65, `specular_level` 0) with dark tiles (0.35) raised
  1 mm on it, on a grey ground plate.
- `glass_slab`, material `clear_glass` (transmission 1, ior 1.5, roughness 0): 36 × 2 × 44 cm, 3 cm over the checker.
- `mirror`, material `mirror_metal` (base color 1, metallic 1, roughness 0): 26 × 16 cm, upright at the checker's back
  edge, facing the camera, so it shows the checker in front of it.
- `canopy`, a black plate 61 cm over the checker, which the camera looks under: it hides about half the sky from the
  floor, so the floor's light is noisy at 16 samples. A checker that is clean at 16 samples would give a denoiser nothing to blur.

The tiles are about 8 × 5 px. The contrast of 0.35 to 0.65 is low enough that without the floor's albedo a denoiser
can't tell the checker from the noise, and high enough that the reference's own noise adds under about 1% to its edge
contrast.

## The reading

Pixels 3 px or more inside the slab's and the mirror's silhouettes in the reference's object-ID pass (at least 400 of
each). The edge contrast of a region is the root mean square of the luminance difference (Rec. 709 weights on the
`linear` target) between each pixel and its right and lower neighbours inside the region. A blurred edge spreads one
step over more pixel pairs, so it lowers this measure; noise raises it. The denoised final passes when each region's
edge contrast is within 10% of the reference's either way; a failure names the item and its material, the two numbers
and whether the contrast is below or above.

## Surfaces

The first draft's (`tests/acceptance/178/README.md`, "Assumed surfaces"), through its `helpers.ts`:

- A final is a `deep-gpu run` `view3d` call with `class: "export"` and `export: {frames: "path_traced", path: {samples,
  denoise}}`, run with `--ray-verdicts` planting `{"hardware": "yes", "emulated": "no"}`.
- `receipt.final.samples` and `receipt.final.denoise`, the design's receipt fields.
- Targets `linear` (the traced light, denoised under `denoise: oidn`, before anything drawn after lighting, f32 RGBA)
  and `ids` (the object-ID pass with its `picks`).
- The planted program `denoise_albedo_one_at_delta_hit` through `deep-gpu run --planted`, as named in the first draft's
  `twins.json`.

## Not a pass

Off macOS the test reads `BLOCKED:`; on an adapter without `ray_query`, `BLOCKED:`; with no build grant,
`INCONCLUSIVE:`. A final that is refused, failed or blocked fails the test with its reply.

## Run

```sh
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/178-ac15-redraft-a \
  --testTimeout=600000 --hookTimeout=7200000
```

`lane.json` runs the folder alone: it shares the GPU.
