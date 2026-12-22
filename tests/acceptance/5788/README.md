# Acceptance tests for #5788: the status guard moves a pixel near two status colors to the nearest allowed color

Written first and blind, at base commit `b46c5d447e` (origin/main), from issue #5788, the design
(`docs/canvas-primitives.md`: The status-color rule, Status guard; `docs/technical-design.md`) and the base, before
any implementation. The implementing agent does not edit these files (AGENTS.md, Proof); a dispute goes to a blind
redraft of this job (design: Dogfooding).

**Read this first.** Nothing here was built or run by this job: the machine gates every build and test unit through
the coordinator's queue, and the implementing session runs this suite at the base and at its head in its own unit.
The expected values below are derived by hand from the base's `guard_fs` and the design, not copied from a run.

## How to run

From the repo root, on a machine with a GPU wgpu opens (Vulkan here, Metal on macOS):

```sh
node scripts/throttle.mjs test --wait 30 -- cargo test --locked -p deep-scene3d-render --test acceptance_5788_guard
```

## Criterion to tests

IDs are `#5788.` and the first 8 hex of SHA-256 of each criterion's text, trimmed, white space collapsed
(`scripts/proof-change.mjs`, `criterionId`). AC3 (pictures on the PR) is not a test and is not covered here.

| Criterion | ID | Test (`guard.rs`) | Wrong programs it fails on |
|---|---|---|---|
| AC1 `#644426` lands at least `min_distance` from every status color and no more than 0.01 farther from where it started than the nearest allowed color | `#5788.b46fe0ed` | `ac1_the_relief_cut_band_lands_outside_every_status_color_within_a_hundredth_of_the_nearest_allowed_color` | the base (its line steps bounce blocked → inconclusive → stale → blocked until the lighter and grey fallbacks take over: a CPU replay of `guard_fs` in f64 ends at `#808181`, 0.197 from `#644426`, past the bound 0.048295); twins: `ac1_twin_a_guard_that_sends_the_band_to_grey_fails_as_too_far` (`Mode::Grey`, the base's planted guard: lands outside every color but about 0.39 away) and `ac1_twin_a_guard_at_half_the_distance_leaves_the_band_inside_blocked_and_inconclusive` (the line guard at `min_distance / 2`, as `deep-gpu`'s `GuardHalfDistance` plant: the band stays put, 0.071 from `blocked` and 0.078 from `inconclusive`) |
| AC2 a pixel within the distance of a single status color moves exactly as it does today | `#5788.9cb86c0f` | `ac2_a_pixel_clashing_with_one_status_color_moves_along_todays_line_to_todays_codes` | any guard that moves a single-clash pixel other than along the line from that color to the distance; twin: `ac2_twin_a_guard_that_sends_single_clashes_to_grey_fails_on_every_pixel` (`Mode::Grey`: all five pixels fail) |

## The surface and the values

1. **The guard** is `deep_scene3d_render::status::Stage::guard_image` on `Gpu::open(Backend::Gpu)`'s device, with
   `status::Guard { colors, min_distance, mode }`, over a one-row f32 RGBA image of 8-bit sRGB codes / 255, alpha 1.
   The output is read as encoded sRGB f32 and taken to OKLab with `deep_canvas::color::srgb_to_oklab` (f64).
2. **print@1's status map** is read from `packs/print-1.0.0/pack.json`, look `print.relief_cut`, through
   `deep_canvas_marks::look::status_map`: its nine colors in light (the look's themes don't override them, so dark is
   the same) in `STATES` order, each to OKLab as `deep-gpu-layer`'s `guard_of` does, and `min_distance` 0.1, which the
   AC1 test asserts.
3. **AC1's bound.** The nearest allowed color to `#644426` (OKLab 0.41559, 0.02850, 0.05557) is OKLab (0.39395,
   0.01199, 0.02862), about `#524334`, 0.038295 away: the point where the spheres of `blocked`, `inconclusive` and
   `stale` (radius 0.1) meet, in gamut. It was found by listing every candidate nearest point of the region outside all
   nine spheres (each sphere's projection of the pixel, each two spheres' intersection circle's nearest point, each
   three spheres' intersection points), keeping those at least 0.1 from all nine and in the sRGB gamut, and taking the
   nearest; and checked two ways: a dense grid of OKLab points 0.0015 apart within 0.05 of the pixel finds none allowed
   and in gamut nearer than 0.03883, and a search of every 8-bit code within ±45 of the pixel finds `#504230` at
   0.03981 nearest. The issue's `#514335` is 0.0397 away but 0.0996 from a status color, so not quite allowed. The
   test's bound is 0.038295 + 0.01 = 0.048295. "At least `min_distance`" is read with a 1e-5 slack for the f32 pass.
4. **AC2's pixels and today's move.** Five 8-bit pixels, each within 0.1 of exactly one print@1 status color, whose
   single line step lands in gamut and at least 0.15 from every other color, so today's guard moves each once: to
   `s + (p − s)/|p − s| · 0.1 · (1 + 1e-4)` (the base's first step, `retry` 0), and stops. For such a pixel that point is
   also the nearest allowed color (to within the 1e-4 hair), so the rule and today's move agree. The test asserts the
   output is within 2e-5 OKLab of that point (computed in f64 in the test) and rounds to the same 8-bit codes, each
   expected channel lying within 0.05 of a whole code so f32 noise can't flip it:

   | State | Pixel | Distance to it | Today's output |
   |---|---|---|---|
   | pass | `#0c862c` | 0.0568 | `#15942e` |
   | fail | `#d72f1f` | 0.0563 | `#ea380a` |
   | blocked | `#68110a` | 0.0799 | `#62080b` |
   | running | `#124ed6` | 0.0712 | `#1b42e2` |
   | idle | `#787979` | 0.0729 | `#808181` |

## Readings a redraft may revisit

1. **"The nearest allowed color"** is read as the nearest point in OKLab, continuous and in gamut, at least
   `min_distance` from every status color, not the nearest 8-bit code (which is 0.0015 farther here), since
   `guard_image` writes f32.
2. **"Exactly as it does today"** is read through `guard_image`, which runs the f32 path (`quantize` 0); the frame's
   8-bit path (`quantize` 1, which steps 0.002 further on a retry) is not observed directly. The 2e-5 slack admits a
   step to exactly 0.1 instead of today's 0.10001, which moves no 8-bit code of these pixels.
3. **The twins** use the base's own plant (`Mode::Grey`) and a guard built at half the distance; neither is new code.

## Files

- `guard.rs`: the two criteria's tests and their twins. `lane.json`.
