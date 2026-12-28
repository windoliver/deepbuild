# Acceptance tests for #1997, criterion 4 (`#1997.027a3102`): blind redraft

Written from issue #1997, its two design sections (`node scripts/design-section.mjs --issue 1997`), AGENTS.md, and
the repo at base `762da65bf`. The job never saw an implementation, and none existed when it ran. These tests cover two
parts of criterion 4:

1. "A shadow-casting light whose direction has zero length at one t is refused at check, naming the light and the time."
2. "A planted unguarded normalize in the shadow fit puts a non-finite value in the matrix for one of those lights and
   fails, naming the light." This is the twin of "lights that shine straight down and straight along each world axis
   each fit a finite matrix".

The no-non-finite-pixel clause is not drafted here.

## Tests

| File, test | Surface | Checks |
|---|---|---|
| `zero_direction.rs`, `a_shadow_casting_light_whose_direction_has_zero_length_at_one_second_is_refused_at_check_naming_the_light_and_the_time` | `deep_canvas::document::check_in`, with the core sealed with marks' text, look and marks2d plus motion and scene3d; `scene::evaluate` only as a precondition | Uses a `light.spot@1` `lamp` and a `light.sun@1` `key`, each with `shadow: true`. A channel keys the light's `at.scale/2` linearly 1 → 0 → 1 over 0, 1 and 2 s, so `turn(m, [0,0,-1])` is exactly `[0,0,0]` at 1 s. The precondition checks this: the evaluated `dir` is unit at 0 s and has length exactly 0 at 1 s. The clean version keys the scale to 0.5 at 1 s and must check with no error. The zero version must raise an error that names the light (in `ids`, or a path `items/<id>…`) and names 1 s anywhere in its JSON, as `705600000` flicks or `1s`, `1 s`, `1.0 s` or `1 second` as a whole word. |
| `axis_fit.rs`, `shadow_lights_shining_straight_down_and_along_each_world_axis_each_fit_a_finite_matrix` | `deep_scene3d_render::shadow::{light_clip, cascades, local_map, caster_corners}`, `deep_canvas_scene3d::light::light` | The scene is a block on a plate with a perspective camera. It covers lights shining down, up, ±x and ±z. For each, a sun's `light_clip` and its default three `cascades` must have all-finite clip entries, centres, radii and depths. A shadowed spot built through `light::light` at that direction must have a `local_map` whose axes and face clip are finite. A failure names the light, as `sun-shining-<way>` or `spot-shining-<way>`. |

Readings chosen:

- "At one t" is 1 s inside a 2 s span. "Naming the time" is read as the issue's JSON naming that time, in flicks or in
  seconds. The issue's code and the field it uses are left to the implementer.
- "Direction" is the light's evaluated `dir`, a spot's or sun's local −Z turned by its world transform. A zero scale on
  z makes it an exact zero vector, which a residue from trig would not.
- "Each world axis" is read as both signs of x, y and z. "Straight down" is −y.

## Planted twin

`twins/fit-helper-lost/lines.json` (in `twins.json` under `#1997.027a3102`) edits `light_frame` in
`crates/deep-scene3d-render/src/shadow.rs`. The twin replaces `normalize(cross(helper, z))` with an unguarded divide of
`cross([0,1,0], z)` by its own length. For the light shining down or up, that cross product is exactly `[0,0,0]`, so
the cascade clip fills with NaN. `axis_fit.rs` then fails naming `sun-shining-down` and `sun-shining-up`. The twin's
`find` lines match the base exactly once. If the fix rewrites those lines, the twin goes stale and must be redrafted
against the fix.

## Run them

The implementer adds these entries. This job writes only in this folder.

To `crates/deep-canvas-scene3d/Cargo.toml`, which already depends on deep-canvas, deep-canvas-marks and
deep-canvas-motion:

```toml
[[test]]
name = "acceptance_1997_redraft_ac4_zero_direction"
path = "../../tests/acceptance/1997-redraft-ac4/zero_direction.rs"
```

To `crates/deep-scene3d-render/Cargo.toml`:

```toml
[[test]]
name = "acceptance_1997_redraft_ac4_axis_fit"
path = "../../tests/acceptance/1997-redraft-ac4/axis_fit.rs"
```

```sh
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs build --wait 60 -- \
  cargo test --locked -p deep-canvas-scene3d --test acceptance_1997_redraft_ac4_zero_direction
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs build --wait 60 -- \
  cargo test --locked -p deep-scene3d-render --test acceptance_1997_redraft_ac4_axis_fit
```

Neither test needs a GPU, a timing or a probe crate, so no `scripts/repo-rules.json` deps entry is needed. A panic
starting `BLOCKED:` means a precondition failed: the seal, the look, the fixture's evaluation, or the zero length at
1 s. It is never a pass.
