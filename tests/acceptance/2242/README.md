# Acceptance tests for #2242: rolling, free spin and rest inside a sensor in the behavior kit

Written first, blind, from issue #2242 (its opening, Scope, five criteria, Proof and Runs on lines), the design sections
`node scripts/design-section.mjs --issue 2242` prints, and the base commit `d44f7c9a0` (worktree at its merge child
`2c6e26588`, which adds only #4610's lint files), by a job that never saw an implementation. No other worktree, branch
or pull request was read. The implementer doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft.

## What was read

- The issue and the design: Behavior kit, Physics: behavior kit, Body `body@1`, Occurrence list.
- At the base, for surfaces only: `tests/acceptance/191/helpers.ts`, `2308/helpers.ts`, `2317/` (README, helpers,
  `ac5-kit.test.ts`, `twins.json`, `lane.json`, `tsconfig.json`), `2240/twins.json`; `crates/deep-canvas-physics/src/kit.rs`
  (`Fixture`, `Measure`, `one`, `run`, `tolerance_text`), `kit/fixtures.rs` (`world`, `slope`, `drop_world`), `doc.rs` and
  `doc/dims.rs` (body fields, `inertia`, `rot`, `cylinder`), `backend.rs` (`BodyState`); `crates/deep-physics-rapier/src/main.rs`,
  `runner/kit.rs` (`TEST_BACKENDS`, `planted`), `runner/dims.rs` (`inertia_ignored`), `lib.rs` (`Twin`, `id`, the written
  inertia); `scripts/physics-wasm32.mjs`, `scripts/proof-change.mjs` (criterion IDs), `scripts/lanes.mjs` (`lane.json`).

## The surface under test

`deep-physics` JSON lines: `behavior_fixtures`, `behavior_kit`, `bake`; `--planted <name>` in the release build;
`--backend <name>` in the `test-backends` build; `node scripts/physics-wasm32.mjs` for wasm32. Everything marked
**(mine)** is a name this job chose; the implementer builds it exactly as written in `helpers.ts`.

### The fixtures (mine), at the kit's world (`kit/fixtures.rs` `world()`: 120 Hz, 4 substeps, g 9.81, its capacity)

| Fixture **(mine)** | World | Steps | Measured | Answer | Tolerance |
|---|---|---|---|---|---|
| `roll_sphere` | static `ramp` box half [20, 0.1, 2] at pos −0.1·n, rot [0, 0, −30]; dynamic `ball`, sphere r 0.25, at 0.25·n, `sleep: false`; material `m` friction 0.6, restitution 0, density 1000 on both; n = (sin 30°, cos 30°, 0) | 240 | distance `ball`'s centre moved from its built place after step 240, m | ½ × 5/7 × g sin 30° × 2² = 7.00714 | `{"relative": 0.01}` |
| `roll_cylinder` | the same with `roller`, cylinder r 0.25, `half_height` 0.25, pose rot [90, 0, 0] (axis across the slope) | 240 | the same of `roller` | ½ × 2/3 × g sin 30° × 2² = 6.54 | `{"relative": 0.05}` |
| `roll_hoop_inertia` | `roll_sphere`'s world, `ball` with `inertia` [I, I, I], I = 1000 × 4/3 π r³ × r² = 4.0906154 | 240 | as `roll_sphere` | ½ × ½ × g sin 30° × 2² = 4.905 | `{"relative": 0.01}` |
| `spin_long_axis` | one dynamic `spun`, box half [0.5, 1, 1.5], `mass` 60, at [0, 5, 0], `gravity_scale` 0, `damping` {linear 0, angular 0}, `sleep: false`, `velocity` {linear [0,0,0], angular [0, 0, 180]}; material `m` friction 0.5 | 1200 | `spun`'s turn rate (size of `angular`, deg/s) after the step among 1..1200 farthest from the answer | 180 | `{"relative": 0.001}` |
| `spin_tumble_size` | the same, angular [90, 180, 45] | 1200 | size of the world angular momentum L = R·I·Rᵀ·ω (I the box's own: diag(65, 50, 25) kg·m², ω in rad/s, R from `rot`) after the step among 1..1200 farthest from the answer, kg·m²/s | \|I ω₀\| = 188.3728 | `{"relative": 0.005}` |
| `spin_tumble_turn` | the same world | 1200 | the largest angle, deg, between L after a step (1..1200) and L as built | 0 | `{"deg": 1}` |
| `sensor_rest` | static `floor` box half [10, 0.1, 10] at [0, −0.1, 0]; dynamic `crate` box half [0.5, 0.5, 0.5] at [0, 0.7, 0], `sleep: true`; static `plate` with shape `zone` box half [1.5, 1.5, 1.5], `sensor: true`, at [0, 1, 0]; material `m` friction 0.5 | 840 | count of `sensor_exit` rows of `crate` and `plate` in the run; the row also carries `step`, the first such row's step (null when none), and the fail text says `step <n>`; it fails too unless there is one `sensor_enter` before `crate`'s first `rest` | 0 | `{"steps": 0}` |

The kit's data (`behavior_fixtures`) holds each once with this world (numbers within 1e-12), these steps, answer and
tolerance; its row (`behavior_kit`) on Rapier reads `pass`, and its `measured` agrees within 1e-6 (relative above 1)
with this suite's own reading of a `bake` of the same world on the same program (`helpers.ts`: `readOf`).

### The wrong programs

| Name | How it runs | What it must do |
|---|---|---|
| `double_inertia` **(mine)** | `--backend`, test build, kit name `double_inertia` | Rapier, every dynamic body with twice its shapes' inertia |
| `no_friction` **(mine)** | `--backend` | Rapier, every contact's friction 0 |
| `inertia_ignored` (the base's, #2098) | `--planted`, release | reads a body's `inertia` and keeps its shapes' |
| `angular_damping_005` **(mine)** | `--backend` | Rapier, every body's angular damping 0.05/s whatever the world declares |
| `no_gyroscopic` **(mine)** | `--backend` | Rapier with the gyroscopic term off for every body |
| `sensor_drops_sleepers` **(mine)** | `--backend` | Rapier, a sensor's overlaps with a sleeping body dropped, writing `sensor_exit` on the step it sleeps |

A test backend's caps are the base's `TEST_CAPS`; none of these fixtures needs a cap.

## Criteria to tests

| Criterion | File | Tests |
|---|---|---|
| `#2242.7d5d17e5` rolling | `ac1-rolling.test.ts` | Rapier passes `roll_sphere` (7.007 m, 1%) and `roll_cylinder` (6.540 m, 5%); `double_inertia` fails `roll_sphere` reading 5.450 m within 1%, its text naming the backend, the fixture, the answer, `1%` and the reading; `no_friction` fails it reading 9.810 m within 1% |
| `#2242.f3f28650` declared inertia | `ac2-declared-inertia.test.ts` | Rapier passes `roll_hoop_inertia` (4.905 m, 1%); `inertia_ignored` fails it reading 7.007 m within 1%, naming the fixture, the answer and the reading |
| `#2242.75759b2a` free spin | `ac3-free-spin.test.ts` | Rapier passes `spin_long_axis`; `angular_damping_005` fails it reading 180·e^(−0.5) = 109.18°/s within 1%, naming the fixture |
| `#2242.87160903` momentum | `ac4-angular-momentum.test.ts` | Rapier passes `spin_tumble_size` and `spin_tumble_turn`; `no_gyroscopic` fails `spin_tumble_turn` reading more than 10°, naming the fixture and the angle |
| `#2242.6c73063d` rest in a sensor | `ac5-sensor-rest.test.ts` | Rapier passes `sensor_rest` and its bake holds one `sensor_enter`, then `rest`, and no `sensor_exit`, with 600 steps of sleep in the run; on `sensor_drops_sleepers` the bake's first `sensor_exit` is on the `rest` step and the kit row fails with `step` that step, its text saying `step <n>` |
| Runs on: wasm32 (all five) | `wasm32.test.ts` | all seven fixtures pass in the wasm32 build, report target `wasm32-unknown-unknown` |

The native legs run on whatever machine runs the suite (the Runs on line: any machine the reference backend builds on).
Not tested: the Scope's `caps()` sentence about a cylinder rolling slow, which no criterion names.

## Run them

```sh
npm ci   # once, if node_modules is missing
NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node node_modules/vitest/vitest.mjs run --root tests/acceptance/2242 --no-file-parallelism --testTimeout=3600000
node node_modules/typescript/bin/tsc -p tests/acceptance/2242/tsconfig.json
```

Builds (each once per file through #191's `prebuild`): `cargo build --locked --release -p deep-physics-rapier --bin deep-physics`;
`cargo build --locked -p deep-physics-rapier --bin deep-physics --features test-backends` (files with a test backend);
`node scripts/physics-wasm32.mjs` (wasm32.test.ts). Under this machine's rules, run inside the granted build unit.
`tsc` was not run by this job: the worktree had no `node_modules`.
