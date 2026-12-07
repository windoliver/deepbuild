# Acceptance tests for #4234: a scale reads what stands on it

Written first, blind, from issue #4234 (title, opening paragraph, Scope, eight acceptance criteria and Proof line), the
design sections it links (The physics module; Physics output; Occurrence list; Physics: behavior kit) and base commit
`74cdf84fb` (`74cdf84fb12c6848ec2eb46220af0fd90f207dd3`, main), by a job that never saw an implementation, a diff of
one, or any other worktree, branch, stash or pull request. The implementing agent doesn't edit these files
(AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

## What was read

- The issue, its criteria's IDs by `scripts/proof-change.mjs`'s rule, and `node scripts/design-section.mjs --issue 4234`.
- At the base, for surfaces only: `crates/deep-canvas-physics/src/backend.rs` (`BodyState.contact_impulse`,
  `sleeping`, `Backend`), `check.rs` (`check`), `bake.rs` (`outputs`), `reading.rs` (`take`, `series`),
  `doc/reads.rs` (`Output`, `READS`, `OUTPUT_KEYS`, crossings on joint reads only), `kit.rs` and `kit/fixtures.rs`
  (`all`, `Fixture`, `run`, `Report`, `Planted`), `occurrence.rs` (row JSON, `crossing`, `rest`, `contact_begin`),
  `track.rs` (track entries), `crates/deep-physics-rapier/src/runner.rs`, `runner/timeline.rs` (`seek`) and
  `runner/kit.rs` (the `bake`, `seek` and `behavior_kit` calls), `src/lib.rs` (`Rapier`), `scene.rs` (a kinematic
  body's `follow`), and `tests/acceptance/1918/fixtures/parity/physics/channel-targets.scene` for a scene's form.
- For form: `tests/acceptance/4240` and `tests/acceptance/4401`, and `crates/deep-physics-rapier/tests/acceptance_4240.rs`.

## The surface

The `deep-physics` runner's calls, in process: `deep_physics_rapier::runner::Run::new(None)` and `Run::answer` with
`{call: "bake", world | scene + world, steps, track, frame_rate, read?, store?}`, `{call: "seek", …, frame}`; the bake's
`outputs.series[<output>]` (at `frame_rate: "120/1"` one sample a step, index k after step k), `occurrences`,
`step_hashes`, `bodies` (with `read`); `deep_canvas_physics::check::check(doc, caps::asked(doc), &roles::TABLE)` and
its `Refusal`s; `deep_canvas_physics::kit::{all, run}` on `deep_physics_rapier::Rapier::default()`.

The worlds are `physics.world@1` documents written here from the issue's numbers (g = 9.81, 120 Hz, 4 substeps), each
output `{from, read: "contact_force", with}`.

## Readings where the issue leaves a choice

- A reading at step k is `outputs.series[id][k]` of a bake at `frame_rate: "120/1"`, a number in N.
- AC1 "each step of the fourth second": steps 361 to 480. The stack: a static floor (top at y = 0), `lower` 2 kg at
  y = 0.5, `upper` 3 kg at y = 1.5, cubes of side 1 m, friction 0.5, the world's sleep at its defaults (on).
  `lower_floor` is `with: "floor"`, `lower_upper` `with: "upper"`, `floor_lower` `with: ["lower"]`, so both forms of
  `with` are read. The fixture's name in a failure is `stack`.
- AC2: the kit's own slope geometry (`slope_hold`'s), a 1 kg box, friction 0.6 on both; "at rest" is steps 120 to 480.
- AC3: the floor is a kinematic body `lift` whose `follow` is `items/lift/at/pos`, a scene channel with a key at every
  step of the rise (frames at the scene's 120/1), `y = −0.1 + t²` (2 m/s² from rest) to 1 s, then linear to 3 s at
  2 m/s. "0.25 s to 1 s of the rise" is steps 30 to 120; "from 0.25 s after it" is steps 150 to 240. The failure
  message lists the reading at each tenth of a second, as the Proof line asks.
- AC4 "from 1 s to 10 s, through the step it writes rest": steps from the earlier of 120 and the cube's `rest` row's
  step, to 1200, so a cube that sleeps at step 62 (the issue's probe) is judged from its rest step. Free fall: a second
  cube 10 m above the floor at x = 5, judged 0 exactly over steps 1 to 120 with the floor; "a `with` the body never
  touches": the resting cube's reading with that cube, 0 exactly at every step to 1200.
- AC5: the stack with `upper` written `active: false`, a world input `{kind: activate, targets: [upper]}` and a track
  entry at step 120; output `lower_floor` with `crossings: [40]`. The judge: exactly one `crossing` row of that output
  in 360 steps, direction +1, its `step` within 3 of the first `contact_begin` between `lower` and `upper`.
- AC6: each refused world holds a sound output `scale_good` (lower with floor) beside the unsound `scale_bad`; a refusal
  names an output when its `path` starts `outputs/<id>` or its `what` contains the ID. The test passes only when some
  refusal names `scale_bad` and none names `scale_good`, and the stack's three sound outputs check clean. The character
  body and the vehicle body (with its first wheel, `<body>#<wheel>`) are copied, with their shapes, from the first kit
  fixture whose world has one, so the tests take no character or vehicle field names from this job; the soft body is a
  `soft@1` rope of 4 particles.
- AC7: the 60/1 bake's `outputs` hold `frame_rate: "60/1"`, 241 frames and 241 samples, each equal to the 120/1
  bake's sample at its step; a `seek` to frame 180 (3 s) from the stored 60/1 bake answers that frame's sample and step
  hashes equal to playing's from its restored step to step 360. "Bake bytes": the sha-256 of a bake's
  `{step_hashes, outputs, occurrences, occurrences_hash, ring}`; the key is left out, since a pin change merged from
  main would change it whatever this change does. Worlds with no `contact_force` output: the stack with a position and
  a speed output, the slope and the set-down world with its track.
- AC8: the kit's fixtures for this task are those of `kit::all()` whose world has a `contact_force` output. Each is in
  the kit once by name, their answers include 49.05, 29.43, 8.496, 23.62 and 19.62 N (within 0.5%), and
  `kit::run` on `Rapier::default()` passes each.

## Criteria → tests

| Criterion | Tests in `contact_force.rs` |
|---|---|
| AC1 `#4234.d8417ddd` stack: 49.05, 29.43, 49.05 N; net-impulse plant reads 19.62 N and fails naming fixture, answer, reading | `ac1_the_stack_reads_49_05_n_from_the_lower_cube_with_the_floor_29_43_n_with_the_upper_cube_and_49_05_n_from_the_floor`; planted twin: `ac1_a_planted_backend_answering_any_with_by_the_net_impulse_reads_19_62_n_and_fails_naming_the_fixture` |
| AC2 `#4234.0fd22d34` slope 8.496 N; friction plant reads 9.81 N and fails | `ac2_a_box_at_rest_on_a_30_degree_slope_reads_m_g_cos_theta_8_496_n`; planted twin: `ac2_a_planted_backend_adding_the_friction_impulse_reads_9_81_n_and_fails` |
| AC3 `#4234.d8ab4b04` rising floor 23.62 N then 19.62 N | `ac3_a_cube_on_a_floor_rising_at_2_m_s2_reads_23_62_n_from_0_25_s_to_1_s_and_19_62_n_from_1_25_s`; planted twin: `ac3_a_planted_reading_of_the_cubes_weight_alone_fails_during_the_rise` |
| AC4 `#4234.9c0d649f` 19.62 N through sleep; sleeping-0 plant fails naming the step; free fall and an untouched `with` read 0 exactly | `ac4_the_cube_alone_reads_19_62_n_at_every_step_from_1_s_to_10_s_through_the_step_it_writes_rest`, `ac4_a_cube_in_free_fall_and_a_with_the_body_never_touches_read_0_exactly`; planted twins: `ac4_a_planted_backend_reading_0_for_a_sleeping_body_fails_naming_the_rest_step`, `ac4_a_planted_reading_of_the_net_impulse_for_a_with_never_touched_fails_reading_0_exactly` |
| AC5 `#4234.3841656a` one +1 crossing of 40 N within 3 steps of the set-down's contact_begin, none before | `ac5_a_40_n_level_on_the_lower_cubes_reading_writes_one_rising_crossing_within_3_steps_of_the_upper_cubes_contact_begin`; planted twin: `ac5_a_planted_level_on_the_net_impulse_fails_the_same_judge` |
| AC6 `#4234.50a1b739` the check's five refusals, each naming the output | `ac6_the_check_refuses_each_unsound_with_or_from_naming_the_output_and_passes_the_sound_one`; planted twin: `ac6_a_planted_check_that_reads_no_output_fails_the_same_judge` |
| AC7 `#4234.d613e424` outputs at the frame rate, seek equals play, unchanged bytes without the output | `ac7_the_reading_is_in_the_bakes_outputs_at_the_frame_rate_and_a_seek_to_3_s_equals_playing`, `ac7_worlds_with_no_contact_force_output_bake_the_merge_bases_step_hashes_and_bytes`; planted twin: `ac7_a_planted_bake_at_5_substeps_fails_the_same_judge` |
| AC8 `#4234.d21e18a0` the fixtures join the kit once; Rapier passes them on macOS arm64 and wasm32 | `ac8_the_contact_force_fixtures_join_the_kit_once_and_rapier_passes_them`; planted twin: `ac8_a_planted_fixture_answering_the_net_impulse_19_62_n_for_the_stack_fails_through_the_kit` |

The planted twins are built from base surfaces only, so they compile and run at the base and at the change:

- The net-impulse backend (AC1, AC5, AC4's untouched `with`): the same world baked with its outputs removed and
  `read: [body]`, each step's `contact_impulse` × 120 Hz taken as the reading, the issue's "answers any `with` by the
  body's net impulse". For AC5 its crossings of 40 N are worked by the same rule the runner writes them (a level
  passed between two steps).
- The normal-plus-friction backend (AC2): `contact_impulse` is normal-only (the issue reads it as 8.496 N on the
  slope), so it can't stand in for this plant. The plant reads the whole contact force from the body's motion instead:
  the slope world baked with its outputs removed and `read: [box]`, each step's force m·((v_k − v_{k−1}) × 120 Hz − g)
  from the states' `linear` velocities, its length the reading. Normal and friction together hold the box at rest
  against its whole weight, so it reads m g = 9.81 N. (Redraft: the first draft planted the net `contact_impulse`
  here, which is the correct 8.496 N and could never fail.)
- The sleeping-0 backend (AC4): that net reading, 0 from the cube's `rest` row's step on.
- AC3: a reading of the cube's weight alone, 19.62 N at every step. The issue names no plant here.
- AC6: a check that never reads outputs (the same documents with `outputs` removed).
- AC7: the same worlds baked at 5 substeps, judged against `base-readings.json`. The seek half's wrong program is the
  base itself, which refuses the world.
- AC8: the kit's 49.05 N fixtures with their answer set to 19.62 N, run through `kit::run` on Rapier. It needs the
  change's fixtures, so it fails at the base.

## Run it

```sh
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs build --stall 720 -- cargo test -p deep-physics-rapier --locked --test acceptance_4234
```

Inside the frame the machine's coordinator grants (`-j 1`, a guard, a unit). No hub, network, model or GPU, and no
timing. AC7's seek writes a bake store under the system temp folder and removes it. The folder runs alone
(`lane.json`): it is a Rust integration test, not a vitest file.

AC8's two legs: run the same test on the Mac runner (macOS arm64). The wasm32 leg isn't reached by this file: the
implementer shows the kit's `behavior_kit` call passing the `contact_force` fixtures through
`node scripts/physics-wasm32.mjs`, as `tests/acceptance/2317/ac5-kit.test.ts` does for its fixture, or reports that leg
`INCONCLUSIVE`.

## What the implementer adds outside this folder

Nothing to wire: `crates/deep-physics-rapier/tests/acceptance_4234.rs` holds the `#[path]` module and is in this
commit, and `crates/deep-physics-rapier/Cargo.toml` has no `autotests = false` or `[[test]]` list, so Cargo finds it.

What the tests reach that the change must provide:

- `read: "contact_force"` with `with: <ID> | [<ID>]` (and `crossings`) accepted by the world reader, its reading
  written into a bake's `outputs.series[<output>]` as one number a frame, at every frame of the call's `frame_rate`.
- `crossing` rows for a `contact_force` output, carrying `output`, `direction` and the row's `step`.
- The check's refusals of the five unsound outputs, each with a `path` under `outputs/<id>` or the ID in its `what`.
- `seek` with `frame` answering a `contact_force` output under `outputs`, as it does other outputs.
- Kit fixtures (in `kit::all()`) whose worlds have a `contact_force` output, answering the issue's numbers, that
  `kit::run` passes on `Rapier::default()`.

The tests also use, as at the base: `Run::new(None)`, `Run::answer`, the bake reply's `bodies[<id>][k].contact_impulse`,
`occurrences` rows (`step`, `kind`, `a`, `b`), `step_hashes`, `ring`, `occurrences_hash`; `check::check`,
`caps::asked`, `roles::TABLE`, `doc::Refusal { code, path, what }`; `kit::{all, run, Fixture, Planted, Report}`;
`deep_physics_rapier::Rapier` (`Default`); `deep_canvas::canon::sha256_hex`. A change keeps those names and shapes.

## Filling base-readings.json

`base-readings.json` holds only the seed `{"seed-of-the-base-reading": ""}`. Fill it from the first base run, before
AC7's bytes test proves anything: with this folder and the wiring file at base commit `74cdf84fb`, run
`cargo test -p deep-physics-rapier --locked --test acceptance_4234 ac7_worlds_with_no_contact_force_output`. It fails on
the seed and prints one line starting `READINGS `; write that line's JSON object into `base-readings.json`. Take it at
the base, never at the change: readings taken from an implementation prove nothing.

## On the base

See `BASE-FAILURE.txt`: INCONCLUSIVE. This job may not build or run tests on this machine, so `contact_force.rs` is
uncompiled and the file gives each test's expected base reading, read from the base's code, not observed.
