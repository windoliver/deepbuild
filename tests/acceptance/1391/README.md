# Acceptance tests for #1391: path-traced finals that stop when clean and sample by importance

Written blind, before any implementation, from issue #1391, the design sections it links and Export: path-traced finals
in `docs/canvas-primitives.md`, ADR 0112, the shipped suites `178/`, `248/` and `1938/` for the harness, and the base
commit `658b8cd641`. No other branch, worktree or PR was read. The implementer never edits these files; a dispute goes to
this job's blind redraft (AGENTS.md, Proof).

## Criteria

IDs are the first 8 hex digits of SHA-256 of each criterion's text, as in #178's suite.

| AC | ID | File | Tests | Planted twin |
| --- | --- | --- | --- | --- |
| 1 | `#1391.f93abba1` | `ac1-paths.test.ts` | the stopped product final traces at least 30% fewer paths under a 1,024 ceiling, and render.noise's measure passes on it and on the fixed final at one threshold | none named |
| 2 | `#1391.05a95111` | `ac2-slit.test.ts` | every 16 × 16 tile lit through the slit is within 1% of the 4,096-sample reference | `stop_on_tile_mean` |
| 3 | `#1391.9c2a442a` | `ac3-furnace-cornell.test.ts` | every furnace pixel at 1 within 1%; every Cornell block within 1% of the f64 CPU path tracer, both with tiles that stopped early | none named |
| 4 | `#1391.62b46b5c` | `ac4-replay.test.ts` | frame 15 alone equals frame 15 of 12 to 17; batches of 16 and 64 give one hash; the samples maps agree too | none named |
| 5 | `#1391.ff817495` | `ac5-lamps.test.ts` | 512 lamps cost at most 1.5× 8 lamps at 1,024 samples, and the mean light is all the lamps' within 1% | none named; the cost judge is fed a frame at 2× |
| 6 | `#1391.ad9e862c` | `ac6-sun.test.ts` | under an HDRI with a 0.5° sun, at least 4× lower variance at 64 samples than BSDF sampling alone and the same mean within 1%, with the sun in a middle row and in a polar one | `sky_pdf_ignores_solid_angle` |
| 7 | `#1391.8c774889` | `ac7-estimate.test.ts` | on a tile straddling a sharp shadow edge at 256 samples the error estimate is within 2× of the true error against 65,536 samples | `halves_by_parity` |

`twins.json` maps each criterion that names a planted program to it.

## Run them

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 30 -- npx vitest run --root tests/acceptance/1391 \
  --testTimeout=600000 --hookTimeout=7200000 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/1391/tsconfig.json
