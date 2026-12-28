# #4235 acceptance: acceleration as a reading

Written blind, from issue #4235, the design sections `node scripts/design-section.mjs --issue 4235` prints (The
physics module; Physics output) and base commit `0590d3c01b19b5c1234f5aa3fb9c933498ec9903`.

## What was read

The issue; the two design sections; at the base: `crates/deep-physics-rapier/src/runner.rs` (`Run::new`,
`Run::answer`, `check`, `bake`, the store and record), `runner/timeline.rs` (`seek` with `frame`),
`crates/deep-canvas-physics/src/reading.rs` (valued outputs, series rows `{t, v}`), `doc/reads.rs` (`sample`,
`average`, `keep`), `kit/fixtures.rs` (the slope and hinge-motor worlds) and suites #2248, #524 and #4352 for the call
and world shapes (a launch on the track, a `soft@1` rope, a stored record's sha256).

## The surface

`deep_physics_rapier::runner::Run`, the runner the `deep-physics` binary answers through: `Run::new(None)` for the
program, `Run::new(Some(name))` for a planted one, and `Run::answer` with the JSON calls `check`, `bake` (`steps`,
`frame_rate`, `track`, `store`) and `seek` (`steps`, `store`, `frame`, `frame_rate`). Every value judged is a row of
a bake's `outputs.series` or an issue of a check.

## Readings where the issue leaves a choice

- "At every step" is read through `sample: 1`: one row `{t, v}` per step, `t` a whole step (5,880,000 flicks at
  120 Hz), from step 1 to the bake's last.
- Criterion 1: a 1 kg ball of radius 0.1 m dropped from rest 50 m up with nothing under it, so it has no contact in
  its 240 steps; baked at frame rate 60/1, so the planted frame-length program reads half. "No damping" is the
  world's default. Each part of `acceleration` within 0.1% of 9.81 (x and z within 0.00981 m/s² of 0), and
  `acceleration_size` within 0.1% of 9.81. The tenth-of-a-second rows are printed.
- Criterion 2: the behavior kit's slope world (`kit/fixtures.rs` `slope`) at friction 0.2, the block given
  `mass: 1`; its ramp turned −30° about z, so down the slope is (cos 30°, −sin 30°, 0). "3.206 m/s² down the slope
  within 3%" is read as the vector within 3% of 3.206 of 3.206 × that direction, steps 121 to 240.
- Criterion 3: a 1 kg sphere of radius 0.05 m, 1 m from a hinge to the world about +y (so gravity turns nothing),
  the hinge's anchor on the body at (−1, 0, 0), its velocity motor at the kit's `target: 90`, `max_torque: 1000`,
  `hz: 10`. Its size within 2% of 2.467 m/s² and its angle to the line from the body's `position` (a second
  per-step output) to the hinge within 2°, steps 241 to 360.
- Criterion 4: a 1 kg box (half 0.25 m) at rest on a static floor, both of friction 0.5, `sleep: false`, launched
  along +x at 5 m/s by a track entry stamped 60, which applies in the step that ends at step 61. "Reads 0" is each
  part within 1e-6 m/s². "The forces' alone" on step 62 is sliding friction: x within 3% of −4.905 m/s², y and z
  within 0.15 m/s² of 0.
- Criterion 5: the free-fall world's `expr` `m * a`, `reads: {m: mass, a: acceleration_size}`, `unit: N`, sampled
  every step, within 0.1% of 9.81 at steps 1 to 240.
- Criterion 6, refusals: one world holding a static floor, a dynamic box, a hinge `pivot` and a `soft@1` rope; its
  output `probe` reads `acceleration` from `floor`, `rope` and `pivot` in turn and must draw an error issue whose
  `path` is `outputs/probe` (or a field of it) or whose `ids` hold `probe`. The same output from the dynamic box
  must draw none, so a check that refuses the read everywhere fails.
- Criterion 6, bytes: a free-fall world with `velocity` and a sampled `speed` and no acceleration output, baked 240
  steps at 60/1 into a store; the sha256 of the stored record `<store>/<key>.json` must equal
  `base-bake.sha256`. The record's key holds the build's runtime digest and carried crates, so a change to those
  moves the bytes too.
- Criterion 6, seek: the arm world with a checkpoint every 60 steps and an unsampled `acceleration` output, baked
  360 steps at 60/1; a `seek` to frame 120 (2 s, step 240, a checkpoint) must answer the bake's series value at
  frame 120, a three-part vector, unchanged. The restored step needs the step before it, which the checkpoint holds
  or the module must keep.

## The planted programs

The implementer adds both to `Run::new`:

- `acceleration_over_frame`: divides the velocity change by the frame's length in place of the step's, so at frame
  rate 60 and 120 Hz the free fall reads 4.905. Its test asserts the free-fall check fails with a message naming
  `fall_acceleration`, a value of 4.90… and 9.81.
- `acceleration_across_launch`: takes the difference across the launch's step, so the launch step reads
  600 m/s². Its test asserts the launch check fails with a message naming `step 61`.

At the base `Run::new(Some(..))` answers `None` for both, and their tests fail at that `expect`.

## Tests

| Test | Criterion |
| --- | --- |
| `free_fall_reads_g_and_its_size_at_every_step` | 1 |
| `planted_acceleration_over_frame_fails_the_free_fall_naming_the_output_and_both_values` | 1, planted |
| `box_on_a_30_degree_slope_reads_3_206_down_the_slope_in_its_second_second` | 2 |
| `body_on_a_motor_turned_arm_reads_v_squared_over_r_toward_the_hinge_in_its_third_second` | 3 |
| `launch_step_reads_zero_and_the_step_after_reads_the_forces_alone` | 4 |
| `planted_acceleration_across_launch_fails_naming_the_launch_step` | 4, planted |
| `expr_of_mass_times_acceleration_size_reads_9_81_newtons` | 5 |
| `check_refuses_acceleration_from_a_static_body_a_soft_body_and_a_joint_naming_the_output` | 6 |
| `world_without_acceleration_bakes_the_merge_base_bytes` | 6 |
| `seek_to_2_s_equals_playing_the_acceleration_reading` | 6 |

## How it runs

`crates/deep-physics-rapier/tests/acceptance_4235.rs` pulls `acceleration.rs` in by `#[path]`, so cargo builds it
as an integration test of `deep-physics-rapier`:

```sh
cargo test --locked -p deep-physics-rapier --test acceptance_4235 -- --nocapture --test-threads 1
```

Before the head run, the implementer's session runs
`world_without_acceleration_bakes_the_merge_base_bytes` at the merge base, takes the sha256 it prints
(`bake record sha256: …`) and writes it alone into `base-bake.sha256`, replacing the `unset` line.
