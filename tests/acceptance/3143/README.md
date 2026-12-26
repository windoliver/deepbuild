# Acceptance tests for #3143: a final's refraction stretches as its reflection does

Written blind from the issue, the design sections it links and the base commit `d1986341d0`, before any implementation was seen. `tests/acceptance/2215/` holds earlier tests of the same behavior under #2215's criterion IDs.

## How to run

```
node scripts/throttle.mjs test --wait 60 -- npx vitest run tests/acceptance/3143/ac1-stretch.test.ts
```

Run one file at a time, on macOS with ray queries. Each file builds `deep-gpu` with the test seam through `scripts/lease` and calls it as #2773's helpers do. An adapter that grants no `ray_query` reads BLOCKED, a build without a grant reads INCONCLUSIVE. AC4 also exports the merge base into `target/acceptance-3143-base/<commit>` and builds it there, into that tree's own target folder.

## The fixture

The issue's: a pane 1 m across with `transmission: 1`, `roughness: 0.3` and `ior: 1.5`, a glowing disk 0.05 m in radius with its face 2 m behind the pane's center, an orthographic camera 2 m in front, a black sky and no light. The pane fills a 512 × 512 px frame, so 512 px are 1 m. In both panes uv0's u runs along the frame's x and v up the frame.

The issue says "a flat pane" and not how it is built. A final knows two kinds of glass (ADR 0132), and a brushed pane can be either:

- `thin_wall`: a flat `surface@1`, open, one lobe that stands for both faces.
- `slab`: a `slab@1` 2 mm thick, where a path crosses two rough faces.

A reading is a glow's second moments about its centroid, over every pixel, in the luminance of the `linear` target. The long axis is the major axis of those moments.

Every final here passes `match: {iou: 0, exposure: 100}`, the Export's own field, through #2773's `finalCall`. `final.match` holds a final's mean log luminance to the real-time frame's, within 0.33 EV by default. A small glow on black, which the two paths blur differently, can't be held to that, and the spreads alone judge it here. #1392's and #1394's suites open the same limits.

The finals of `tests/acceptance/2215/` pass no `match`, so the default applies to them. The job that coordinates this issue reported that programs built from main refuse this fixture at strength 0 under the default, with `final.match` at 1.45 EV. Those tests read that refusal as BLOCKED. This was not measured here.

## What each file proves

The numbers come from an f64 model of the fixture: paths walked through the design's lobe, a GGX lobe with alpha 0.09 across and 0.09 + 0.91 × 0.5² = 0.3175 along, with Smith's height-correlated masking and Fresnel's equations. The thin wall narrows both widths by (ior - 1) ÷ √2, ADR 0132's rule. Two samplers, one of visible normals and one of all normals, agree to 0.002 in the slab's ratio.

| Criterion | File | What is read, and why the numbers hold |
| --- | --- | --- |
| AC1 `#3143.021cca23` | `ac1-stretch` | The glow through `thin_wall`. The model gives 123.3 × 61.1 px at strength 0.5, a ratio of 2.018, and 1.000 at strength 0. About 5 million of the 1.07 billion paths reach the disk, so the ratio's noise is under 0.1%. |
| AC2 `#3143.2c2aa19d` | `ac2-rotation` | The glow through `slab`: 128 × 68 px at rotation 0 and 68 × 128 px at 90. The pane is square, so the two swap exactly. A lobe that keeps its axis along u is 47% off. |
| AC3 `#3143.74b10a80` | `ac3-reflection-agrees` | Each disk lit alone, since light adds up and nothing passes from one disk to the other. The mirrored disk's face is 2 m in front of the pane, behind the camera's near plane, so it shows only in the pane. The brush is turned 45°. A long axis is one where the two spreads are more than 5% apart, AC1's bound for a round glow. The model puts all four axes at 45.0°, with noise of about 0.2° on the faintest. |
| AC4 `#3143.ddfa3d29` | `ac4-nothing-else-moves` | `receipt.final.frame_hashes` of the corpus below, at 16 samples, by this build and by the merge base's own. The merge base is `git merge-base HEAD origin/main`, found when the test runs. |

AC3's ratios of long to short, by the model at 45°:

