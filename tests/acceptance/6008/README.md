# Acceptance tests for #6008: spin_lift turns a sphere's velocity about its own spin

A curl, a float, a ball with no spin beside drag alone, the refusals at check, and the `curl` and `float` fixtures in
the behavior kit.

Written first, blind, from issue #6008 as saved for this job on December 17, 2026 (title, state and body; it has no
comments), the design's physics sections and base commit `1c7685a413` ("Merge pull request #6023 …"), by a job that
never saw an implementation; no other worktree, branch, pull request or issue was read. The implementer doesn't edit
these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

## What was read

- The issue, and its body alone for the criterion IDs, each worked as `scripts/proof-change.mjs`'s `criterionId` works it.
- `docs/canvas-primitives.md`: Force; Physics: behavior kit. `docs/technical-design.md`: The physics module's Joint and
  force and Behavior kit; Criteria to tests, both ways; Wrong programs; Dogfooding. AGENTS.md and CONTRIBUTING.md.
- At the base, for surfaces only: the suites `191/`, `1931/` (README, helpers, ac3, ac5, ac6, `twins.json`), `2242/`
  (all of it) and `2308/helpers.ts`; `crates/deep-canvas-physics/src/{doc.rs, doc/laws.rs, doc/vehicle.rs,
  doc/character.rs, caps.rs, kit.rs, kit/laws.rs, kit/fixtures.rs}`; `crates/deep-physics-rapier/src/{main.rs, laws.rs,
  runner.rs, runner/kit.rs, runner/laws.rs}`; `scripts/physics-wasm32.mjs`, `scripts/proof-change.mjs`,
  `scripts/proof-runs.mjs` (`twins.json`), `scripts/lanes.mjs` and `scripts/alone-lint.mjs` (`lane.json`).

At the base `deep-physics` checks and bakes a world, answers `backend`, `behavior_fixtures` and `behavior_kit`, takes
`--planted <name>` and, in a `test-backends` build, `--backend <name>`. Its reader refuses a force whose kind is
`spin_lift` with `out_of_range` at `forces/<ID>/kind`, so every world of this suite is refused there, the legal ones
too; its kit holds no `curl` or `float`; it knows none of this suite's planted names or its test backend.

## The surface under test

`deep-physics` JSON lines, one reply a line: `check`, `bake` (with `read: ["ball"]`, `bodies.ball[k]` the state after
step k and `step_hashes[k]` its hash), `backend`, `behavior_fixtures`, `behavior_kit`. `--planted <name>` in the
release build, `--backend <name>` in the `test-backends` build, and `node scripts/physics-wasm32.mjs` for wasm32.
Everything marked **(mine)** is a name or a reading this job chose; the implementer builds it as `helpers.ts` writes it.

## The worlds (mine)

Each is the kit's world (`kit/fixtures.rs` `world()`: 120 Hz, 4 substeps, gravity (0, −9.81, 0), mode dynamic,
capacity {bodies 32, shapes 32, joints 4, contacts 128, particles 0}) with contact material `m` {friction 0,
restitution 0, density 1000}. The ball is body `ball`: dynamic, one sphere `ball` of radius 0.11 m, `mass` 0.43, at the
origin, `sleep: false`. The force is `lift: {kind: {spin_lift: {coefficient: 0.003}}, applies_to: ["ball"]}`.

| World | Ball | Forces |
|---|---|---|
| `curlWorld(v, spin)` | `gravity_scale: 0`, velocity linear [v, 0, 0], angular [0, spin, 0] deg/s; v 25 or 12.5, spin 2880 or 1440 | `lift` |
| `floatWorld()` | gravity on, linear [g·m ÷ (S·\|ω\|) = 27.9735, 0, 0], angular [0, 0, 2880] | `lift` |
| `draggedWorld(lifted)` | `gravity_scale: 0`, linear [25, 0, 0], angular [0, 0, 0] | `drag: {kind: {drag: {quadratic: 0.0015}}}` on the ball, and `lift` when lifted |
| `refusalWorld(on, coefficient)` | `ball` at [0, 1, 0] beside `crate` (box half 0.2), `pill` (capsule r 0.1, half_height 0.3), `cart` (kind vehicle, its one shape a sphere of r 0.5, one wheel) and `walker` (kind character, one capsule) | `lift` with `coefficient`, on body `on` |

## The fixtures (mine)

| Fixture | World | Steps | Measured | Answer | Tolerance | caps |
|---|---|---|---|---|---|---|
| `curl` | `curlWorld(25, 2880)` | 600 | the radius of the circle through the ball's built position and its positions after steps 300 and 600, m | m·v ÷ (S·\|ω\|) = 71.2882 | `{"relative": 0.01}` | `["spin_lift"]` |
| `float` | `floatWorld()` | 240 | of the ball's heights after steps 1 to 240, the one farthest from its built height, less that height, m | 0 | `{"m": 0.01}` | `["spin_lift"]` |

