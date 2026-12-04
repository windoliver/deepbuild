# Acceptance tests for #4294: the friction part of a contact's force as a reading

Written first, blind, from issue #4294 (title, opening paragraph, Scope, eight acceptance criteria and Proof line), the
design sections it links (The physics module; Physics output; Physics: behavior kit) and base commit `d9aba5856`
(`d9aba585625042f3585da34b29a3d6b7f16ef72b`, main), by a job that never saw an implementation, a diff of one, or any
other worktree, branch, stash or pull request. The implementing agent doesn't edit these files (AGENTS.md, Proof); a
dispute goes to a blind redraft of this job (design: Dogfooding).

## What was read

- The issue, its criteria's IDs by `scripts/proof-change.mjs`'s rule, and `node scripts/design-section.mjs --issue 4294`.
- At the base, for surfaces only: `crates/deep-canvas-physics/src/backend.rs` (`BodyState`, `Push`), `reading.rs`
  (`contact_force`), `doc/reads.rs` (`READS`, `with`, `expr` with `reads`), `doc/solver.rs` (`solver.sleep.on`),
  `kit.rs`, `kit/fixtures.rs` and `kit/scales.rs` (`all`, `Fixture`, `run`, `Report`, `Planted`, the slope's
  geometry), `crates/deep-physics-rapier/src/runner.rs` (a bake's `bodies` states) and `src/lib.rs` (`Rapier`).
- For form: `tests/acceptance/4234` and `crates/deep-physics-rapier/tests/acceptance_4234.rs`.

## The surface

The `deep-physics` runner's calls, in process: `deep_physics_rapier::runner::Run::new(None)` and `Run::answer` with
`{call: "bake", world, steps, track, frame_rate, read?, store?}`, `{call: "seek", …, frame}`; the bake's
`outputs.series[<output>]` (at `frame_rate: "120/1"` one sample a step, index k after step k), `occurrences`,
`step_hashes`, `bodies` (with `read`); `deep_canvas_physics::kit::{all, run}` on
`deep_physics_rapier::Rapier::default()`.

The worlds are `physics.world@1` documents written here from the issue's numbers (g = 9.81, 120 Hz, 4 substeps,
`solver.sleep.on: true`), each new output `{from, read: "contact_friction", with}`, beside #4234's `contact_force`.

## Readings where the issue leaves a choice

- A reading at step k is `outputs.series[id][k]` of a bake at `frame_rate: "120/1"`, a number in N.
- The slope is the kit's (`slope_hold`'s geometry): a static ramp box of half extents (10, 0.1, 2) turned −θ about Z,
  its top through the origin, and a 1 kg box of half extent 0.25 m resting on it, both of the world's one friction.
  "Each step of its second second" is steps 121 to 240. The grip ratio is an `expr` output
  `{expr: "f / n", reads: {f: contact_friction, n: contact_force}}`, both of the box with the ramp.
- AC1: friction 0.6 at 30°: `box_ramp_friction` 4.905 N and `box_ramp_force` 8.496 N, within 1%. Fixture name in a
  failure: `slope_30`.
- AC2: friction 0.6 at 5°, 10°, 20°: g sin θ and tan θ (0.0875, 0.1763, 0.3640), within 1%; fixtures `slope_5`,
  `slope_10`, `slope_20`.
- AC3: friction 0.2 at 30°: 0.2 g cos θ = 1.699 N and the ratio 0.200, within 1%; fixture `slope_30_sliding`.
- AC4: cubes of side 1 m (half 0.5), the 2 kg `lower` on the ramp at 20°, the 3 kg `upper` on it, friction 0.6.
  "At 3 s" is step 360. `lower_ramp` (`with: "ramp"`) and `ramp_lower` (`from: ramp`, `with: ["lower"]`) read
  5 kg × g sin 20° = 16.776 N, `lower_upper` 3 kg × g sin 20° = 10.066 N, within 1%; both forms of `with` are read.
- AC6: the 20° box with sleep on, judged from the earlier of step 120 and its `rest` row's step to step 1200, at
  3.355 N within 1%. Free fall: a 2 kg cube dropped from 10 m at z = 6, off the ramp's width, reads 0 exactly with the
  ramp over steps 1 to 120; "a `with` the body never touches": the resting box with a static `post` at z = −6, 0
  exactly over steps 0 to 480.
