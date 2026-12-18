# Spike #4242: two weights over a pulley in dynamic mode, three ways

Issue #4242 asks whether gear, rack and pulley joints can leave kinematic mode. It measures three ways against
(m1 − m2) g ÷ (m1 + m2) before deciding. This spike reads them on main at `9df3de1ee`, on Rapier 0.36.1 at 120 Hz
and 4 substeps. The machine is a reference Mac, a Mac17,10 (Apple M5 Max, 18 cores), shared with other sessions.
The proof is `tests/acceptance/4242/`, written blind from the issue before this spike. The probe is in
[`spikes/4242/`](../../../spikes/4242/README.md), every number below is in `record.json`, the worlds each run
stepped are in `worlds/`, and the raw replies are in `raw/`.

**What it reads.**

- **The coupling inside one articulation is exact.** Before the 20:1 light weight reaches the pulley, it gives the
  heavy weight 3.2700, 6.5400 and 8.8757 m/s² with no stretch. It gives the gear pair's second hinge -4.1667
  rad/s², 0.000% off. Its seek to step 30 equals play, and a step costs 5.81 µs.
- **The force of the wrapper's own is as exact on a free pulley and costs nothing.** A step costs 1.48 µs, against
  1.44 for the two weights unjoined. But it can't see the step it comes before. At 20:1 the peg stops the light
  weight and the force keeps pulling, so the string stretches 118 mm. On the gear pair it reads the motor's torque
  a step late, 0.059% under.
- **The rope can't be both light and stiff at 120 Hz.** Its best of 126 settings misses by 1.2% to 3.7%, stretches
  71 to 207 mm and drifts 6% to 12% of the fall. It can't turn a hinge.
- **Recommendation: the coupling**, for gear, rack and pulley. The design line that these joints run only in
  kinematic mode is put to the owner below.

## How the readings were taken

- **The fixture.** Weights m1 and m2 = 1 kg, spheres of 0.05 m held at their centres, hang 1 m below ground
  points 2 m up and 0.5 m apart. They are released at rest at 2:1, 5:1 and 20:1 and run 60 steps (0.5 s). One
  static peg of friction 0 sits at the pulley in every way: a cylinder of radius 0.24 m across the string's plane.
  Every way's world is a `physics.world@1` document in `worlds/`, named `<way>-<m1>-1.json`.
- **Rope.** A rope of `soft@1` from one weight's centre over the peg to the other's, its ends pinned to the
  weights, `tension_only`, checked by `deep_canvas_physics::check` and stepped by the wrapper. Its particles skip
  the weights by collision group. Its setting is the best of a sweep of 126: particle masses from 1 g to 200 g, 9 to
  71 particles, and stretch damping 0, 0.1 and 1, all at 120 Hz, the most the check allows at 120 Hz × 4 substeps.
  The best, by its worst error over the three ratios, is 11 particles of 20 g with damping 0. The sweep is in
  `raw/rope-sweep.json`.
- **Force.** Rapier's own world, with the integration parameters the wrapper sets, and a `pulley` joint in the
  document read for its ground points. Before each step it works out the string's tension from the state the last
  step left. That tension holds the string's length and its rate, with a 10 Hz spring that closes drift. It never
  pushes, and it is applied along each straight run. The gear pair's force works out the coupling torque the same
  way, with the motor's torque from the last step.
- **Coupling.** The same world with both weights on sliders, along their strings, from one fixed root. Both sliders
  are in one articulation, and Rapier's `MultibodyDofCoupling` holds the second coordinate at -1 ÷ `ratio` times the
  first. The gear pair's two hinges are articulated from one root and coupled at `ratio` -0.5. The articulation's
  own damping is set to 0. A run with the engine's 0.1 N·m·s/rad left on is kept as a note.
- **Each table value** is worked from the record's samples, as the issue names them:
  - acceleration: a least-squares parabola through the heavy weight's heights at all 61 samples;
  - stretch: the most `|heavy − ground_heavy| + |light − ground_light|` moves from its start;
  - drift: the change in the two weights' kinetic and potential energy, as a share of m1 g times the heavy weight's
    fall.
  The last column repeats the fit over the steps before either weight first touches the peg.
- **Seek.** The rope's is the runner's own: a `bake` kept in a store, then `seek` to step 30, which restores the
  checkpoint at step 16. The force and coupling ways encode Rapier's world at step 16 with `postcard`, decode it
  into a fresh world and step to 30. Each compares the step hash at 30 with play's.
- **Step time.** The fixture alone at 2:1, 200 runs of 60 steps, each step timed alone. Two baselines are timed the
  same way: the same two weights unjoined, through the wrapper and on Rapier's own world. The load is the machine's
  one-minute load at the start and end of each.

