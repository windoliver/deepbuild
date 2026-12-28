# Blind redraft of #478's AC7: fog in the motion fixture moves without jumps

Written blind from issue #478 (its Scope, Fields, criterion 7 and Proof line), the design sections it links
(`node scripts/design-section.mjs --issue 478`), the first draft's folder `tests/acceptance/478/` as committed in
`496c9ca7f`, and base commit `a7d2b6384`, by a job that never saw an implementation of #478, any other worktree, branch,
stash or pull request. The implementing agent doesn't edit these files (AGENTS.md, Proof). It replaces the first draft's
`ac7-motion.test.ts` for criterion 7; the first draft's other files stand.

## Why a redraft

The first draft's AC7 test was run on an implementation. With the right lookup, each of its 512 pixels stayed within 1
code value of the mean of its neighbouring frames. With `--planted froxel_nearest_cell` (the lookup reads the nearest
cell on all three axes, nothing else changed), the worst was exactly 2 code values: pixel (10, 46), frame 11, series 17,
17, 21, 21, and the eight worst were all 2. The line is "more than 2", so that twin can never fail. The design fixes the
grid (64 slices over 100 m), so the implementer can't change the slice count or the range to fix it.

Why the first fixture couldn't show the jump:

- A slice is 100 ÷ 64 = 1.5625 m deep. The camera moves 1 m, so each pixel's surface depth crosses at most one slice
  edge, and a nearest read steps once per pixel at most.
- The spot is shadowed, so nothing behind the surface scatters. The grid's integrated value just behind the surface
  holds only the in-scatter in front of it. When the nearest read switches slices, it gains or loses the in-scatter of
  about half a slice of fog in front of the surface. That fog has to be lit for the step to show.
- In the first fixture the spot shone along the hall at 1,500 lm, and most sampled rays crossed the beam in mid-air,
  well in front of their black surfaces. Lit fog was rarely within a slice of the surface, and the pixels were dim
  (codes 16 to 50). So a step was about 4 code values, which is 2 from the mean of the neighbouring frames.
- A floor seen from a level camera can't show the step either. Moving 1 m along a nearly level axis barely changes a
  floor pixel's view depth, because the pixel sees new floor 1 m further on. A wall that faces the camera's motion
  does change depth: each of its pixels comes about 1 m closer.

This fixture puts lit fog right in front of a wall that faces the motion, at mid-range codes. It samples only pixels
whose last 1.6 m before that wall runs inside the spot's inner cone, which is more than a full slice.

## Run it

```sh
npm ci --ignore-scripts
export PATH=~/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH CARGO_TARGET_DIR=<a target folder of this tree's own>
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 NO_COLOR=1 node node_modules/vitest/vitest.mjs run --root tests/acceptance/478-redraft-ac7 --no-file-parallelism --testTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/478-redraft-ac7/tsconfig.json
```

The file builds `deep-gpu` through `scripts/lease cargo build --locked --bin deep-gpu` and copies it to a folder named
by the run's process. A later run clears those folders once their runs have ended. Off a reference Mac, the test fails
with a message starting `INCONCLUSIVE:`. The lane is in `lane.json`. Delete
`tests/acceptance/478-redraft-ac7/node_modules` after a run.

## Criterion to test

| ID | File | What it asserts |
|---|---|---|
| AC7 `#478.e62ef25c` | `ac7-motion.test.ts` | On a reference Mac only, the motion fixture's 61 frames are drawn at 60 fps. The test seeds (478) 512 pixels from those whose ray ends on the north wall and runs inside the spot's inner cone for its last 1.6 m, at both ends of the move, and whose final code is between 8 and 247 in every frame and channel. In no frame may a channel's code value differ from the mean of the frames before and after by more than 2. Under `froxel_nearest_cell`, a failure names the worst pixel and its frame |

## Surfaces

These are the first draft's surfaces, which the implementer built: `view3d` with `frames`, `fps`, `capture: "every"`
and `targets: ["final"]`, each frame's `final` PNG named by its SHA-256, the sky's `froxels: {cells, slices, range}`,
and `deep-gpu run --planted froxel_nearest_cell`: every lookup into the grid reads the nearest cell on all three axes.
At the base that planted name is refused (`bad_input`).

## The fixture

The issue names "a hall with one shadowed spot light through uniform fog, with the camera moving 1 m along its view
axis over 60 frames". The hall is the first draft's (#447's geometry: 10 × 4 × 12 m inside, x −5..5, y 0..4, z −6..6,
a window in the south wall), without the partition. The values the issue leaves free were chosen as follows:

