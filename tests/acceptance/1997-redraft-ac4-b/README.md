# Acceptance tests for #1997, AC4 (`#1997.027a3102`), redraft b

A blind redraft of two parts of AC4: "a shadow-casting light whose direction has zero length at one t is refused at
check, naming the light and the time", and "a planted unguarded normalize in the shadow fit puts a non-finite value in
the matrix for one of those lights and fails, naming the light". It was written from issue #1997, the design sections
`node scripts/design-section.mjs --issue 1997` prints, AGENTS.md and base `762da65bf`. No implementation was seen. The
implementing agent doesn't edit these files.

## Tests

| File | Test | Surface | What it reads |
|---|---|---|---|
| `zero_direction_check.rs` | `a_shadow_casting_sun_whose_direction_has_zero_length_at_one_t_is_refused_at_check_naming_the_sun_and_the_time` | `deep_canvas::document::check_in`, with text, look, motion and scene3d sealed in `Registry::new(BuildSet::Full)` | `ok` is false, and one error names the light (`sun` in `ids`, or a path under `items/sun`) and the time 1.25 s |
| `zero_direction_check.rs` | `the_same_sun_kept_at_half_scale_at_that_t_checks_clean` | the same | the clean twin: the same document with the sun at scale 0.5 at 1.25 s checks `ok` with no error |
| `axis_shadow_fit.rs` | `suns_shining_straight_down_and_along_each_world_axis_each_fit_a_finite_shadow_matrix` | `deep_scene3d_render::shadow::{light_clip, cascades}` over a scene from `deep_canvas_scene3d::scene::evaluate` | every entry of the fitted matrix and of every cascade's clip is finite. A failure names each light, e.g. `sun-straight-down` |
| `axis_shadow_fit.rs` | `spots_shining_straight_down_and_along_each_world_axis_each_fit_a_finite_shadow_matrix` | `deep_scene3d_render::shadow::local_map` on `deep_canvas_scene3d::light::light` spots | every face's clip is finite. A failure names each light |

## Readings chosen

- **The zero-length direction.** A channel keys `items/sun/at/scale` from `[1,1,1]` at 0 s to `[1,1,0]` at 1.25 s and
  back. The sun shines along its local −Z, so at 1.25 s that axis is scaled by an exact 0. Evaluating at
  882 000 000 flicks reads the sun's `toward` and `dir` as exactly `[0,0,0]`, with no trigonometric residue (probed
  at base; the probe is not kept). At 0 s and 1 s they are unit length.
- **Naming the time.** The issue's JSON (`Issue::to_json`) is searched for one of the forms `1.25s`, `1.25 s`,
  `882000000` (flicks), `1250ms`, `1250 ms`, `t = 1.25`, `t=1.25`, or `frame 75` at the document's default 60 fps.
  The issue names no form, so any of these counts.
- **Axis lights.** Straight down, and along +X, −X, +Y, −Y (the same as down and up), +Z and −Z. Suns go through
  `light_clip` with ground 0 and through `cascades` with default settings, a 2048 map and snapping on. Spots go
  through `local_map`. A `mark.box@1` raised to y = 1 under a perspective camera is the caster.

## Twin

`twins/helper-meets-zero/lines.json` edits the base's `crates/deep-scene3d-render/src/shadow.rs` to break one rule.
In `light_clip` and `light_frame`, the helper axis switches at `|l.y| > 1.5` instead of `0.99`, so a sun on the Y axis
crosses `[0,1,0]` with itself. That gives an exact zero, which the unguarded `normalize` divides by. The run below laid
the same two-line edit over the file by hand. After the fix lands, the twin should be the merged `shadow.rs` with its
`normalize` unguarded again and the helper switch gone, and nothing else changed. If its `find` lines no longer match,
the twin reads as stale, never as a pass. `twins.json` maps `#1997.027a3102` to it. The twin fails
`suns_shining_..._finite_shadow_matrix`, naming `sun-straight-down` and `sun-straight-up` (see `BASE-FAILURE.txt`).

## At base

`zero_direction_check.rs` fails its first test, because no check refuses a zero-length light direction: `ok` is
true with no errors. Its clean twin passes. `axis_shadow_fit.rs` passes at base: the base's helper switch keeps every
axis light off an exact zero, so its twin is the only proof that it fails first. The output is in `BASE-FAILURE.txt`.

## Running

Add these entries, then run under a build grant:

`crates/deep-canvas-scene3d/Cargo.toml`:

```toml
[[test]]
name = "acceptance_1997_zero_direction_check"
path = "../../tests/acceptance/1997-redraft-ac4-b/zero_direction_check.rs"
```

`crates/deep-scene3d-render/Cargo.toml`:

```toml
[[test]]
name = "acceptance_1997_axis_shadow_fit"
path = "../../tests/acceptance/1997-redraft-ac4-b/axis_shadow_fit.rs"
```

```sh
node scripts/throttle.mjs build --wait 60 -- cargo test -p deep-canvas-scene3d --test acceptance_1997_zero_direction_check -p deep-scene3d-render --test acceptance_1997_axis_shadow_fit --no-fail-fast
```

Both tests use only crates the two packages already depend on (`deep-canvas`, `deep-canvas-marks`,
`deep-canvas-motion`, `deep-canvas-scene3d`, `serde_json`), so no deps entry is needed.
