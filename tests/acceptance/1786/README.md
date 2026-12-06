# Acceptance tests for #1786: soft-body and force fixtures run on the first backend

Rope sag, linear drag, a spring to a point, buoyancy, a balloon's and a soft volume's volume ratio and a tear, each
held by the behavior kit with its world and answer, on Rapier 0.36.1.

Written first, blind, from issue #1786 (title, opening paragraph, Scope, five acceptance criteria, Proof line, its one
comment, the tracker review of November 9) through `gh issue view 1786`, the design sections
`node scripts/design-section.mjs --issue 1786` prints, and base commit `d9aba5856`
(`d9aba585625042f3585da34b29a3d6b7f16ef72b`, main), by a job that never saw an implementation, a diff of one, or any
other worktree, branch, stash or pull request. The implementing agent doesn't edit these files (AGENTS.md, Proof); a
dispute goes to a blind redraft of this job (design: Dogfooding).

## What was read

- The issue and its comment; its criteria's IDs worked as `scripts/proof-change.mjs`'s `criterionId` works them; the
  design sections Behavior kit, Physics: behavior kit, `soft@1` and Force. AGENTS.md.
- For form: `tests/acceptance/4240` and `4401` (Rust suites, `lane.json`, `BASE-FAILURE.txt`, the `#[path]` wiring in
  `crates/deep-physics-rapier/tests/acceptance_4240.rs` and `acceptance_4401.rs`), `1931` (README, `twins.json`),
  `191` (README).
- For surfaces, at the base: `crates/deep-physics-rapier/src/runner.rs` (`Run::new`, `line`), `src/runner/kit.rs`
  (`backend`, `behavior_fixtures`, `behavior_kit`, planted kits, test backends), `src/main.rs`, `src/planted.rs`'s
  names; `crates/deep-canvas-physics/src/kit.rs` (`Fixture::json`, the report row, `tolerance_json`,
  `tolerance_text`), `src/doc/soft.rs`, `src/backend.rs`'s soft states, `src/doc.rs`'s force reader;
  `scripts/proof-runs.mjs` (`twins.json`).

What the base already does, which these tests don't credit: `behavior_kit` and `behavior_fixtures` answer through
`Run::line`; the reader takes `drag` and `spring_to_point` and `soft@1`; `buoyancy` is refused with
`physics.unsupported` naming #1786. The base's kit holds none of this suite's seven fixtures, and `Run::new` knows
none of its seven planted names.

## The surface

`deep_physics_rapier::runner::Run`, in process, through `line`: `{"call": "behavior_fixtures"}` for the worlds,
answers and tolerances the interface holds, and `{"call": "behavior_kit"}` for the report, whose rows are
`{backend, fixture, measure, answer, tolerance, caps, measured, result, what}`. The reference is `Run::new(None)`;
each wrong program is `Run::new(Some(<planted name>))`, the runner's `--planted <name>`.

Planted names, not `--backend` test backends: `with_backend` answers only in a `test-backends` build, and this suite
runs as `cargo test -p deep-physics-rapier --test acceptance_1786` with no feature. A planted program here is Rapier
wrong one way, reporting as `rapier3d`, which is the backend its fail names. The kit is run once on the reference
(shared by its tests) and once under each planted name.

## Names the implementer adds, exactly

Fixtures in the kit (`kit::all()`, so `behavior_fixtures` and `behavior_kit` hold them): `rope_sag`, `linear_drag`,
`spring_to_point`, `buoyancy`, `balloon_volume`, `soft_volume`, `tear`.

Planted programs, each accepted by `Run::new(Some(name))` and by `deep-physics --planted <name>`:

| Planted name | Criterion | Wrong program |
|---|---|---|
| `soft_never_steps` | AC1 | Rapier that never steps soft bodies |
| `drag_per_substep` | AC2 | the step's drag applied in each of its 4 substeps |
| `spring_without_mass` | AC3 | the body's mass left out of the spring's stiffness |
| `buoyancy_whole_sphere` | AC3 | the whole sphere counted under water once any part is |
| `balloon_drops_inflate` | AC4 | the balloon's `inflate` ratio dropped, so it holds 1.0 × |
| `tear_at_twice_strain` | AC4 | a tear at twice the declared strain |
| `spring_held_over_substeps` | AC5 | one step's spring force held across 4 substeps |

## Readings where the issue leaves a choice

- Seven fixtures, so the spring to a point is one fixture, `spring_to_point`: its answer is the swing, 0.1 m, with
  tolerance `{"m": 0.01}` (the band 0.09 m to 0.11 m), its `measured` the pass amplitude farthest from 0.1 m, and it
  fails too wherever the body doesn't pass the point in the same direction every 0.5 s within 1%, as `Orbit` fails on
  its period. So under `spring_without_mass` its fail names the period's answer 0.5 and the 1.0 s it read.
