# Acceptance tests for #4233: static and kinetic friction

Written first, blind, from issue #4233 (title, opening paragraph, Scope, six acceptance criteria and Proof line), the
design sections it links (The physics module; Contact material; Physics: behavior kit) and base commit `74cdf84fb`
(main), by a job that never saw an implementation, a diff of one, or any other worktree, branch, stash or pull
request. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of
this job (design: Dogfooding).

## What was read

- The issue, its criteria's IDs by `scripts/proof-change.mjs`'s rule (`criterionId`), and
  `node scripts/design-section.mjs --issue 4233`.
- At the base, for surfaces only: `crates/deep-canvas-physics/src/kit.rs` (`Fixture`, `Measure::Travel`,
  `Tolerance`, `run`, `Planted`, the row's `fixture`, `measured`, `result`, `what`), `kit/fixtures.rs` (`slope`,
  `slope_hold`), `kit/small.rs` (`small_stack`), `small.rs` (the `physics.small_body` lint), `doc.rs` (the
  contact-material reader, which refuses an unknown field), `track.rs`; `crates/deep-physics-rapier/src/lib.rs`
  (`Twin`, `Rapier`), `belt.rs` (its kit tests), `inputs.rs` (`launch`), `runner.rs` (`Run::new`, `Run::answer`:
  `check`, `bake`), `runner/timeline.rs` (`seek`, `determinism` and its continuation probe), `runner/contact.rs`
  (`planted`, `warned`), `runner/kit.rs` (`behavior_kit`), `scripts/physics-wasm32.mjs`.
- For form: `tests/acceptance/4240`, `4401`, `2317`, `2241`, and `crates/deep-physics-rapier/tests/acceptance_4401.rs`.

## The surface

- The behavior kit: `kit::run` over `Fixture`s with `Measure::Travel`, on `Rapier { twin, ..Rapier::default() }`, as
  `belt.rs`'s tests run it. The fixtures in `friction.rs` are this suite's own copies of the issue's worlds, so the
  tests don't depend on the names the implementer gives the kit's fixtures.
- The runner `deep_physics_rapier::runner::Run`: `check` (refusals and the lint), `bake`, `seek`, `determinism`.
- The kit's data `kit::all()`, and on wasm32 `node scripts/physics-wasm32.mjs` answering `{"call":"behavior_kit"}`.

## Readings where the issue leaves a choice