- AC7: the 30° box's 60/1 bake's `outputs` hold `frame_rate: "60/1"`, 241 frames and 241 samples, each equal to the
  120/1 bake's sample at its step; a `seek` to frame 180 (3 s) from the stored 60/1 bake answers that frame's sample and
  step hashes equal to playing's from its restored step to step 360. "Bake bytes": the sha-256 of a bake's
  `{step_hashes, outputs, occurrences, occurrences_hash, ring}`, as #4234's suite takes it. Worlds with no
  `contact_friction` output: the 30° box with no outputs, the 30° box with a `contact_force` output alone, the sliding
  box with no outputs, and the stack on the slope with a position and a speed output.
- AC8: the kit's fixtures for this task are those of `kit::all()` whose world has a `contact_friction` output. Each is
  in the kit once by name, their answers include 4.905, 0.855, 1.703, 3.355, 1.699, 16.776 and 10.066 N (within 0.5%),
  and `kit::run` on `Rapier::default()` passes each.

## Criteria → tests

| Criterion | Tests in `contact_friction.rs` |
|---|---|
| AC1 `#4294.1815ace5` 30° box held: 4.905 N beside 8.496 N; μ×load plant reads 5.098 N and fails naming fixture, answer, reading | `ac1_a_box_held_on_a_30_degree_slope_reads_m_g_sin_theta_4_905_n_beside_a_contact_force_of_8_496_n`; planted twin: `ac1_a_planted_backend_answering_mu_times_the_load_reads_5_098_n_and_fails_naming_the_fixture_the_answer_and_its_reading` |
| AC2 `#4294.e4713b65` 5°, 10°, 20°: 0.855, 1.703, 3.355 N and tan θ | `ac2_the_box_held_at_5_10_and_20_degrees_reads_m_g_sin_theta_and_its_grip_ratio_reads_tan_theta`; planted twin: `ac2_a_planted_backend_answering_mu_times_the_load_fails_each_angle_and_its_ratio` |
| AC3 `#4294.c2f2bf89` sliding: 1.699 N and 0.200; the what-would-hold plant (4.905 N) fails | `ac3_a_box_sliding_on_a_30_degree_slope_of_friction_0_2_reads_mu_m_g_cos_theta_1_699_n_and_a_grip_ratio_of_0_200`; planted twin: `ac3_a_planted_backend_reading_what_would_hold_the_sliding_box_4_905_n_fails` |
| AC4 `#4294.eefaa95e` stack on 20°: 16.776, 10.066, 16.776 N; net-friction plant reads 6.710 N for both and fails | `ac4_a_3_kg_cube_on_a_2_kg_cube_on_a_20_degree_slope_reads_16_776_n_with_the_slope_and_10_066_n_with_the_upper_cube_at_3_s`; planted twin: `ac4_a_planted_backend_answering_any_with_by_the_bodys_net_friction_reads_6_710_n_and_fails_for_both` |
| AC5 `#4294.d7ffb081` per-point-multiplied plant and per-point-field plant fail on AC1's box | planted: `ac5_a_planted_backend_adding_a_manifolds_figure_once_for_each_of_its_four_points_reads_several_times_4_905_n_and_fails`, `ac5_a_planted_backend_reading_each_points_own_friction_field_reads_0_and_fails`; the real reading passing that judge is AC1's test |
| AC6 `#4294.f293fc11` 3.355 N through sleep; sleeping-0 plant fails naming the step; free fall and an untouched `with` read 0 exactly | `ac6_the_20_degree_box_with_sleep_on_reads_3_355_n_at_every_step_from_1_s_to_10_s_through_the_step_it_writes_rest`, `ac6_a_cube_in_free_fall_and_a_with_the_body_never_touches_read_0_exactly`; planted twins: `ac6_a_planted_backend_reading_0_for_a_sleeping_body_fails_naming_the_rest_step`, `ac6_a_planted_reading_of_the_net_friction_for_a_with_never_touched_fails_reading_0_exactly` |
| AC7 `#4294.d613e424` outputs at the frame rate, seek equals play, unchanged bytes without the output | `ac7_the_reading_is_in_the_bakes_outputs_at_the_frame_rate_and_a_seek_to_3_s_equals_playing`, `ac7_worlds_with_no_contact_friction_output_bake_the_merge_bases_step_hashes_and_bytes`; planted twin: `ac7_a_planted_bake_at_5_substeps_fails_the_same_judge` |
| AC8 `#4294.40d2c779` the fixtures join the kit once; Rapier passes them on macOS arm64 and wasm32 | `ac8_the_contact_friction_fixtures_join_the_kit_once_and_rapier_passes_them`; planted twin: `ac8_a_planted_fixture_answering_mu_times_the_load_5_098_n_for_the_30_degree_box_fails_through_the_kit` |