## The pulley

| way | ratio | a (m/s²) | answer (m/s²) | error | greatest stretch (mm) | energy drift (% of the fall) | before the peg: steps, a, error |
|---|---|---|---|---|---|---|---|
| rope | 2:1 | 3.1484 | 3.270 | -3.718% | 70.81 | -5.865% | all 60 |
| rope | 5:1 | 6.2956 | 6.540 | -3.737% | 124.70 | -11.999% | all 60 |
| rope | 20:1 | 8.7733 | 8.876 | -1.154% | 206.64 | -8.624% | 57, 8.7736, -1.150% |
| force | 2:1 | 3.2700 | 3.270 | 0.000% | 0.00 | -0.207% | all 60 |
| force | 5:1 | 6.5400 | 6.540 | 0.000% | 0.00 | -0.332% | all 60 |
| force | 20:1 | 8.4340 | 8.876 | -4.976% | 118.13 | -54.572% | 52, 8.8757, -0.000% |
| coupling | 2:1 | 3.2700 | 3.270 | -0.000% | 0.00 | -0.622% | all 60 |
| coupling | 5:1 | 6.5400 | 6.540 | -0.000% | 0.00 | -0.995% | all 60 |
| coupling | 20:1 | 4.3595 | 8.876 | -50.883% | 12.41 | -42.806% | 52, 8.8757, -0.000% |

- **20:1 meets the peg.** In 0.5 s the ideal light weight at 20:1 rises 1.11 m, past the pulley 1 m above it. Every
  way's light weight touches the peg before step 60: the force and coupling ways at step 53, the rope's at step 58.
  From there the full-run reading is the peg's, not the string's.
  - The coupling's two weights rebound from the peg together. For one step its string is 12.4 mm long, while the
    contact and the coupling share the step; then it is exact again.
  - The force way's light weight slides around the peg while its force keeps pulling. Its string stretches 118 mm.
- **The drift is a step offset, not lost energy.** The force way's is the first-order offset of one 1/480 s
  substep: -(m1 − m2) ÷ m1 × (1/480 s) ÷ 0.5 s, which is 0.208% and 0.333% at 2:1 and 5:1, as read. The coupling's
  is three times as large. Both give the exact acceleration.
- **The rope is soft or heavy.** `soft@1`'s stiffness is the particle mass × (2π × hz)², and hz stops at 120. With
  1 g particles (71 of them) its strings stretch 2.2 m and its error is +9% to +160%. With 100 g to 200 g particles its own
  mass swings the error from -214% to +7%. Neighbours of the best setting miss by 4% to 20%.

## Seek and step time

| way | seek to step 30 against play | step hash at 30 | µs a step | median µs | p95 µs | load at start | load at end |
|---|---|---|---|---|---|---|---|
| rope | equal | `5ec09c8cb0e89173` | 10.424 | 8.500 | 10.333 | 36.07 | 36.07 |
| force | equal | `53de631f5ab1414b` | 1.477 | 1.416 | 1.542 | 36.07 | 36.07 |
| coupling | equal | `393171ef70c6b5c8` | 5.810 | 5.333 | 6.542 | 36.07 | 36.07 |
| plain wrapper | no seek | | 1.998 | 1.791 | 2.125 | 36.07 | 36.07 |
| plain engine | no seek | | 1.439 | 1.291 | 1.500 | 36.07 | 36.07 |

- **Every seek equals play at every ratio.** The 5:1 and 20:1 seeks also equal play, and so do the gear pair's
  seeks in the force and coupling ways (`seek_notes`). The force way's state is all in the engine's world: its
  force is worked out again before each step. The coupling is part of the articulation, which `postcard` carries.
- **What a step costs.** The force way adds 0.04 µs to the two weights unjoined on the engine. The coupling adds
  4.4 µs, the articulation's solve. The rope's step goes through the wrapper, which adds 0.56 µs to the unjoined
  pair, so its string costs about 8.4 µs. These are single readings at a load of 36 on 18 cores, not budgets.

## The gear pair

Two discs on hinges joined 2:1: the second turns at -0.5 × the first. The first is a disc of 2 kg and 0.2 m, so
I_a = 0.04 kg·m². The second is a disc of 4 kg and 0.4 m, so I_b = 0.32 kg·m². A velocity motor capped at 1 N·m
turns the first. The second hinge's worked answer is -0.5 × 1 ÷ (0.04 + 0.25 × 0.32) = -4.1667 rad/s².