- The field is `friction_static`, as drafted. A rename needs a blind redraft.
- The box: half 0.25 m, density 8 kg/m³ (1 kg), both on material `m` with `friction: 0.4`, `friction_static: 0.6`,
  combine `geometric`, the base's `slope` geometry (a static ramp of half `[10, 0.1, 2]` turned −θ about z), `sleep:
  false`, `checkpoint: {every: 60}`, and an input `nudge` of kind `launch` on `block`.
- "Moves less than 1 mm": the kit's `Travel` from its start after the last step. 5 s is step 600; the slopes' 3 s is
  step 360.
- "A `launch` at 1 s": a track entry at step 120 of `{linear: 0.5 m/s × (cos 30°, −sin 30°, 0)}`. "2 s later" is
  step 360; the answer 0.5·2 + ½g(sin 30° − 0.4 cos 30°)·4 = 4.013 m is read as `Travel` from the start, which the
  box at rest leaves under 1 mm.
- "The step after the launch": step 121, the first state the launch has acted on. The seek bakes 240 steps with a
  store, seeks `to: 121` and plays on to 240; every step hash from the restored step on equals the straight bake's.
  `physics.determinism` runs at `at_times: [121.5 / 120]`, which the runner floors to step 121, so its continuation
  probe of `nudge` starts there.
- "Names the fixture and what it read": the kit row fails and its `what` holds the fixture's name and its
  `measured` value. "Names the step": a seek failure starting `step <k>`, and a determinism failure with a `step`.
- The 33° answer 9.234 m is the issue's; the 30° hold is under 1 mm in 3 s.
- AC3, "refused at check": the runner's `check` reply holds a non-warning issue whose `what`, `fix`, `path` or
  `code` together hold `friction_static`, `0.4` and `0.5` (friction 0.5, friction_static 0.4). Friction 0.4 with
  0.6 and 0.5 with 0.5 must check without a refusal.
- AC3, "step hashes byte-identical to the merge base's": every `kit::all()` world that sets no `friction_static`,
  and the two recorded goldens' worlds (`docs/evidence/2010` and `2012`, baked for their golden's step count), each
  baked through the runner with its fixture's track and steps. A reading is `hashes <sha256 of the step_hashes
  array>`, or `refused <sha256 of the reply>`. `base-readings.json` holds every reading at the base (below). A world
  at the base must still be there and read the same; a world new since the base isn't judged. The recorded goldens'
  own hashes are replayed by `tests/acceptance/2012`, reused here.
- AC5: #2308's `small_stack` taken from `kit::all()`, with a material `grip` (0.4 / 0.6) on a static 0.1 m box `pad`
  at (1, 0.05, 1), out of the stack's reach. "With it set": the cubes moved to a copy of their material with
  `friction_static: 0.6`; each of `cube1`…`cube5` must be named (in `ids` or `body`) by a `physics.small_body`
  warning whose text names `friction_static`, and the world without it on the cubes raises none.
- AC6, "once": every name in `kit::all()` is unique, and at least four fixtures set `friction_static` (the box at
  rest, the nudged box, the two slopes). "On macOS arm64": the native kit on those fixtures, `INCONCLUSIVE:` on any
  other machine. "In the wasm32 build": `behavior_kit` through `scripts/physics-wasm32.mjs`, its `target`
  `wasm32-unknown-unknown`, each of those fixtures' rows `pass`.

## Criteria → tests

| Criterion | Tests |
|---|---|
| AC1 `#4233.7f2c3166` box at rest < 1 mm in 5 s; nudged 4.013 m within 1% in 2 s; two planted wrappers fail naming fixture and reading | `friction.rs`: `ac1_a_box_on_a_30_degree_slope_holds_at_rest_for_5_s_and_slides_4_013_m_in_2_s_after_a_nudge`; twins: `ac1_the_planted_wrapper_holding_a_sliding_pair_by_the_static_value_lets_the_nudge_die_out_and_fails`, `ac1_the_planted_wrapper_holding_a_resting_pair_by_the_kinetic_value_slides_from_rest_and_fails` |
| AC2 `#4233.cca36ded` 30° holds < 1 mm in 3 s; 33° slides 9.234 m within 2% | `friction.rs`: `ac2_the_box_set_at_rest_holds_on_30_degrees_and_slides_9_234_m_in_3_s_on_33_degrees`; twins: `ac2_each_planted_wrapper_fails_one_of_the_two_slopes` |
| AC3 `#4233.a02808c0` static below kinetic refused naming field and values; worlds without it hash as at the base | `friction.rs`: `ac3_a_friction_static_below_friction_is_refused_at_check_naming_the_field_and_both_values`; `hashes.rs`: `ac3_every_kit_world_and_recorded_golden_world_without_friction_static_steps_to_the_base_hashes`, and the judge's twin `ac3_the_judge_catches_slope_hold_stepped_at_another_friction` |
| AC4 `#4233.d642e84b` seek after the launch equals playing; physics.determinism passes with a probe there; planted end-state slip diverges naming the step | `friction.rs`: `ac4_a_seek_to_the_step_after_the_launch_equals_playing_and_physics_determinism_passes_with_a_probe_there`; twin: `ac4_the_planted_wrapper_reading_the_slip_from_the_steps_end_state_diverges_after_the_seek_naming_the_step` |
| AC5 `#4233.c3693a0b` small stack without the field stands beside a material with it; with it, `physics.small_body` warns per cube naming the field | `friction.rs`: `ac5_five_1_cm_cubes_without_friction_static_stand_in_a_world_where_another_material_sets_it`, `ac5_the_cubes_setting_friction_static_raise_physics_small_body_as_a_warning_naming_each_cube_and_the_field` |
| AC6 `#4233.d21e18a0` fixtures in the kit once; Rapier passes them on macOS arm64 and wasm32 | `friction.rs`: `ac6_the_kit_holds_the_friction_static_fixtures_once_and_rapier_passes_them_natively_on_macos_arm64`, `ac6_rapier_built_for_wasm32_passes_the_kits_friction_static_fixtures` |

## Run it

```sh
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs build --stall 720 -- cargo test --locked -p deep-physics-rapier --test acceptance_4233 --test acceptance_4233_hashes
```

Inside the frame the machine's coordinator asks for (grant, `-j 1`, a unit with its memory caps and disk guard).
No hub, network, model or timing. The AC6 native test runs on the reference Mac; on another machine it reads
`INCONCLUSIVE:`. The AC6 wasm32 test runs `node scripts/physics-wasm32.mjs`, which builds the crate for
wasm32-unknown-unknown. The folder runs alone (`lane.json`).

## What the implementer adds outside this folder

1. `crates/deep-physics-rapier/tests/acceptance_4233.rs`:
   ```rust
   #[rustfmt::skip]
   #[path = "../../../tests/acceptance/4233/friction.rs"]
   mod acceptance_4233;
   ```