```

Each file builds `deep-gpu` with the test seam through `scripts/lease`. A build with no grant reads `INCONCLUSIVE:`, and a
machine with no ray queries reads `BLOCKED:`. `lane.json` runs the folder alone, since it shares the GPU.
`BASE-FAILURE.txt` holds the run at the base: 11 of 13 tests fail, each for
the missing surface but AC1 (see there). AC5's judge passes, as it calls no binary, and AC6's honest test passes: the base
already samples an HDRI by a luminance table with the power heuristic, so only its planted pdf shows that test can fail.

## Assumed surfaces

The issue and design name `export.path.stop {noise, min, every}` and the receipt's `samples: {min, median, max}`. The rest
is this job's choice, each the nearest extension of the base's `deep-gpu run` `view3d` call.

1. **`receipt.final.samples`** is `{min, median, max}` in samples a pixel, over the tiles of every frame of the call,
   when `path.stop` is given. Without `stop` it stays the number asked for, as #178's suite reads it.
2. **`receipt.final.samples_map`** is a list of SHA-256s, one a frame in the order of `frame_hashes`. Each names
   `<sha>.u32` in the call's `out` folder: one little-endian u32 a tile, the samples each of its pixels holds, tiles
   16 × 16 from the top left, row by row, a cut tile at the right or bottom edge counting as one.
3. **`receipt.final.error_map`** is laid out the same way, `<sha>.f32`: one little-endian f32 a tile, its error estimate
   at its last checkpoint, in natural-log luminance. It estimates the error of the final's own pixels, which hold both
   halves. The raw difference of two halves is on average twice that error: on this
   fixture, two 128-sample finals of the base differ by 2.04× the error of their mean, just past criterion 7's 2×.
4. **A path count** is the sum over tiles of the samples map times the tile's pixels.
5. **`receipt.final.timing.trace`** is the mean seconds a frame that its path job took, beside the base's `timing.match`,
   with no document reading, build or match in it.
6. **`stop.noise`** is compared with a tile's estimate in natural-log luminance. A value too small to reach runs a tile
   to the ceiling, `path.samples`.
7. **Planted programs** are reached only through `deep-gpu run --planted <name>`.

| Name | What it does wrong | Criterion |
| --- | --- | --- |
| `stop_on_tile_mean` | takes a tile's error as the difference of its two halves' mean luminances, not the mean of its pixels' differences | 2 |
| `sky_pdf_ignores_solid_angle` | leaves the row's sin θ out of the sky's pdf | 6 |
| `halves_by_parity` | feeds one sequence's even samples to one half and its odd samples to the other | 7 |

## Fixtures and readings

- **Paths and noise (AC1):** #178's product fixture held still, 320 × 192, frames 0 and 1, `noise` 0.015. render.noise is
  read by the formula of `crates/deep-canvas-loop/src/noise.rs`, not through the check itself, since the base has no call
  that hands a final to it: per item, over pixels whose four neighbours are its own in both frames, half the variance of
  the two pictures' luminance difference. The threshold is `flat_variance_max` 2.5 × 10⁻⁴ for both finals: at the base
  the fixed 1,024 final reads up to 1.24 × 10⁻⁴ (the stage), so the check's own default, (1 ÷ 255)² = 1.54 × 10⁻⁵, fails
  the fixed final itself.
- **The slit (AC2):** a wall seen head-on from inside a slab, lit only by a 0.2 m bulb through an 11 mm slit that shows
  each point about 7% of it; `noise` 0.025, ceiling 4,096. The wall glows at 0.01 so no pixel is black. The scene is
  static; the reference is frame 1 and the tested final frame 0, so their seeds differ.
- **Furnace and Cornell (AC3):** #178's scenes; `noise` 0.0005 under a 2,048 ceiling and 0.03 under 4,096. The furnace's
  ceiling lets each half hold #178's 1,024 samples. `cornell.ts` is #178's f64 path tracer.
- **Replay (AC4):** the product fixture with its camera panning, 160 × 96, ceiling 512, `noise` 0.02.
- **Lamps (AC5):** a matte wall under point lamps 2 m away, 8 or 512, each run twice in the order 8, 512, 512, 8, the
  lower `timing.trace` of each kept. Over the limit on a loaded machine reads `INCONCLUSIVE:`. The expected mean light
  is the sum of every lamp's inverse square with the design's range window, so a frame that drops lamps fails.
- **The sun (AC6):** a 1,440 × 720 HDRI of radiance 0.25 with a 0.5° disc of radiance 30,000. BSDF sampling alone is not
  rendered: on a matte floor it draws by cosine, so its mean and its variance at 64 independent samples are integrals of
  the sky, taken from the renderer's own view of the sun, with whatever its environment map does to it. The mean is read
  at 4,096 samples.
- **The shadow edge (AC7):** a delta bulb casting a tilted grille of sharp edges on a wall that glows at 0.5, so only the
  pixel's own jitter varies. Several edges cross tile (1, 1), so its estimate averages many edge pixels. Tested and
  reference finals share frame 0. The true error is the mean over the tile's pixels of |ln L − ln L of the reference|.
- `match` is widened to `{iou: 0.9, exposure: 20}` wherever real time has no light the final has (AC2, AC3's Cornell box,
  AC5 to AC7), since final.match is #178's criterion and #6188 tracks the Cornell case.