| way | second hinge (rad/s²) | worked (rad/s²) | error | greatest coupling miss (rad) |
|---|---|---|---|---|
| rope | A rope over a peg of friction 0 turns no hinge: it slides over the peg without torque, so it can't join two hinges. | | | |
| force | -4.1642 | -4.1667 | -0.059% | 7.5e-4 |
| coupling | -4.1667 | -4.1667 | 0.000% | 5.1e-8 |
| coupling, damped 0.1 | -3.2214 | -4.1667 | -22.687% | 4.7e-8 |

- **The force way's 0.059% is the motor's lag.** It works out the coupling torque before the step from the motor's
  torque in the step before.
- **Damping changes the answer.** With the engine's damping of 0.1 N·m·s/rad on each turning coordinate, which
  `caps()` declares today, the second hinge reads 22.7% under. A hinge a coupling joins must be undamped.

## What each way can't do

- **Rope:**
  - It can't be light and stiff at once. Its stiffness is its particle mass × (2π × 120 Hz)² at most, so a string a
    fifth of the light weight's mass still stretches 7 to 21 cm.
  - It can't turn a hinge, so there is no gear or rack.
  - It costs 8 µs a step for 11 particles.
- **Force:**
  - It can't see the step it comes before. A contact, a limit or a motor inside the step is missed: the peg at
    20:1, and the gear's motor one step late.
  - It holds its length with a 10 Hz spring, so a push it doesn't know of opens the string until the spring closes
    it.
  - It lets a weight swing and a string go slack, and costs nothing measurable.
- **Coupling:**
  - It joins two coordinates of one articulation only: both hinges or sliders must be `articulated` from one root.
  - Its pulley's weights ride sliders, so they can't swing. It is two-sided, so the string can't go slack, and
    `length_min` and `length_max` have no counterpart.
  - It is a velocity constraint with a position bias, not a shared coordinate. A contact that strikes one end opens
    it for a step: 12.4 mm at 20:1.
  - The engine damps turning coordinates at 0.1 N·m·s/rad, which a coupled hinge must not keep.
  - It costs 4.4 µs a step for one pulley.

## Recommendation

The coupling inside one articulation, for gear, rack and pulley joints in dynamic mode:

- It is the only way that is exact with contacts and motors in the same step: 0.000% on the gear pair and on every
  pulley before the peg.
- Its seek equals play.
- Its cost is a few microseconds a joint.

The force way is as exact only while nothing else pushes, and the joints this unlocks are mostly driven by motors.
The rope can't hold the fixture.

What the following task adds is drafted in [`draft.md`](draft.md):

- the fields `of`, `ratio`, `articulated` and `pulley`;
- the kit fixtures `coupled/pulley_2_1`, `coupled/pulley_5_1`, `coupled/pulley_20_1`, `coupled/gear_pair_2_1` and
  `coupled/rack_pinion`;
- this `caps()` sentence, in place of "It runs gear, rack, pulley and path joints only in kinematic mode.":

> It runs a gear, rack or pulley joint in dynamic mode only as a coupling of two coordinates of one articulation, held exactly and never slack, and runs path joints only in kinematic mode.

## Proposed design lines, put to the owner

The design says, in [canvas-primitives](../../canvas-primitives.md)'s Joint semantics:

> Gear, rack, pulley and path run only in kinematic mode, because Rapier lacks them (it couples gears only inside one articulated chain, and no gear is articulated yet), so `caps()` refuses them in dynamic mode, naming the joint.

This spike proposes:

> Gear, rack and pulley run in dynamic mode as a coupling of two coordinates of one articulation, which Rapier holds exactly and never slack: a gear's `of` names two articulated hinges, a rack's an articulated hinge and slider, and a pulley's two articulated sliders, all in one articulation; any other gear, rack or pulley, and every path, runs only in kinematic mode, so `caps()` refuses it in dynamic mode, naming the joint.

The same change reaches two more lines:

- In the technical design, "Gear, rack and pinion, pulley and path work in kinematic mode only." would read "Gear,
  rack and pinion and pulley also work in dynamic mode, as a coupling inside one articulation; path works in
  kinematic mode only."
- The declared sentence "An articulated joint's turning coordinates are damped at 0.1 N·m·s/rad, the engine's own,
  which no world field sets; a sliding one's aren't." would end "; a sliding one's aren't, nor is one a gear or rack
  couples."

The owner accepted these lines on Dec 16, 2026. The following task, filed from [`draft.md`](draft.md) as #5917,
changes them with `caps()`.

## What isn't read

- **No rack ran.** A rack couples a hinge's angle to a slider's position, the same coupling across two kinds of
  coordinate. The draft's `coupled/rack_pinion` proves it.
- **The force and coupling ways ran on Rapier's own world.** They used the wrapper's integration parameters, not
  the wrapper itself. A wrapper step adds 0.56 µs to the unjoined pair.
- **Path joints, couplings across two articulations, and a second machine** are not read.