| Pane | Refracted glow | Highlight |
| --- | --- | --- |
| `thin_wall` | 139.6 × 57.8 px, 2.42 | 158.3 × 99.1 px, 1.60 |
| `slab` | 145.3 × 64.0 px, 2.27 | 156.7 × 106.6 px, 1.47 |

Why 45° and not the fixture's 0°: a square pane cuts a wide glow off at its edges, which pulls an axis at 30° to 32.7° in the refracted glow and 35.7° in the highlight. At 45° the cut is even, so no axis moves. At 0° and 90° the test can't see a slab whose far face turns the brush the other way. At 45° that slab's glow is 117 × 114 px, with no long axis, and fails.

AC3's refraction-only tracer is judged on `thin_wall`. A slab's highlight also holds light that went in, came back off the far face and went out again. Refracted twice through a stretched lobe, it is stretched even where the reflection is round: 1.047 in the model, too near the bound of 1.05.

## The 2x of AC1 can't be read on a slab

A right program reads 1.88 there, not 2. The model gives 128.1 × 68.1 px through a slab 1 m across, 1.882 and 1.883 by the two samplers. Two rough faces spread the glow wider than the pane, and the pane's edge cuts more off along u than along v: through a slab 40 m across the ratio is 2.45. A round slab 1 m across reads 1.95. So no program that follows the design passes a slab at 2x, and AC1 holds the issue's value on the thin wall, where a right program reads 2.018. The value is not changed. The margin there is 0.9%.

`tests/acceptance/2215/ac1-stretch.test.ts` reads the 2x on a slab 2 mm thick, and its `ac3-reflection.test.ts` judges the refraction-only tracer on that slab at 0°. By this model the first fails for a right program, and the second is near its bound.

## The corpus of AC4

No document has both features on one material.

| Document | What it is |
| --- | --- |
| `castle`, `storybook_castle`, `surfaces`, `oracle_emissive_blocker`, `oracle_metal_rough_grid`, `bare_glow_gallery`, `lacquered_glow_gallery` | #1934's corpus, each as a final. None has glass or a brushed material. |
| `frosted_slab`, `frosted_thin_wall` | This fixture's two panes at strength 0: glass alone |
| `brushed_ball` | #6284's ball at strength 0.9: a brushed material alone |
| `frosted_pane_before_brushed_metal` | Frosted glass and brushed metal in one frame, on two materials |

## Assumed surfaces

The four planted finals are the ones #2215's suite names, each `deep-gpu run --planted <name>`:

- `final_refracts_round` (AC1): a final refracts through the round lobe, on a thin wall and in a slab. Its reflection keeps the rule.
- `final_ignores_rotation` (AC2): a final's stretched lobes lie along uv0's u whatever `anisotropy.rotation` says.
- `final_stretches_refraction_only` (AC3): a final's refracted lobe is stretched and its reflected lobe is round.
- `final_stretches_reflection_only` (AC3): the reflected lobe is stretched and the refracted one is round. It fails AC1's reading.

AC4 names no planted final. Its test uses `final_round_highlight`, which the base has. The rest is the base's own: `view3d` calls with `export: {frames: path_traced}`, the `linear` target and the receipt's `final.frame_hashes`.

## What never ran

No test in this folder ever ran, at the base or anywhere else. One run of AC1 to AC3 was asked for at the base under the throttle, and no test grant came within 14 minutes. No fixture document was ever given to the renderer. The merge base was not built.

Checked without the test runner: `tsc -p tests/acceptance/3143/tsconfig.json` is clean, and `alone-lint`, `repo-rules`, `public-text` and `wait-ratchet` name no file of this suite. The readings of the model above are the model's own, not the renderer's.

Expected at the base, which draws glass round: AC1 and AC3 fail by their ratios, AC2 because the turned glow has no long axis, and AC1 to AC3's planted tests by an unknown name. AC4 passes.

## Not covered

The scope also says that a final lists nothing for such a part. The base lists it under `receipt.final.drawn_without.anisotropy`. No criterion asks for the entry to go, so no test reads it. A stretched blur in raster and anisotropy read from a texture are out of the issue's scope.