- **Surfaces**: every surface is black (`base_color` 0, `roughness` 1, `specular_level` 0). The sky is black, with no
  ambient. So each pixel's color comes from fog alone.
- **Fog**: the sky's uniform fog, `fog: [1, 1, 1]` (albedo 1), `fog_density` 0.08 per m, `fog_curve: exp`, with
  `froxels: {cells: [160, 90], slices: 64, range: 100}`. The sky's `shafts` names the spot with `phase: 0`, as in the
  first draft's hall, so the scattering is isotropic.
- **Spot**: 6,000 lm, shadowed, at (1, 3.7, −3) below the ceiling, rotated (−45, 0, 0), so it shines 45° down toward
  the north wall along (0, −1, −1)/√2. Inner cone 20°, outer 30°, range 12 m. Its axis meets the north wall at
  (1, 0.7, −6).
- **Camera**: 320 × 200, a 50° field across the width. It starts at (−3, 1.7, 3) and looks at (2.2, 1.9, −6), 30° off
  the wall's normal. That angle spreads the wall's view depths over several slices, so whatever depths the grid's slice
  edges sit at, many sampled pixels cross one during the move. A channel moves the position linearly by 1 m along the
  view axis over 1 s, and the frames are 0 to 60 at 60 fps.
- **Look**: `tone_map: none`, exposure EV 0, so linear light × 1/1.2, then sRGB-encoded.

## Readings where the issue leaves a choice

- **"Pixels whose color comes from fog alone"**: with every surface black and no ambient, that is every pixel. The test
  samples from those where the beam meets a surface. A pixel qualifies when its ray ends on the north wall (0.3 m or
  more from the wall's edges), the last 1.6 m of the ray before the wall lies inside the spot's inner cone (0.1 m in from
  its edge and from its range) at frames 0 and 60, and its code is between 8 and 247 in every frame and channel. Pixels
  whose beam ends well before their surface can't show a lookup's step, so they would test nothing. 2,044 pixels meet the
  geometric part.
- **"Seeded"**: the qualifying pixels are shuffled with the seed 478 (the first draft's generator), and the first 512 are
  taken.
- **"Value"**: the final's 8-bit code, per channel.
- **"The mean of the frame before and the frame after"**: (v[k−1] + v[k+1]) ÷ 2, for frames 1 to 59.
- **"More than 2 code values (drafted)"**: the issue's line, unchanged.
- **"The reference Mac"**: `sysctl -n hw.model` must be one of `scripts/benchmark.mjs`'s `references` models. On any
  other machine the test is INCONCLUSIVE. This job ran on a Mac17,10 (M5 Max), which is one.
- **"Naming the worst pixel and its frame"**: the twin's failures must include a line
  `the worst: pixel (x, y) at frame k, …`.

## The expected step, from a CPU single-scattering reference

This job's own reference was run while drafting and isn't part of the test. For 511 of the 2,044 geometric candidates,
at frames 0, 10, …, 60, it integrates along the pixel's ray in 4,000 steps to the north wall:
σ × (1/4π) × E(p) × exp(−σ s) ds. Here σ = 0.08, the phase is isotropic, and E(p) is the spot's illuminance:
(6,000 ÷ 4π) cd ÷ d², times t², where t is the clamped linear ramp from the outer cone's cosine to the inner's, times the
range window (1 − (d²/R²)²)², times exp(−σ d) toward the light. The pixel's code is 255 × sRGB(L ÷ 1.2). The step a
nearest read makes is that code minus the code without the in-scatter of the last half slice (0.78 m of view depth) in
front of the wall. Readings, taking each pixel's smallest step over the frames:

| | Code values |
|---|---|
| The sampled pixels' codes | 96 to 174 |
| Half a slice of lit beam in front of the wall: smallest step | 12.8 |
| Tenth percentile | 13.3 |
| Median | 15.0 |
| Largest | 19.1 |
| The largest change in code per frame from the surface's motion alone (in-scatter per m of view depth × 1/60 m) | 0.32 |

So a nearest-cell read should step by 13 to 19 code values (about 15) where a pixel's surface depth crosses its
switching depth. That puts the twin's worst at about 6 to 9 code values from the mean of its neighbouring frames, well
past the line of 2. A smooth lookup follows the surface at most about 0.3 code values per frame, so its frame-to-frame
curvature, plus rounding to 8 bits, stays under 2. The codes stay at least 73 code values inside the 8 to 247 window, so neither
exposure error nor the implementation's own light-side attenuation is likely to clip them.

## Fixtures

None on disk: the document is made in `helpers.ts`.
