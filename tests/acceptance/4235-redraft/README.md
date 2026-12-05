# #4235, criterion 3: the arm's acceleration (blind redraft)

> A 1 kg body at the end of a 1 m arm that a hinge's velocity motor turns at 90°/s reads v² ÷ r = 2.467 m/s² within 2%, pointing at the hinge within 2°, at every step of its third second

Written from the issue, the design sections `node scripts/design-section.mjs --issue 4235` prints (The physics module, Physics output) and the base commit 0590d3c01b19b5c1234f5aa3fb9c933498ec9903, with no implementation of #4235 seen.

## What was read

- `crates/deep-canvas-physics/src/doc.rs`: the world, body, joint, end (`frame_a`/`frame_b` `anchor`, `axis`) and motor fields (`mode`, `target`, `max_torque`, `hz`, `damping_ratio`).
- `crates/deep-canvas-physics/src/doc/reads.rs` and `reading.rs`: the read names, and that an output with `sample` gives rows `{t, v}`, one every `sample` steps from step 1, `v` a number or a three-number vector.
- `crates/deep-physics-rapier/src/runner.rs`: `Run::new(None)`, `Run::answer` and the `bake` call (`world`, `steps`, `frame_rate`), whose reply carries `outputs.series`.
- `crates/deep-physics-rapier/src/lib.rs`: a hinge's motor is Rapier's `RevoluteJointBuilder` motor, `MotorModel::AccelerationBased`, `motor_velocity(target in rad/s, c)` with c = 2 ζ (2π hz), and `motor_max_force(max_torque)`.
- `crates/deep-canvas-physics/src/kit/fixtures.rs` (`hinge_motor`, `hinged`) and the bake test in `crates/deep-physics-rapier/src/channels.rs`, for the world document's shape.

## The surface

`deep_physics_rapier::runner::Run::answer` with `{"call": "bake", "world", "steps": 360, "frame_rate": "60/1"}`, the call the `deep-physics` binary answers, and the reply's `outputs.series`.

## The world, and why it turns at 90°/s

- 120 steps a second, 4 substeps, gravity (0, 0, 0). One dynamic 1 kg ball (a 0.1 m sphere, `mass: 1`, `sleep: false`) at (1, 1, 0).
- A hinge `arm` from the world at (0, 1, 0) to the ball's local point (−1, 0, 0), both axes +Y: the ball's centre is held 1 m from the hinge and turns about the vertical through it.
- Its motor: `mode: velocity`, `target: 90` (deg/s), `max_torque: 1000`, `hz: 10`, the values of the behavior kit's `hinge_motor` fixture, which the backend already holds to 90°/s by step 60. With the acceleration-based model the motor pulls the turn rate toward 90°/s at c = 4π × 10 ≈ 126 /s, so it settles within a tenth of a second; with no gravity, no damping (the default 0) and nothing to touch, nothing turns it back, so by its third second it turns at the target and the ball moves at v = π/2 m/s on a 1 m circle: v² ÷ r = π²/4 = 2.467 m/s².
- Gravity is left out so the joint carries no weight and the arm doesn't sag: the only acceleration is the turn's, and the hinge's point is exactly the centre of the circle.

## Readings where the issue leaves a choice

- "Every step of its third second": the steps that end in (2 s, 3 s], steps 241 to 360 at 120 Hz; with `sample: 1` row i is step i + 1, so rows 240 to 359.
- "Reads … within 2%": both the length of `acceleration` and `acceleration_size` are within 2% of 2.467 m/s².
- "Pointing at the hinge within 2°": the angle between `acceleration` and the way from the body's `position` at that step to the hinge's point (0, 1, 0) is at most 2°. A step's change of velocity points at the hinge from half a step back, 90°/120/2 = 0.375° off, inside the 2°.
- The first test reads the base's own `speed` and `position` to show the world does what the criterion asks of it (π/2 m/s within 1%, a 1 m arm within 1 cm) through the same steps; it passes at the base, and a failure there means the world, not the reading, is wrong. The second test is the criterion.

## How it runs

`crates/deep-physics-rapier/tests/acceptance_4235_redraft.rs` wires `arm.rs` in as an integration test:

    cargo test -p deep-physics-rapier --test acceptance_4235_redraft

Run it alone, in a capped unit, as `lane.json` says.
