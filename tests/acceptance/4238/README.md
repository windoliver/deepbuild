# Acceptance tests for #4238: the behavior kit holds at the step rates a world may choose

The kit's fixtures at 60, 240 and 480 Hz as well as 120, on Rapier 0.36.1, each with a row of the report; what the
reference can't hold declared in `caps()`, and a world at such a rate warned by `document.validate`.

Written first, blind, from issue #4238 (title, opening paragraph, Scope, five acceptance criteria, Proof line; it has no
comments) through `gh issue view 4238`, the design sections `node scripts/design-section.mjs --issue 4238` prints, and
base commit `0c4a8e6a2` (main), by a job that never saw an implementation, a diff of one, or any other worktree, branch,
stash or pull request. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind
redraft of this job (design: Dogfooding).

## Redraft

A first draft read the four-rate rows from the plain `{"call": "behavior_kit"}`. The coordinator disputed it before
any implementation existed: suites at the base that are never edited hold that plain call as it is, among them
`tests/acceptance/191/ac1-reference-kit.test.ts` (its verdict `pass`, no row failing, each row's answer and tolerance
the same as `behavior_fixtures`' data), `191/ac8-budgets.test.ts` (the plain call under 60 s, release and wasm32) and
some 25 others that find a row by its fixture alone. This issue keeps failing rows at 60 and 240 Hz and gives the free
fall a different answer at each rate, so the plain call can't carry the four-rate run without breaking them. This
redraft reaches the four-rate run through the same calls with a `rates` field, and leaves the plain calls as the base
has them; the wasm32 leg passes the same call through `scripts/physics-wasm32.mjs`. It also moves criterion 5's
native timing from the suite's own debug process to the release runner, as 191's criterion 8 times the kit. The
other choices are the first draft's.

## What was read

- The issue; its criteria's IDs worked as `scripts/proof-change.mjs`'s `criterionId` works them; the design sections
  Behavior kit, Physics: behavior kit and World and backend `physics.world@1`. AGENTS.md.
- For form: `tests/acceptance/1786` (README, `lane.json`, `kit_soft.rs`, `BASE-FAILURE.txt`, `twins.json`) and its
  wiring `crates/deep-physics-rapier/tests/acceptance_1786.rs`; `tests/acceptance/2242` and `191`'s helpers for the
  wasm32 runner.
- For surfaces, at the base: `crates/deep-physics-rapier/src/runner.rs` (`Run::new`, `line`, the `check` call),
  `src/runner/kit.rs` (`backend`, `behavior_fixtures`, `behavior_kit`, planted kits, test backends), `src/planted.rs`,
  `src/runner/validate_warnings.rs`; `crates/deep-canvas-physics/src/kit.rs` (the report row, `Report::json`),
  `kit/fixtures.rs`, `kit/small.rs`, `src/caps.rs` (`RAPIER3D.declared`); `scripts/physics-wasm32.mjs`; the Cargo
  features of `deep-physics-rapier` and how `scripts/lanes.mjs` runs `cargo test --workspace`.

What the base already does, which these tests don't credit: `behavior_kit` runs every fixture once at the rate its
world holds (120 Hz, the small things 480 Hz) and its rows carry no `rate`; `free_fall`'s answer is ½ g t² = 4.905 m
within 1%; `caps()`'s declared list is `deep_canvas_physics::caps::RAPIER3D.declared`, which no runner call answers.

## The surface

`deep_physics_rapier::runner::Run`, in process, through `line`:

- `{"call": "behavior_fixtures", "rates": [60, 120, 240, 480]}`: the four-rate run's fixtures, `{name, world, answer,
  tolerance, caps, ...}`, one entry per name at least (the first entry of a name is the one read).
- `{"call": "behavior_kit", "rates": [60, 120, 240, 480]}`: the four-rate report, `{backend, verdict, target,
  results}`, each row read here by `fixture` and `rate` (a number, Hz) and its `measured`, `answer`, `tolerance`,
  `result` (`pass | fail`, or another result for a row left out) and `what`.
- The plain `{"call": "behavior_fixtures"}` and `{"call": "behavior_kit"}` are read by no test here; they stay as the
  base answers them, held by 191 and the suites after it. At the base, a call's `rates` field is ignored, so these
  tests read the plain answer there and fail on its rows' missing `rate`.
- `{"call": "check", "world": <document>}`: `{ok, issues}`, the warning read as an issue with `check:
  "document.validate"`, `severity: "warning"` and a `what` naming the fixture and the rate.
- `caps()`'s declared list: `deep_canvas_physics::caps::RAPIER3D.declared`, the sentences themselves (a public const of
  the interface crate, a dependency of the package these tests are in).
- The wasm32 build: `node scripts/physics-wasm32.mjs`, the same JSON lines on stdin, from the checkout's root.
- The release runner (criterion 5 only): `cargo build --locked --release -p deep-physics-rapier --bin deep-physics`,
  then `target/release/deep-physics` (or under `CARGO_TARGET_DIR`) with the four-rate call on stdin.

The reference is `Run::new(None)`; each wrong program is `Run::new(Some(<planted name>))`, the runner's
`--planted <name>`.

Planted names, not `--backend` test backends: `with_backend` answers only in a `test-backends` build, and this suite
runs in the preflight's `cargo test --workspace`, which builds no feature of `deep-physics-rapier` beyond its defaults,
so a test backend would be missing there and its tests would fail for that alone. The issue's "test backend that wraps
Rapier and halves every bounce at 60 Hz" is therefore the planted program `bounce_halved_at_60`, Rapier wrong one way,
reporting as `rapier3d`. A planted program takes one name, so the planted validate is named for both its parts.

## Names the implementer adds, exactly

The `rates` field on `behavior_fixtures` and `behavior_kit`, and the fixture `ccd/bounce_min` in the four-rate run's
fixtures (whether the plain kit holds it too is the implementer's, so long as 191 still passes): `bounce_min`'s world
with its ball's `ccd: true` and `caps: ["ccd"]`, answer 0.25 m.

Planted programs, each accepted by `Run::new(Some(name))` and by `deep-physics --planted <name>`:

| Planted name | Criterion | Wrong program |
|---|---|---|
| `kit_runs_every_rate_at_120` | AC2 | a kit that runs every rate's world at 120 Hz, labelling its rows 60, 120, 240 and 480 |
| `kit_keeps_120_free_fall_answer` | AC3 | a kit that keeps 120 Hz's free-fall answer, ½ g h² N (N + 1) at 120 Hz, at 60 Hz |
| `bounce_halved_at_60` | AC4 | Rapier that halves every bounce at 60 Hz (the issue's test backend) |
| `validate_warns_at_no_rate` | AC4 | `bounce_halved_at_60`'s backend with a `document.validate` that warns at no rate |

## Readings where the issue leaves a choice

- "Each fixture that doesn't fix its own rate": a fixture whose world in the four-rate `behavior_fixtures` holds `step_rate: 120`, the
  kit's rate. Each runs (`pass` or `fail`) at all four rates. A fixture whose world holds another rate (the small
  things' 480 Hz) fixes its own; at the other rates it has a row whose `what` names it and says why. Substeps don't
  fix a rate: the force laws at 1 substep and the rope still run at four rates.
- The report's rows: one per fixture and rate, `rate` a number in Hz. "The report is attached with every fail listed":
  every `fail` row's `what` names its fixture and its rate.
- "A `ccd` ball's" bounce: the issue's probe built the min rule's ball (restitution 0.5) and the max rule's ball with
  `ccd`; the min rule's is the one the criterion names, as the fixture `ccd/bounce_min`, its answer e²h = 0.25 m.
- "Pass at the kit's 3%" is read from `measured` (within 3% of 0.25 m), not from `result`, so a tolerance moved for a
  declared cause doesn't count as passing at 3%. Otherwise a sentence of `RAPIER3D.declared` holds "Hz", the rate as a
  number and the miss as a percentage within 0.15 points of |0.25 − measured| ÷ 0.25 (for example "3.5%").
- The planted kit at 120 Hz "reports four equal readings per fixture": every fixture run at all four rates reads one
  `measured` at all four. "And fails, naming the fixture": the report's `verdict` is `fail`, and `free_fall`'s rows at
  60, 240 and 480 Hz, whose answers differ from 120 Hz's, fail naming `free_fall` and the rate. The test also holds that
  the reference's `bounce_min` reads differently at 60 Hz than the planted kit does.
- The free fall: the answer at each rate is ½ g h² N (N + 1), h = 1 ÷ (4 × rate), N = 4 × rate, so 4.92544, 4.91522,
  4.91011 and 4.90755 m at 60, 120, 240 and 480 Hz, held to 1e-9; the reading within 2e-5 m of it; the row passes. The
  tolerance the row carries is the implementer's; the planted kit's 10 mm miss (4.92544 read against 4.91522, held at
  9.7 to 10.7 mm) must fail, so it must be under 10 mm.
- The warning: for each fixture with a `fail` row, its own world from the four-rate `behavior_fixtures` with `step_rate` set to each
  rate is checked. At a rate whose row fails, some `document.validate` warning's `what` names the fixture (as a whole
  name, not inside `ccd/bounce_min`) and the rate; at a rate whose row passes, no warning names it. A row left out names
  no condition either way. The reference holds this for whatever its report lists; the halving program holds it for
  the five bounce fixtures at 60 Hz, with `bounce_max` at 60 Hz warned and at 120 Hz quiet. "Halves every bounce": each
  bounce at 60 Hz reads at most 0.55 × its answer (halving the height or the speed both do).
- "A planted validate that warns at no rate fails on it": the same warning check, run on `validate_warns_at_no_rate`,
  reports `bounce_max` at 60 Hz unwarned.
- The time (AC5), per backend and target: the one backend a build can choose is the reference, Rapier 0.36.1. The
  budget is held as 191's criterion 8 holds the kit's 60 s, against what a build ships, not against the test's own
  debug build: on macOS arm64 the release `deep-physics` the test builds, timed from its start to its reply to the one
  four-rate call (report target `aarch64-apple-darwin`); in the wasm32 build, `node scripts/physics-wasm32.mjs` run
  once with a `backend` call (which builds it, as the script builds it, the repo's one wasm32 build) and then timed on
  a second run whose one call is the four-rate kit (node's start, cargo finding the build fresh, the module's load and
  the kit), its report naming target `wasm32-unknown-unknown`. Each report must run `free_fall` at four rates, and each
  run must take under 240 s; one run each, its reading printed. Both are ignored off macOS arm64, since the criterion
  names the reference Mac; "in the local preflight" is this suite's place in `cargo test --workspace`. Cargo runs the
  suite's tests on parallel threads, so the timed run may sit beside the planted kits' runs; the test doesn't wait for
  a quiet machine, and a reading over 240 s under load is rerun alone before it is called a miss.

## Criteria → tests

| Criterion | Tests in `kit_rates.rs` |
|---|---|
| AC1 `#4238.92827523` four rates, a row each, none left out unsaid | `ac1_every_fixture_has_a_row_at_60_120_240_and_480_hz_and_each_one_at_120_hz_runs_at_all_four`, `ac1_every_fail_in_the_kits_report_names_its_fixture_and_its_rate` |
| AC2 `#4238.136b2157` min-rule and `ccd` bounce pass at 3% or are declared; planted kit at 120 Hz | `ac2_the_min_rule_bounce_at_60_and_240_hz_and_the_ccd_ball_at_60_hz_pass_within_3_percent_or_are_declared_with_rate_and_miss`; planted: `ac2_a_kit_running_every_rates_world_at_120_hz_reads_four_equal_values_per_fixture_and_fails_naming_the_fixture` |
| AC3 `#4238.9ba9a93d` the discrete free fall within 2e-5 m; planted 120 Hz answer | `ac3_the_free_falls_answer_at_each_rate_is_half_g_h2_n_n_plus_1_and_the_kits_reading_is_within_2e_5_m_of_it`; planted: `ac3_a_kit_keeping_120_hzs_free_fall_answer_at_60_hz_misses_by_10_mm_and_fails_naming_it` |
| AC4 `#4238.325f4809` the warning per row, none without; halving backend; planted validate | `ac4_each_fixture_and_rate_the_reference_report_lists_out_of_tolerance_warns_on_a_world_at_that_rate_and_no_other`, `ac4_a_backend_halving_every_bounce_at_60_hz_has_its_row_out_of_tolerance_and_the_warning_naming_fixture_and_rate`; planted: `ac4_a_validate_that_warns_at_no_rate_fails_on_the_halving_backends_row` |
| AC5 `#4238.4ef9223c` under 4 minutes on macOS arm64 and wasm32 | `ac5_the_kits_run_at_four_rates_in_the_release_runner_on_macos_arm64_takes_under_4_minutes`, `ac5_the_kits_run_at_four_rates_in_the_wasm32_build_takes_under_4_minutes` |

No `twins.json`: the merge base is each test's wrong program; the planted programs above are reached by name.

What no test here holds: the Proof's attached report and declared sentences are the implementer's to attach; the
time on any other machine than the reference Mac.

## Run it

```sh
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs build --stall 720 -- cargo test -p deep-physics-rapier --locked --test acceptance_4238
```

Node 24 and cargo on `PATH` for criterion 5's tests, which build the release runner and the wasm32 module themselves. No hub, network, model or GPU. The folder runs alone (`lane.json`).

## What the implementer adds outside this folder

Nothing for the wiring: `crates/deep-physics-rapier/tests/acceptance_4238.rs` is part of this suite. The tests reach
`deep_physics_rapier::runner::Run` (`new(Option<&str>) -> Option<Run>`, `line(&str) -> String`),
`deep_canvas_physics::caps::RAPIER3D` and `serde_json`. The fixture and planted names above are the implementer's to
add.

## On the base

See `BASE-FAILURE.txt`.
