# Blind redraft of #4005 criterion 1 (`#4005.65ff9735`): caustic flux and variance under a glass ball

Written blind. This job read issue #4005's body, the one comment that holds criterion 1's reading (issue comment
8303046669), `AGENTS.md`, `GLOSSARY.md`, the design section `node scripts/design-section.mjs --issue 4005` prints
(Export: path-traced finals in `docs/canvas-primitives.md`, with Material's `caustics` field), and the base commit
`7f753fe732` (main plus the design text of #4005's work, nothing else). At the base it read `crates/deep-gpu-layer/src/finals.rs`
only to find how a final is asked for and where its receipt sits, and `crates/deep-canvas-scene3d/src/descriptions.rs`,
`builders/ball.rs` and `shapes.rs` for which way a sun shines and how a ball and a box are placed, and the shipped suites `4002/`, `4004/`, `4008/`,
`4014/` and `2773/` for the harness and the fixtures' conventions. No implementation, diff, branch, PR, dispute, earlier
draft of this test or run result was seen. The implementer never edits these files.

## The criterion and its reading

> On a glass-sphere-on-diffuse-floor fixture lit by a 0.5-degree sun, integrated caustic flux on the floor at 64
> samples matches a 16,384-sample unbiased reference within 5%, with >= 4x lower variance inside the caustic core than
> 64 unguided samples.

Read as the comment says:

1. **64 unguided samples** are the same scene's final at 64 samples with `path.unbiased: true` and no `path.caustics`,
   on the same seeds as the guided final.
2. **Within 5%** is read on the mean of the 64-sample caustic flux over 8 seeds, 4005 to 4012, against one reference.

Where the comment is silent this job chose, and says so:

- **The guided final** is the unguided one plus `path.caustics: {enabled: true}` (defaults `max_iterations: 8`,
  `max_chain: 2`), so the two differ only by the solver.
- **The reference** is `path: {samples: 16384, unbiased: true}` with no `path.caustics`: the plain path tracer, so a
  bias of the solver cannot hide in it. It is rendered once, at the document seed 40050, outside 4005 to 4012, so it
  shares no sample sequence with the finals it judges.
- **A seed** is the document's `seed`, which the design's per-pixel scramble hashes.
- **Caustic flux** is the light through the glass: the irradiance read on the floor summed over the cells whose centres
  lie within 0.9 of the ball's radius of its axis (the ball's shadow, clear of its 1.7 mm penumbra), times each cell's
  area, in lm, on luminance (0.2126, 0.7152, 0.0722).
- **The caustic core** is those of the cells under the glass whose reference irradiance is at least 2 lx, twice the
  sun's own: where the glass focuses light.
- **Variance inside the core** is each core cell's sample variance across the 8 seeds, averaged over the core's cells.

## Surface, expected values and the wrong program

| | |
| --- | --- |
| Surface | `deep-gpu run --ray-verdicts` (test-seam build), one `view3d` call of class `export` a seed, `export: {frames: "path_traced", path: {…, irradiance: [{item: "floor", face: "+y", grid: [80, 80]}]}}`; the cells named by `receipt.final.irradiance[].cells` |
| Expected | the guided finals' mean caustic flux within 5% of the reference's; over the core, the unguided finals' mean variance at least 4 times the guided finals' |
| Wrong programs it fails on | the merge base (no `path.irradiance`, no `caustics` field: refused or no `final.irradiance`); a final that ignores `path.caustics` (the two variances equal: ratio 1); one that adds the solver's light and keeps the naive path's too (about twice the flux, since either alone carries all of it); one that drops light the solver misses (too dark); one that writes a constant or black core (the guards below) |

Guards, so that nothing missing passes: the reference must bring between 0.4 and 1 times the 0.0314 lm that falls on the
ball under the glass, must focus at least 2 lx in at least 20 cells, the guided finals must bring at least half the
reference's core light, and the unguided finals must vary in the core at all. Every cell must be finite and at least 0.

## Fixture

Metres, right-handed, +Y up, as the design's Units and axes say. A white diffuse floor (`mark.box@1` of `size: [0.4,
0.05, 0.4]`, centred at `[0, -0.025, 0]`, so its +y face is the plane y = 0; base 0.8, roughness 1, no specular), a
`ball@1` of radius 0.1 (uv, 256 segments) centred at `[0, 0.2, 0]` in `material@1 {base_color: white, metallic: 0,
roughness: 0, transmission: 1, ior: 1.5, caustics: true}`, and a `light.sun@1` of 1 lx, `angle: 0.5`, shadow on, under a
black sky with no ambient light. A sun shines along its local −Z (the base's own description of `light.sun@1`); `at.rot`
is in degrees, turned about X, then Y, then Z in fixed axes, so `rot: [-90, 0, 0]` turns −Z onto −Y: the sun shines
straight down, along the ball's vertical axis. The camera sits at `[0.35, 0.45, 0.35]` looking at `[0, 0.05, 0]`. The camera's 32 × 32 picture is not judged; `match` is widened to `{iou: 0.9,
exposure: 20}`, as #4002's suite does, since final.match is not this criterion.

The numbers come from this job's own trace of a ball lens (n = 1.5, R = 0.1, floor 0.1 m below the ball, Fresnel at both
faces, no internal reflections): about 84% of the light on the ball passes, about 81% of that lands under the ball, so
the reference should read near 0.68 × 0.0314 lm. The concentration is about 7.8 within 5 mm of the axis and falls below 2
past about 25 mm, so the core is some 80 cells of 5 mm. Those are estimates for the guards only; the reference is the
expected value.

## Planted twin

None. The design and the base name no `--planted` program for this criterion (the base's planted names for finals are
#4004's `manifold_ignores_ior_ratio` and others unrelated), and a `twins/<name>/lines.json` mutant needs the
implementation's lines, which this job may not see. So there is no `twins.json`. The wrong programs above are what a
reviewer can plant: criterion 4's double-counting integrator should fail the 5% test here as well.

## Run it

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 30 -- npx vitest run --root tests/acceptance/4005-redraft-65ff9735 \
  --testTimeout=7200000 --hookTimeout=7200000 --no-file-parallelism
npx tsc --noEmit -p tests/acceptance/4005-redraft-65ff9735
```

The file builds `deep-gpu` with the test seam through `scripts/lease`; no grant reads `INCONCLUSIVE:`. Off macOS, or on an
adapter with no ray queries, it reads `BLOCKED:`. The two tests share one set of renders: the reference, 8 guided and 8
unguided finals.

## Assumed surfaces

The design names `path.irradiance: [{item, face, grid}]`, the cells as π times the outgoing white-Lambertian radiance in
lx, little-endian f32 RGB, u and v along the face's other two axes in x, y, z order from its lowest corner, row v after
row v − 1, and the receipt's `final.irradiance: [{item, face, grid, cells: sha256}]`. This job assumes, as the base does
for the `linear` target, that the cells are written to `<cells>.f32` in the run's `out` folder, and that the receipt is
the reply's `receipt.final`, as #4002's suite reads it. For the floor's +y face, u runs along x and v along z, from the corner at x = −0.2, z = −0.2; the cells under the glass are those whose centre (x, z) lies within 0.09 m of the ball's axis, x = z = 0.

## Not run

This job ran no build and no test, only `tsc`, which passes. The reading at the base is owed: every test should fail there
because the base knows neither `path.irradiance` nor `material@1`'s `caustics`.
