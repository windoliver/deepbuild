# 0049: Each pixel's occlusion directions are its own

Status: accepted (#2704).

## The pattern

`crates/deep-scene3d-render/src/ao.wgsl`, `pattern`, `visibility`.

Direction i of the sample with index s, at the pixel whose index along the Hilbert curve over the 64 × 64 tile is h, is the R2 point k = s × count + i shifted by h steps of a second lattice:

    u = k × (3242174889, 2447445414) + h × (1779033704, 3144134278) + 2³¹   (mod 2³²)

The first pair is R2's two generators, (0.7548776662, 0.5698402910) in 32-bit fixed point, and the second is the fractional parts of √2 and √3. The top 24 bits of each coordinate are the point in [0, 1)², exact in an f32. Every step is a wrapping 32-bit integer multiply and add, so the index is exact however large it grows. Main took the point h + i of one sequence in f32: the next pixel along the curve tested seven of the same eight directions, and an f32 product of an index up to 65,535 would leave 8 bits of fraction.

No two pixels of a tile share a direction at 8 or 16 samples, or over 16 sub-samples of 16, on a CPU model of the same integer steps (32,768, 65,536 and 1,048,576 distinct points).

## The sample index

`crates/deep-gpu-layer/src/view3d.rs`, `sub_scene`; `Scene::light_sample`; the uniform's `steps.y`.

With `light` in the look's `vary`, the sub-sample's own index is s, so a frame's sub-samples take consecutive runs of the base set and together cover its first N × count points, as the point on a light moves with the sample index. Without `light`, and at one sample a frame, s is 0: the directions are those of every frame before this change, read from nothing but the pixel and the sample's place in its run. No look field is added.

## Why a shifted base set and not a run of the sequence for each pixel

The issue left the way open: a run of the sequence for each pixel (point (s × 4096 + h) × count + i, no shift), or one base set under a per-pixel shift from a second lattice. Both were drawn on the GPU on the reference Mac in one run, on #2516's fixtures and #2704's three patches, with the same binary but for the pattern's two lines. The standard deviation of the per-pixel readings:

| Patch | Setting | Shifted base set (shipped) | Run for each pixel | Main's pattern |
|---|---|---|---|---|
| Floor row 10 cm from the wall | 8, half | 0.0166 | 0.0179 | 0.0543 |
| | 8, full | 0.0172 | 0.0196 | 0.0793 |
| | 16, half | 0.0115 | 0.0138 | 0.0447 |
| | 16, full | 0.0129 | 0.0139 | 0.0622 |
| | 16 per frame with `light`, 8, half | 0.0086 | 0.0104 | 0.0533 (base) |
| Floor row 20 cm from the wall | 8, half | 0.0152 | 0.0147 | 0.0468 |
| | 8, full | 0.0157 | 0.0219 | 0.0409 |
| | 16, half | 0.0089 | 0.0093 | 0.0332 |
| | 16, full | 0.0113 | 0.0083 | 0.0332 |
| | 16 per frame with `light`, 8, half | 0.0062 | 0.0097 | 0.0462 (base) |
| Floor under the slab's middle | 8, half | 0.0108 | 0.0173 | 0.0433 |
| | 8, full | 0.0123 | 0.0196 | 0.0451 |
| | 16, half | 0.0075 | 0.0102 | 0.0401 |
| | 16, full | 0.0088 | 0.0117 | 0.0416 |
| | 16 per frame with `light`, 8, half | 0.0057 | 0.0081 | 0.0432 (base) |

The shifted base set reads lower in 13 of the 15 and its worst reading at 8 samples is 0.0172 against 0.0219, so it is shipped. A run for each pixel reads the 16-sample frame with `light` above 0.01 at the wall's 10 cm row, 0.0104 against the bound. On a CPU model of the pattern and the blur over walls at six turns and four distances and slabs at four heights, the shifted set's worst reading was 0.0198 at 8 samples against 0.0271, and 0.0111 at 16 against 0.0142.

Of the second lattices tried on that model, √2 and √3 read lowest in the worst case. The golden ratio with √2 − 1, R4's later generators and a rank-1 lattice over the tile read higher, the last above main's pattern at the wall, since it steps the shift in one coordinate by 1/4096 along the curve.

The readings above are the suite's own (`tests/acceptance/2704/pattern.test.ts`, `samples.test.ts`); the run for each pixel was drawn by the shipped binary with only those two lines replaced.