The planted twins are built from base surfaces only, so they compile and run at the base and at the change:

- μ × the load (AC1, AC2): the same slope baked with only a `contact_force` output (the base reads it since #4234),
  that series × 0.6 as the friction reading, and 0.6 as its ratio.
- What would hold the box (AC3): the sliding box's `contact_force` series × tan 30°, which is m g sin θ = 4.905 N.
- The body's net friction for any `with` (AC4, AC6's untouched `with`): the world baked with its outputs removed and
  `read: [body]`, each step's force m·((v_k − v_{k−1}) × 120 Hz − g) from the states' `linear` velocities, its part
  along the slope's surface (the force less its component on the slope's normal). Normal forces lie on the normal, so
  this is the sum of every friction on the body: on the lower cube 2 kg × g sin 20° = 6.710 N.
- Per point (AC5): that motion-derived friction of the 30° box × 4, the points of a box face's manifold on a plane:
  19.62 N. Each point's own friction field (AC5): 0 at every step.
- Sleeping 0 (AC6): the motion-derived friction of the 20° box, 0 from its `rest` row's step on.
- AC7: the same worlds baked at 5 substeps, judged against `base-readings.json`. The seek half's wrong program is the
  base itself, which refuses the world.
- AC8: the kit's 4.905 N fixtures with their answer set to 5.098 N, run through `kit::run` on Rapier. It needs the
  change's fixtures, so it fails at the base.

## Run it

```sh
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs build --stall 720 -- cargo test -p deep-physics-rapier --locked --test acceptance_4294
```

Inside the frame the machine's coordinator grants (`-j 1`, a guard, a unit). No hub, network, model or GPU, and no
timing. AC7's seek writes a bake store under the system temp folder and removes it. The folder runs alone
(`lane.json`): it is a Rust integration test, not a vitest file.

AC8's two legs: run the same test on the Mac runner (macOS arm64). The wasm32 leg isn't reached by this file: the
implementer shows the kit's `behavior_kit` call passing the `contact_friction` fixtures through
`node scripts/physics-wasm32.mjs`, as `tests/acceptance/2317/ac5-kit.test.ts` does for its fixture, or reports that leg
`INCONCLUSIVE`.

## What the implementer adds outside this folder

Nothing to wire: `crates/deep-physics-rapier/tests/acceptance_4294.rs` holds the `#[path]` module and is in this
commit, and `crates/deep-physics-rapier/Cargo.toml` has no `autotests = false` or `[[test]]` list, so Cargo finds it.

What the tests reach that the change must provide:

- `read: "contact_friction"` with `with: <ID> | [<ID>]` accepted by the world reader, on a dynamic or a static `from`,
  its reading written into a bake's `outputs.series[<output>]` as one number a frame, at every frame of the call's
  `frame_rate`.
- `contact_friction` as a named read of an `expr` output's `reads`, with `with`, so `f / n` over it and a
  `contact_force` is a series.
- `seek` with `frame` answering a `contact_friction` output under `outputs`, as it does other outputs.
- Kit fixtures (in `kit::all()`) whose worlds have a `contact_friction` output, answering the issue's numbers, that
  `kit::run` passes on `Rapier::default()`.

The tests also use, as at the base: `Run::new(None)`, `Run::answer`, `read: "contact_force"`, the bake reply's
`bodies[<id>][k].linear`, `occurrences` rows (`step`, `kind`, `a`), `step_hashes`, `ring`, `occurrences_hash`;
`kit::{all, run, Fixture, Planted, Report}`; `deep_physics_rapier::Rapier` (`Default`);
`deep_canvas::canon::sha256_hex`. A change keeps those names and shapes.

## Filling base-readings.json

`base-readings.json` holds only the seed `{"seed-of-the-base-reading": ""}`. Fill it from the first base run, before
AC7's bytes test proves anything: with this folder and the wiring file at base commit `d9aba5856`, run
`cargo test -p deep-physics-rapier --locked --test acceptance_4294 ac7_worlds_with_no_contact_friction_output`. It
fails on the seed and prints one line starting `READINGS `; write that line's JSON object into `base-readings.json`.
Take it at the base, never at the change: readings taken from an implementation prove nothing.

## On the base

See `BASE-FAILURE.txt`: INCONCLUSIVE. This job may not build or run tests on this machine, so `contact_friction.rs` is
uncompiled and the file gives each test's expected base reading, read from the base's code, not observed.
