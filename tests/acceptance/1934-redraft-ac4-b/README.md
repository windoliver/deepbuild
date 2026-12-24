# Blind redraft B of #1934's AC4: the final dims emission under a coat as raster does

Written from issue #1934, the two design sections it links (Material, Path-traced finals) and the base commit `8cc4bb8877`. No implementation, other draft, branch or pull request was opened.

## How to run

```
node scripts/throttle.mjs test --wait 60 -- npx vitest run tests/acceptance/1934-redraft-ac4-b/ac4-final-agrees.test.ts
```

It needs macOS with ray queries. It builds `deep-gpu` with the test seam through `scripts/lease`, as #2773's helpers do. An adapter that grants no `ray_query` reads BLOCKED, a build without a grant reads INCONCLUSIVE.

## Fixture

`glowing-plates.ts` draws `coated_plate` (`coat: 1`) beside `bare_plate` (`coat: 0`): each 1 m across, 2 mm thick, base color black, `emission: [1, 1, 1]`, under a black sky with no light. An orthographic camera shows 2.4 m on 512 px. Both plates turn by 0°, 60° or 80° about the axis they stand side by side on, so they stay in one plane and neither lights the other's face. Each angle is its own document.

A reading is the mean of the `linear` target, before the tone map, over a plate's region: the pixels the raster frame's ID pass gives to the plate, less 2 px at its edges. At 80° the plate is 37 px high and its 2 mm side adds 0.4 px, so the 2 px keep the side and the filtered edge out and leave about 6,900 px. The final is read on the same pixels.

## What each test asserts

| Test | Asserts | Why it holds for a right program |
| --- | --- | --- |
| The final agrees | At 0°, 60° and 80°, at 512² and 4,096 samples, the final's plate is within 1% of raster's. Raster's plate is within 1% of 0.960, 0.930 and 0.590 of its bare twin | 1 − (0.04 + 0.96 × (1 − cos θ)⁵) is 0.96000, 0.93000 and 0.59009. Every point of the plate has one normal and one view direction, and nothing else sends light, so each sample carries the same value. The targets hold half floats, which puts the two paths at most 0.09% apart |
| The planted twin | Under `--planted final_emission_outside_coat`, at 80°, raster keeps 0.590, the check fails naming the path-traced final, and the final reads 1.69 × raster within 1% | The planted final reads 1, and 1 ÷ 0.59009 is 1.6947: 1.6940 to 1.6954 in half floats |

The raster half of the first test is there because agreement alone proves nothing: at the base both paths leave emission undimmed and agree at 1. With it the base fails, naming the raster frame at each angle. A program that dims raster alone fails too, 4.2%, 7.5% and 69% over, naming the final. A region with no pixels has no mean and fails.

## Assumed surfaces

- `deep-gpu run --planted final_emission_outside_coat`: the path tracer adds a surface's emission outside its coat, and raster keeps the issue's rule. The base doesn't know the name.
- The rest is the base's own, through #2773's and #178's helpers: `view3d` with `export: {frames: 'path_traced', path: {samples}}`, the `linear` and `ids` targets, `material@1`, `mark.box@1` and the orthographic `camera@1`.

## What ran

Nothing ran on the GPU, so no document has gone through the renderer yet. `tsc -p tests/acceptance/1934-redraft-ac4-b/tsconfig.json` is clean. The test's own reading and judging functions ran on frames made by the closed form in half floats: the right pair passes, and the planted final, the base and a program that dims the final alone each fail as said above.
