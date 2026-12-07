# #4235 criterion 3, blind redraft 3: the arm turned at 90°/s

> A 1 kg body at the end of a 1 m arm that a hinge's velocity motor turns at 90°/s reads
> v² ÷ r = 2.467 m/s² within 2%, pointing at the hinge within 2°, at every step of its third
> second

Written blind from issue #4235, the design sections it links (The physics module; Physics
output) and the base commit d9aba5856. No implementation of the issue was read.

## What was read

- The issue's scope: `read: acceleration`, a vector in m/s², and `read: acceleration_size`,
  its length, as `speed` is beside `velocity`; both sample, average and keep as other reads do.
- `crates/deep-canvas-physics/src/doc.rs` (joint kinds, joint ends `a`/`b` with
  `frame_a`/`frame_b` `{anchor, axis}`, motor `{mode, target, max_torque, hz}`),
  `doc/reads.rs` (the reads, `sample`), `reading.rs` (a sampled output's rows `{t, v}`, one
  every `sample` steps, `t` the flicks of step k), `crates/deep-physics-rapier/src/runner.rs`
  (`Run::new`, `Run::answer`, the `bake` call and its `frame_rate`), `lib.rs` (a hinge's
  velocity motor is Rapier's acceleration-based motor, target in °/s; a fixed joint;
  `collide_connected` off by default), and `kit/fixtures.rs` (`hinge_motor`: a 10 kg bar of
  1 m pivoted at its end on a velocity motor of 90°/s, 1,000 N·m, 10 Hz, reaches 90°/s in
  half a second).
- `tests/acceptance/4234/contact_force.rs` for how a suite bakes through the runner.

## Surface

`deep_physics_rapier::runner::Run`: `Run::new(None)` and `Run::answer` with
`{"call": "bake", "world", "steps": 360, "frame_rate": "60/1"}`, and the reply's
`outputs.series`. Every output is `{from: "bob", read, sample: 1}`, so its series holds one row
`{t, v}` a step; a row's step is its `t` over the first row's `t` (step 1).

## The world

A 120 Hz world with 4 substeps and no gravity. The arm is its own dynamic body: a box 1 m × 0.1 m
× 0.1 m of density 1,000 (10 kg), centred at (0.5, 0, 0), hinged to the world at the origin about
+Y by joint `pin` with the kit's `hinge_motor` motor (velocity, target 90, max_torque 1,000,
hz 10). The 1 kg body `bob`, a sphere of radius 0.05 m with `mass: 1`, sits at (1, 0, 0), the
arm's end, held there by a fixed joint `end` from the arm's anchor (0.5, 0, 0) to the bob's
centre. So r = 1 m, v = π/2 m/s and v² ÷ r = π²/4 = 2.4674 m/s².

Why this world: the backend's velocity motor scales by the driven body's own inertia about its
centre, so a bob alone on a massless offset spins up slowly; earlier drafts' bodies were still
spinning up in their third second. Here the motor drives an arm with real inertia, as in the
kit's fixture, and the bob rides on it. No gravity keeps load off the motor and keeps the bob's
acceleration the centripetal one alone.

## Choices where the issue leaves one

- The third second is steps 241..=360 at 120 Hz (the kit's step rate); the bake runs 360 steps.
- The premise is its own test, through the base's `speed` read: the bob moves at π/2 m/s within
  0.5% at every step 241..=360. It passes at the base, so the world meets the criterion's
  premise before any acceleration is read.
- The direction to the hinge at step k is the hinge minus the bob's `position` output at step k.
  The 2° bound is the criterion's; the difference of two steps' velocities points at the hinge
  from half a step back, 0.375° at 90°/s and 120 Hz, well inside it.
- The acceleration check is one function returning its failures, each naming the output, the
  step, the value read and the value expected; a refused bake is a failure.
- Frame rate 60/1 so the planted twin bites.

## Probe numbers

Unit i4235p1 baked this world and five variants at the base and read the bob's `speed` over
steps 241..=360 (target π/2 = 1.570796 m/s, 0.5% band 1.562942..1.578650):

| candidate | min..max over 241..=360 |
| --- | --- |
| this world: 10 kg arm, motor hz 10, no gravity | 1.570672..1.570694 |
| arm of 100 kg | 1.570675..1.570716 |
| motor hz 30 | 1.570744..1.570766 |
| gravity −9.81 along the hinge axis | 1.570672..1.570694 |
| arm of 1,000 kg | 1.570685..1.570709 |
| 8 substeps | 1.570719..1.570761 |

Every candidate holds within 0.01%, so this world's body is at speed from its second second on
(1.570685 at step 120). The full table is in `BASE-FAILURE.txt`.

## Planted twin

`Run::new(Some("acceleration_over_frame"))` divides the velocity change by the frame's length
(1/60 s) in place of the step's (1/120 s), so it reads about 1.23 m/s², half. The third test
asserts the check fails on it with a message naming `acceleration_size`, a read of 1.2… and the
expected 2.4674. At the base that planted name is unknown and `Run::new` returns none, so the
test fails at its `expect`.

## How it runs

`cargo test -p deep-physics-rapier --test acceptance_4235_redraft3`, wired by
`crates/deep-physics-rapier/tests/acceptance_4235_redraft3.rs`. See `lane.json`.

## Tests

- `the_body_on_the_arm_moves_at_a_quarter_turn_a_second_at_every_step_of_its_third_second`:
  the premise; passes at the base.
- `the_body_on_the_arm_reads_v_squared_over_r_toward_the_hinge_at_every_step_of_its_third_second`:
  the criterion; fails at the base, whose check refuses the `acceleration` reads.
- `a_reading_over_the_frame_in_place_of_the_step_fails_naming_the_output_and_both_values`: the
  planted twin; fails at the base, which plants no such fault.