2. `crates/deep-physics-rapier/tests/acceptance_4233_hashes.rs`:
   ```rust
   #[rustfmt::skip]
   #[path = "../../../tests/acceptance/4233/hashes.rs"]
   mod acceptance_4233_hashes;
   ```
   No `Cargo.toml` entry: both are auto-discovered integration tests of `deep-physics-rapier`.
3. Two new variants of `deep_physics_rapier::Twin`: `Twin::SlidingHeldByStatic` (holds a sliding pair by the
   static value) and `Twin::RestingHeldByKinetic` (holds a resting pair by the kinetic value), each run by the kit
   as `Rapier { twin, ..Rapier::default() }`.
4. A planted runner name `slip_read_from_end_state`, which `Run::new(Some(..))` accepts, for the wrapper that reads
   the slip from the step's end state (for example a `Twin::SlipFromEndState` set in `runner/contact.rs`'s
   `planted`).
5. The contact-material field `friction_static` (drafted name) read by the check, and the kit fixtures setting it
   in `kit::all()`.
6. The tests reach only public items: `deep_canvas_physics::kit::{all, run, Fixture, Measure, Planted, Tolerance}`,
   `deep_canvas_physics::backend::Backend`, `deep_physics_rapier::{Rapier, Twin}`,
   `deep_physics_rapier::runner::Run` (`new`, `answer` with `check`, `bake`, `seek`, `determinism`, and the
   `behavior_kit` call on wasm32) and `deep_canvas::canon::sha256_hex`. A fix keeps those names and shapes.

## Filling base-readings.json

`base-readings.json` holds only a seed, `{"seed-of-the-base-reading": ""}`. With wiring 2 added at the change's
merge base with main (AC3's base), run `cargo test --locked -p deep-physics-rapier --test acceptance_4233_hashes ac3_every_kit_world`. It
fails on the seed and prints one line starting `READINGS `. Write that line's JSON object, keys sorted, into
`base-readings.json`. Take it at the base, never at the change: readings taken from an implementation prove nothing.
`hashes.rs` names nothing the issue adds, so it compiles at the base; `friction.rs` doesn't (see `BASE-FAILURE.txt`).

## Redraft 1

At base commit `74cdf84fb` too, `friction.rs:108` failed to compile with E0451: `kit_rows` built the backend as
`Rapier { twin, ..Rapier::default() }`, and struct update syntax from outside the crate needs every field of
`Rapier` visible, while only `twin` is public. `kit_rows` now builds `Rapier::default()` and then sets its public
`twin`. No other line, value or judge changed. Item 3 of "What the implementer adds" means the same backend, built
this way.

## Redraft 2

Against main `f78424ba8`, `friction.rs:69` failed to compile with E0063: #4234 added a public field to
`kit::Fixture`, `lifts: Vec<(&'static str, f64, u64)>`, and `Fixture` has no `Default`, so `travel_fixture`'s
literal must name it. It now sets `lifts: Vec::new()`, as it already sets `ramps` and `moves`: none of the suite's
worlds lifts a body. No other line, value, judge, world, tolerance or test name changed. Every other public type the
suite names from `kit.rs` (`Measure::Travel`, `Tolerance`, `Planted`, `run`, `all`, the report's `results`) and from
`deep-physics-rapier` (`Rapier::default()` with its public `twin`, `Run::new`, `Run::answer`) reads as before at
`f78424ba8`; `hashes.rs` builds no `Fixture` and is unchanged. The suite was written from `74cdf84fb` and that stays its
base for what was read. "Filling base-readings.json" named `74cdf84fb` as where to take the readings; it now names
the change's merge base with main, which AC3 judges against: main changed the kit after `74cdf84fb` (#4234 added
lifts), so readings from `74cdf84fb` could differ from the merge base's for reasons that aren't #4233's.

## On the base

See `BASE-FAILURE.txt`: not run (no grant for this job). It gives each test's expected base reading, read from the
base's code.

## Redraft 3

The lint gate (`cargo clippy --keep-going -D warnings --all-targets`) refused two places in `friction.rs`, test target
`acceptance_4233`. `const SIDE: f64 = 0.01;` was never used (dead_code) and is gone; no line read it. AC6's native
test asserted on `cfg!(all(target_os = "macos", target_arch = "aarch64"))`, a compile-time constant
(clippy::assertions_on_constants). It now reads the machine at run time, comparing `std::env::consts::OS` and
`ARCH` with `("macos", "aarch64")`, and panics when they differ. Off macOS arm64 the test still fails at run time with
the same message, `INCONCLUSIVE: {AC6}'s native leg runs on macOS arm64, and this machine is another`; on macOS arm64
it goes on to the same rows and assertions. The test's name, that message, every other value, judge, world, tolerance
and test name are unchanged, and `hashes.rs` is unchanged.
