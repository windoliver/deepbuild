# Acceptance tests for #6284: a final's glass color, patterns and brushed highlights

Written blind from the issue, #2773, the design sections it links and the base commit `3b750c9abc`, before any implementation existed.

## How to run

```
node scripts/throttle.mjs test --wait 60 -- npx vitest run tests/acceptance/6284/ac1-glass-color.test.ts
```

Run one file at a time, on macOS with ray queries. Each file builds `deep-gpu` with the test seam through `scripts/lease` and calls it as #2773's helpers do. An adapter that grants no `ray_query` reads BLOCKED, a build without a grant reads INCONCLUSIVE. `ac5-same-as-base.test.ts` also exports the merge base into `target/acceptance-6284-base/<commit>` and builds it there.

## What each file proves

AC1 to AC3 read the scene-referred `linear` target of a look with no tone map and an exposure of scale 1. A final has 64 samples a pixel. The sky is black in AC1 to AC3, and the sun of AC2 and AC3 has no angle, so its light is not sampled at random.

| Criterion | File | What is read, and why the numbers hold |
| --- | --- | --- |
| AC1 `#6284.cea8a61f` | `ac1-glass-color` | The mean color of `red_pane` before a wall that glows with radiance 1, at roughness 0 and 0.5. Real time lets through 1 less the reflectance r of one surface and takes the base color once: 0.983, 0.098, 0.098 at ior 1.3. A final crosses two surfaces, (1 - r) / (1 + r) = 0.967, so each channel is 1.7% under, and 1.5% at roughness 0.5. Counting the color again on each inner reflection gives 0.0966 in green, also inside. The issue names no ior: 1.5 would spend 3.9% to 4.3% of the 5% on that second surface. The mean's noise is about 0.04%. |
| AC2 `#6284.dae4ec2e` | `ac2-stone-courses` | The means of 8 × 8 blocks of 64 px, in each channel, on `stone_wall`: 2.5 mm a pixel, so a joint is 4.8 px wide. The wall is matte and the sun shines straight at it. Real time reads the pattern at a pixel's center and a final over its area: the design's pattern in f64 puts the two block means at most 0.7% apart. The blocks span 0.73 to 1.09 of the base color, so on a flat wall of any one tone at least 51 of the 64 are over 5% off. |
| AC3 `#6284.7ace76a3` | `ac3-brushed-highlight` | The highlight on `brushed_ball` is every pixel over 0.8 of the brightest, weighted by how far it is over. Its axes come from the second moments. At roughness 0.2 on a ball of 400 px radius the closed form gives 88 × 2.7 px at 51.5°, a ratio of 33. Reading a pixel at 64 random points in place of its center moves the ratio by 0.1%, and the light a rough metal gets back from many bounces by 2.0%. At roughness 0.5 that light would move it by 25%, so the test would judge that part and not the stretch. A round highlight's ratio is 1. |
| AC4 `#6284.2ff6cb8a` | `ac4-stretched-lobe` | #178's own test on the `specular` lobe with anisotropy 0.9 turned 30°: roughness 0.05, 0.3 and 1 by view 0°, 45° and 80°, a million draws each, Pearson χ² on 32 × 64 cells at p ≥ 0.01 / 54, and the mean of f·cos / pdf within 4 standard errors and 1e-5 of the f64 quadrature of f·cos. The quadrature quarters a cell where #178's halves it along its longer arc: halves miss a lobe 324 times as long as it is wide, and give a mass of 1.19 where 0.631 is right. The second test is the wrong program: stretched draws judged by the round lobe's pdf. |
| AC5 `#6284.a795d54e` | `ac5-same-as-base` | The frame hashes of three finals by this build and by the merge base's own: a stage with a diffuse floor, metal, coat and sheen under a sun and a sky, and #2773's mapped floor and operator grid. None holds glass, a pattern or anisotropy. The issue names no planted final here, so the test uses one the base has. |

## Assumed surfaces

The issue asks for planted finals and names none. Each is `deep-gpu run --planted <name>`:

- `final_glass_ignores_base_color`: in a final, light that passes through a glass part is not multiplied by the part's base color.
- `final_without_pattern`: in a final, a part's `pattern` is not read at a hit, so the part keeps its one base color.
- `final_round_highlight`: in a final, a part's `anisotropy` is taken as strength 0.

One call field:

- `anisotropy: {strength, rotation}` in a `final_lobe` call of lobe `specular`, in `draw` and in `eval`: the material's own field, with `rotation` in degrees. Unturned, the tangent is +X and the bitangent +Y, with the normal +Z and the view in the XZ plane. Without the field the lobe is round, as at the base.

The rest is the base's own: `view3d` calls, `final_lobe`, `receipt.final.frame_hashes` and the planted `specular_without_ms_compensation`.

## What never ran

No test in this folder ever ran, at the base or anywhere else. The base's prebuilt `deep-gpu` had not appeared when the suite was committed, so no fixture document went through a real-time call or a final either.

Checked without the renderer:

- `tsc -p tests/acceptance/6284/tsconfig.json` is clean, and `alone-lint`, `repo-rules` and `public-text` name no file of this suite.
- AC1's numbers come from a walk of two million paths through the slab, AC2's from the design's pattern, and AC3's from the lobe's closed form on a sphere, all in f64.
- AC4's method ran on an f64 model of the stretched lobe, without its many-bounce part. All nine cases pass, the quadrature is within 1.2e-6 of an albedo taken over half vectors, and the wrong program gives p = 0 at all three views.

Expected at the base: AC1 to AC3 fail by their readings and their planted finals by an unknown name. AC4's first test passes there, because the base ignores the field and its round lobe is sound, and its second fails. AC5 passes.