- The tracker review of November 9: the spring world runs at `substeps: 1` (the design's Force section as it stands),
  where a held force keeps the swing in the band. `spring_held_over_substeps` is then a program that steps the spring
  world over 4 substeps holding the step's force; the test reads only its swing past 0.3 m and its fail.
- Rope: `measured` is the centre particle's depth below its pins, m; answer 0.531, tolerance `{"relative": 0.05}`.
- Drag: `measured` is the body's speed at 5 s, m/s; answer 4.905, tolerance `{"relative": 0.01}`. Under
  `drag_per_substep` it reads 1.226 m/s within 0.025.
- Buoyancy: `measured` is the sphere's centre above the plane at 5 s, m, signed; answer 0, tolerance `{"m": 0.01}`.
- Balloon and soft volume: `measured` is the enclosed volume over the rest volume; answer 1.2, tolerance
  `{"relative": 0.02}`. The soft volume has no criterion of its own; it is held in AC4's reference test with the
  balloon, as the Proof's "seven fixtures passing" asks. "Naming the body": the fail's `what` names every key of the
  balloon fixture world's `soft`.
- Tear: `measured` is the step of the strip's `tear` occurrence and the row's `answer` the first step at which the kit
  measures an edge past 1.25 × its rest length, tolerance `{"steps": 1}`. Under `tear_at_twice_strain` the tear comes
  more than one step after it, and the fail names both steps.
- "Naming" is read from the row: `fixture` and `backend` fields, and the fail's `what` holding the fixture's name, the
  answer and the value read as numbers (the rope's also `5%` and the backend's name).
- "Never reported by a backend" has no planted program in the issue. It is held through the plants: a backend that
  never steps soft bodies must read the authored V's 0.600 m, and one that drops the ratio 1.0 ×, which only a
  measure from the particles' positions reads.

## Criteria → tests

| Criterion | Tests in `kit_soft.rs` |
|---|---|
| AC1 `#1786.d1d38c35` rope sag 0.531 m within 5% | `ac1_the_rope_rests_0_531_m_below_its_pins_within_5_percent_and_the_report_lists_the_sag`; planted: `ac1_a_backend_that_never_steps_soft_bodies_holds_the_authored_v_at_0_600_m_and_fails_naming_backend_fixture_answer_tolerance_and_read` |
| AC2 `#1786.4348deb9` drag 4.905 m/s within 1% at 5 s | `ac2_a_body_falling_under_linear_drag_2_reads_4_905_m_per_s_within_1_percent_at_5_s`; planted: `ac2_a_backend_applying_the_steps_drag_in_each_of_4_substeps_settles_at_1_226_m_per_s_and_fails_naming_it` |
| AC3 `#1786.73c67827` spring period 0.5 s, sphere within 0.01 m of the plane | `ac3_the_4_kg_spring_passes_its_point_every_0_5_s_and_the_buoyant_sphere_rests_within_0_01_m_of_the_plane`; planted: `ac3_a_backend_leaving_the_mass_out_of_the_springs_stiffness_reads_a_1_0_s_period_and_fails_naming_it`, `ac3_a_backend_counting_the_whole_sphere_under_water_rests_it_over_0_4_m_above_the_plane_and_fails_naming_it` |
| AC4 `#1786.0f00d019` balloon 1.2 × within 2%, tear within one step | `ac4_the_balloon_and_the_soft_volume_hold_1_2_times_their_rest_volume_within_2_percent_and_the_strip_tears_within_one_step`; planted: `ac4_a_backend_dropping_the_inflate_ratio_holds_the_balloon_at_1_0_times_and_fails_naming_the_body`, `ac4_a_backend_tearing_at_twice_the_declared_strain_writes_its_tear_late_and_fails_naming_both_steps` |
| AC5 `#1786.1557c64f` swing between 0.09 m and 0.11 m for 5 s | `ac5_the_undamped_springs_swing_stays_between_0_09_m_and_0_11_m_at_every_pass_for_5_s`; planted: `ac5_a_backend_holding_one_steps_spring_force_across_4_substeps_swings_past_0_3_m_and_fails_naming_it` |

`twins.json` names each criterion's planted programs.

## Run it

```sh
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs build --stall 720 -- cargo test -p deep-physics-rapier --locked --test acceptance_1786
```

On the Spark, inside the frame the machine's coordinator asks for (`-j 1`, a guard, a unit). No hub, network, model
or GPU; no timing. The folder runs alone (`lane.json`).

## What the implementer adds outside this folder

Nothing for the wiring: `crates/deep-physics-rapier/tests/acceptance_1786.rs` is part of this suite. The tests reach
`deep_physics_rapier::runner::Run` (`new(Option<&str>) -> Option<Run>`, `line(&str) -> String`) and `serde_json`.
The fixtures and planted names above are the implementer's to add.

## On the base

See `BASE-FAILURE.txt`.
