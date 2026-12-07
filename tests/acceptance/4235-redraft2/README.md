# Acceptance tests for #4235, criterion 3: a body on an arm reads v² ÷ r pointing at the hinge

A blind redraft of the third criterion of issue #4235 (acceleration as a reading), written from the issue, the design
sections it links and base commit `0590d3c01` (`0590d3c01b19b5c1234f5aa3fb9c933498ec9903`, main), by a job that
never saw an implementation, a diff of one, any other worktree, branch, stash or pull request, or any other folder
under `tests/acceptance/4235*`. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes
to a blind redraft of this job (design: Dogfooding).

The criterion, ID `#4235.4d9496d5` by `scripts/proof-change.mjs`'s rule:

> A 1 kg body at the end of a 1 m arm that a hinge's velocity motor turns at 90°/s reads v² ÷ r = 2.467 m/s² within
> 2%, pointing at the hinge within 2°, at every step of its third second

## What was read

- The issue (`gh issue view 4235`) and its design sections through `node scripts/design-section.mjs --issue 4235`:
  the physics module, and canvas primitives' Physics output (`sample`, a series' `{t, v}` rows).
- `AGENTS.md`; at the base, for surfaces only: `crates/deep-physics-rapier/src/runner.rs` (`Run::new`,
  `Run::answer`, the `bake` call, `rate`, `take`), `runner/vehicle.rs` (`outputs`),
  `crates/deep-physics-rapier/src/lib.rs` (how a hinge and its motor are built, `spring`),
  `crates/deep-canvas-physics/src/doc.rs` (world, body, joint and motor fields), `doc/reads.rs` (`READS`,
  `Output::valued`, the refusal of an unknown read), `reading.rs` (`series`: a sampled output's rows),
  `occurrence.rs` (`step_flicks`), `kit/fixtures.rs` (`hinged`, `hinge_motor`).
- `tests/acceptance/4401` for the folder's form and `crates/deep-physics-rapier/tests/acceptance_4401.rs` for the
  wiring.

## The surface

`deep_physics_rapier::runner::Run`: `Run::new(None)` and `Run::answer` with the JSON call the `deep-physics` binary
answers, `{"call": "bake", "world", "steps": 360, "frame_rate": "60/1"}`. The tests read the reply's
`outputs.series`: three outputs of the body, each with `sample: 1`, give one row `{t, v}` per step, `t` in flicks
(705,600,000 a second): `acceleration` (a vector), `acceleration_size` (a number) and `position` (a vector).

## The world, and why it turns the body at 90°/s

- Step rate 120 Hz with 4 substeps (the kit fixtures' rate), 360 steps: three seconds.
- One dynamic body `bob`: a 0.05 m sphere with `mass: 1` (1 kg), at (1, 2, 0), `sleep: false`, no damping (the
  world default, 0).
- The 1 m arm is the hinge `arm` itself: from `world` at its anchor (0, 2, 0) to `bob` at its local anchor
  (−1, 0, 0), both axes +Y. A massless arm, so the body's own 1 kg is all that turns and r is the 1 m from the hinge
  to the body's centre.
- The motor: `{"mode": "velocity", "target": 90, "max_torque": 1000, "hz": 10}`, the kit's `hinge_motor` fixture
  values, which the base's behaviour kit holds at 90°/s within 1% by 0.5 s on a heavier 5 kg bar. The backend builds
  it as Rapier's acceleration-based velocity motor at `deg(90)` = π/2 rad/s with damping 2ζω = 2·1·2π·10 ≈ 126 /s, so
  a gap from the target speed shrinks by e^(−126 t): gone within a tenth of a second. Spinning the body up from rest
  takes I·Δω ÷ t, about 1 kg·m² × 1.57 rad/s × 126 /s ≈ 200 N·m at most, under the 1,000 N·m cap.
- Gravity is (0, 0, 0). About the vertical axis gravity applies no torque anyway, so it can't slow the turn; zero
  takes away the joint's hold against weight as a second source of step-to-step velocity change, so the only
  acceleration is the turn's. With no damping and nothing else to resist the turn, the motor holds π/2 rad/s exactly
  through the third second: v = π/2 m/s at r = 1 m, v² ÷ r = π²/4 = 2.4674 m/s².

## Readings where the issue leaves a choice

- "Every step of its third second": the steps whose time t is in (2 s, 3 s], steps 241 to 360 at 120 Hz: 120 rows.
  Each test requires all 120 rows of its output there; a missing row, a missing value or a NaN fails.
- "2.467 within 2%": |a| (the length of `acceleration`'s vector), and `acceleration_size`, each within 2% of the
  issue's 2.467. One test for each read, both from the same world.
- "Pointing at the hinge within 2°": the angle between the step's `acceleration` and the vector from the body's
  `position` at that same step to the hinge's point (0, 2, 0). The difference of two steps' velocities points at the
  hinge from the arc's midpoint, half a step back, 0.375° from the direction at the step's end: inside the 2°.
- Expected values are the issue's: 2.467 m/s², 2%, 2°; no planted twin, since this criterion names none.

## Run it

```sh
cargo test --locked -p deep-physics-rapier --test acceptance_4235_redraft2
```

The wiring is `crates/deep-physics-rapier/tests/acceptance_4235_redraft2.rs`, three lines that include `arm.rs`.
The folder runs alone (`lane.json`). Its base run is in `BASE-FAILURE.txt`.
