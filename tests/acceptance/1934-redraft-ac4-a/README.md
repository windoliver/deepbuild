# #1934 AC4: the final agrees with raster on a glow under a coat

Written blind from issue #1934, the two design sections it links (Material, Path-traced finals) and the base commit `8cc4bb8877` only. No program that follows the new rule was read or run. The implementing agent doesn't edit these files (AGENTS.md, Proof).

## Criterion

| AC | ID | Test | Twin |
| --- | --- | --- | --- |
| AC4 | `#1934.3a096386` | `ac4-final-agrees.test.ts` | `final_emission_outside_coat` |

1. The first test draws the plate at 0°, 60° and 80° in raster and as a 512 × 512 final of 4,096 samples. The final's region mean must be within 1% of raster's at each angle, and raster's must be 0.960, 0.930 and 0.590 of the uncoated twin's within 1%.
2. The second test runs the planted tracer at 80° through the same comparison. It must fail with a line that starts `the path-traced final at 80°`, and the final must read 1.69 × raster within 2%.

## How to run

```
node scripts/throttle.mjs test --wait 60 -- npx vitest run tests/acceptance/1934-redraft-ac4-a/ac4-final-agrees.test.ts
```

Run it alone, on macOS with ray queries. It builds `deep-gpu` with the test seam through `scripts/lease`. An adapter that grants no `ray_query` reads BLOCKED, a build without a grant reads INCONCLUSIVE.

## Fixture

`coated_plate` (`coat: 1`) and `uncoated_twin` (`coat: 0`) are boxes of 1 m × 1 m × 2 mm with `emission: [1, 1, 1]` and a black base color. Every other field keeps its default. The sky is black, there is no light, and an orthographic camera 2.4 m wide looks down −Z. Both plates turn about X, the axis they stand along, so their front faces stay in one plane and neither lights the other. Each angle is a document of its own.

A region is every pixel whose four neighbors 3 px away on the diagonals carry the part's ID in raster's `ids` target. At 80° that leaves 6,656 pixels of the plate, and at every angle none of them comes within a pixel of the front face's edge. The mean is taken over red, green and blue of the `linear` target, before the tone map. Raster and the final are read over the same pixels.

## Why the numbers hold

- An orthographic view of a flat plate has one n·v, so every pixel of a region should read 1 − F: 0.9600, 0.9300 and 0.5901.
- The plate's black base, the black sky and the shared plane leave no light to reflect. A path's first hit brings all of its light, and a right final has no noise. Only the target's half floats are left, a step of 0.08% at 0.59, so 1% leaves room for any right program.
- Raster is held to the issue's own numbers because the base leaves emission undimmed on both paths. The two agree there, and agreement alone would pass a program that dims neither.
- The planted final reads 1 where raster reads 0.590: 1.695 × raster, so it is 69% off where 1% is allowed. AC1 lets raster stray 1% from 0.590, which puts the ratio between 1.678 and 1.712. 1.69 within 2% is 1.656 to 1.724, so it holds for every right raster, and fails a planted program that changes raster too or does nothing.

## Assumed surfaces

- `deep-gpu run --planted final_emission_outside_coat`: the path tracer adds a surface's emission outside its coat, as at the base, and raster keeps the issue's rule. The issue asks for the planted tracer and names none. `Planted` in #2773's helpers doesn't hold the name, so the test casts it.
- The rest is the base's own: `view3d` calls, their `linear` and `ids` targets and their path-traced export, through #2773's and #178's helpers.

## What never ran

No test here ran, at the base or anywhere else. Checked without the renderer: `tsc -p tests/acceptance/1934-redraft-ac4-a/tsconfig.json` is clean, and the region's pixel counts and the ratios above come from a small script over the fixture's geometry.

Expected at the base: the first test fails on raster's three readings, 1.000 of the twin at every angle, while the final agrees with raster. The second fails on an unknown planted name.