The kit's data (`behavior_fixtures`) holds each once with this world (numbers within 1e-12), these steps, answer,
tolerance and caps. Its row (`behavior_kit`) on the reference backend reads `pass`, its `measured` agrees within 1e-6
(relative above 1) with this suite's reading of a `bake` of the same world on the same program, and it lists beside it:

- `curl`: `speed`, of the ball's speeds after steps 0 to 600 the one farthest from 25 m/s; `side`, the ball's z when it
  is 20 m along +X, on the straight line between the two steps around that place, m (−2.863 due). It fails when that
  speed is more than 0.1% off, its text naming the `speed`, and when the side isn't −2.863 m within 1%, its text
  naming `+Z` when the ball is on that side.
- `float`: `along`, the ball's x after step 240, m (55.95 due, within 0.5%); on a fail, `step`, the first step whose
  height is more than 0.01 m from the built height, its text naming the `height` and `step <n>`.

A fail's text names the backend and the fixture (design: Physics: behavior kit).

## The wrong programs

| Name | How it runs | What it must do |
|---|---|---|
| `spin_lift_v_cross_w` **(mine)** | `--planted`, release | turns the velocity in the sense of v × ω, the law's sense reversed: criterion 1's v × ω and criterion 3's wrong sense are this one program |
| `spin_lift_force_held` **(mine)** | `--planted` | pushes S (ω × v), worked at the step's start, as a plain force held over the step, so the speed grows |
| `spin_lift_v_squared` **(mine)** | `--planted` | a law in v²: the turn S × (\|v\| ÷ 25 m/s) × \|ω\| × dt ÷ m a step, the same as the law at 25 m/s |
| `spin_lift_pushes_along_v` **(mine)** | `--planted` | the law, plus a push of S × \|v\| × v N along the velocity (S read per metre), there with no spin too |
| `kit_without_spin_lift_fixtures` **(mine)** | `--planted` | the kit with `curl` and `float` taken out, every other fixture kept |
| `claims_spin_lift` **(mine)** | `--backend`, `test-backends` build | the reference backend as a candidate under this name, its caps() claiming `spin_lift` |

## Criteria to tests

| Criterion | File | Tests |
|---|---|---|
| `#6008.de382fa1` the curl | `ac1-curl.test.ts` | 25 m/s within 0.1% at every step for 5 s, a circle of 71.29 m within 1%, 2.863 m toward −Z at 20 m within 1%; `spin_lift_v_cross_w` curls on the same circle toward +Z, the judge and the kit's `curl` row failing naming `+Z`; `spin_lift_force_held` passes 25.025 m/s, the judge and the row failing naming the speed |
| `#6008.19a0c657` speed and spin | `ac2-speeds.test.ts` | 35.64 m and 6.140 m at 12.5 m/s, 142.58 m at half the spin, within 1%; `spin_lift_v_squared` circles at 71.29 m at 12.5 m/s and the judge fails naming the radius |
| `#6008.5bfd8486` the float | `ac3-float.test.ts` | within 1 cm of its launch height for 2 s and 55.95 m along within 0.5%; `spin_lift_v_cross_w` drives it down, the judge and the kit's `float` row failing naming the height and the step |
| `#6008.14eac382` no spin | `ac4-no-spin.test.ts` | the same `step_hashes` at every one of 600 steps as under drag alone; `spin_lift_pushes_along_v` differs and the comparison names the first step |
| `#6008.5164f8e2` refusals | `ac5-refusals.test.ts` | a box, a capsule, a vehicle body (its shape a sphere, so only its kind refuses it), a character body and a coefficient of −0.003 each refused at check naming the body or `coefficient`, its bake refused with no state, beside the same world with `spin_lift` on the sphere at 0.003 taken |
| `#6008.0d13a897` the kit | `ac6-kit.test.ts` | the report on macOS arm64 and on wasm32 lists `curl` and `float` passing, measured beside answer and tolerance; `claims_spin_lift` is admitted and passes both, and with `kit_without_spin_lift_fixtures` it is refused before any fixture runs, naming `spin_lift` |

Not tested: the Scope's line that the law sums with drag and gravity in the step, which no criterion holds to a number
past the float (gravity) and the no-spin run (drag).

## Run them

```sh
npm ci   # once, if node_modules is missing
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  sh scripts/lease cargo build --locked -j 6 --release -p deep-physics-rapier --bin deep-physics
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  sh scripts/lease cargo build --locked -j 6 -p deep-physics-rapier --bin deep-physics --features test-backends
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  sh scripts/lease cargo rustc --locked -j 6 -p deep-physics-rapier --lib --crate-type cdylib --target wasm32-unknown-unknown
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node scripts/throttle.mjs test --wait 240 -- \
  node node_modules/vitest/vitest.mjs run --root tests/acceptance/6008 --no-file-parallelism --testTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/6008/tsconfig.json
```

Each file builds what it runs once through #191's `prebuild` (a no-op after the builds above): the release build, and
for `ac6-kit.test.ts` the `test-backends` build and wasm32.
