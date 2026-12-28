# Acceptance tests for #4295: a motor's torque falls with its speed

Written first, blind, from issue #4295 (title and body: opening paragraph, Runs on line, Scope, seven acceptance
criteria and Proof line), the design sections it links (The physics module; Joint `joint@1`; Body `body@1`: vehicle;
Physics: behavior kit) and base commit `6db2698b7` (`6db2698b70c0a4aee6a0b06311b66c83618152ea`, a merge whose first
parent is `bb228c4b5`), by a job that never saw an implementation, a diff of one, or any other worktree, branch, stash
or pull request. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft
of this job (design: Dogfooding).

## Files, one per criterion

| File | Criterion | Tests |
|---|---|---|
| `ac1-spin-up-curve.test.ts` | `#4295.26e61919`: the 0.5 kg·m² flywheel with `stall` 2 N·m and `free_speed` 20 rad/s reads 12.642 rad/s at 5 s and 17.293 at 10 s within 1%; the same motor capped at 2 N·m reads 20 rad/s at 5 s | 2 |
| `ac2-loaded-wheel.test.ts` | `#4295.08a7b7a4`: under 0.981 N·m it reads 10.190 rad/s within 1% at 30 s; planted `motor_cap_held_at_stall` reads 20 and fails, naming the output and both values | 2 |
| `ac3-back-driven.test.ts` | `#4295.5f19f599`: under 2.5 N·m it reads −5.000 rad/s within 1% at 30 s; planted `motor_cap_never_past_stall` keeps gaining speed backwards and fails | 2 |
| `ac4-step-rates.test.ts` | `#4295.2c83f226`: the spin-up, loaded and back-driven readings at 60, 240 and 480 Hz | 1 |
| `ac5-motor-torque.test.ts` | `#4295.1fae2244`: the motor's own torque reads 2 N·m after the first step and 0.981 N·m at 30 s, loaded | 1 |
| `ac6-vehicle-drive.test.ts` | `#4295.ae5be9f4`: the 1,000 kg vehicle with a drive of stall 2,000 N and free speed 20 m/s reads 12.642 m/s 10 s on, level, and tops out at 11.45 m/s up 5°, within 3% | 2 |
| `ac7-check-and-unchanged.test.ts` | `#4295.230f9f4d`: the refusals name their joint's field, the lint names the 0.001 kg·m² motor, and a world whose motors all write a cap bakes the merge base's bytes | 2 |
| `helpers.ts` | the worlds, the runner, the readings and the judges, over `../191/helpers.ts` (imported read only) | |
| `twins.json`, `lane.json`, `tsconfig.json` | criteria 2 and 3 to their planted names; why the folder runs alone; the type-check | |
| `BASE-FAILURE.txt` | the suite run once at the base | |

## The surface under test

- The debug `deep-physics` runner, #191's `shipped` build (JSON lines in, one reply a line): `bake` with
  `frame_rate: "<rate>/1"` (one sample before the first step, then one after each step), reading
  `outputs.series.<id>`; with `store`, the record `<store>/<key>.json` and the reply's `key`; `check`, reading
  `issues[].code` and `issues[].path`.
- `deep-physics --planted <name>` on the shipped build, with this suite's two names.
- Criterion 7's bytes: #191's `release` build of this checkout, and #191's `mergeBasePhysics`, a release
  `deep-physics` built from `git merge-base HEAD origin/main` exported by `git archive` into
  `target/acceptance-191-base/<sha>/` with its own `CARGO_TARGET_DIR` there.

## Names this suite chooses

- A motor's pair: `motor: {mode: velocity, target, stall, free_speed, hz, damping_ratio}`, `stall` in N·m on a hinge
  (N on a slider) and `free_speed` in the unit the motor's `target` takes: deg/s on a hinge, as a hinge's target and
  `joint_coordinate` are in degrees (m/s on a slider). So the issue's 20 rad/s is written `free_speed: 1145.9156`
  (20 × 180 ÷ π), and the motor's `target` is written equal to it.
- The motor's own torque or force: the joint read `motor_force`, one number a sample: N·m on a hinge (N on a slider),
  signed along the joint's axis, so a motor turning its hinge forward reads positive.
- The check's refusals: `out_of_range` at `joints/<id>/motor/stall` for a stall of 0 or less,
  `joints/<id>/motor/free_speed` for a free speed of 0 or less, and `joints/<id>/motor/max_torque` (or
  `/max_force` on a slider) for a motor that writes a cap and the pair, each path naming the joint.
- The lint: `physics.motor_step` at `joints/<id>/motor`, an issue of `check`, for a pair motor whose speed can change
  by more than a quarter of its free speed in one step: stall ÷ the inertia the motor turns × the step ≥ free speed ÷ 4.
  The 0.001 kg·m² motor changes by 2000 ÷ 120 = 16.7 rad/s a step, 83% of 20 rad/s; the 0.5 kg·m² one by 0.033 rad/s,
  which the test holds raises none.
- The vehicle's pair: on the `drive` input, `drive {stall: N, free_speed: m/s}` in place of `drive {force: N}`, held
  until the next entry like any drive. The issue's "a vehicle's drive takes the same pair" and the design's drive
  being an input held until the next suggest the input carries it, as a motor's pair replaces its cap.
- Planted names: `motor_cap_held_at_stall` (the motor's cap is the stall at every step, whatever the speed) and
  `motor_cap_never_past_stall` (the cap falls with speed but is never raised above stall when the joint is driven
  backwards).

## The worlds

- The flywheel: zero gravity, 4 substeps, a dynamic 1 kg body `flywheel` with `inertia: [I, I, I]` (I = 0.5 kg·m², or
  0.001 for the lint), a cylinder of radius 0.5 m, on the hinge `axle` from the world about +Y through its centre. Its
  motor is the pair or a cap of 2 N·m, velocity mode, target 20 rad/s, `hz: 20`, `damping_ratio: 1`, so the cap binds
  until the target is within a few hundredths of a rad/s.
- The load: the issue's load of 0.981 or 2.5 N·m is a second hinge `load` on the same axis and bodies whose velocity
  motor writes `max_torque` at the load and a target of −100,000 deg/s, so it presses backwards at its cap at every
  step: a motor written with a cap, as today. The world has no constant-torque field, and this is the closest real
  surface.
- The output `spin` reads `axle`'s `joint_coordinate`; the speed at time t is the centred difference of the samples
  either side of step t × rate, in rad/s. The output `torque` reads `axle`'s `motor_force`.
- The vehicle: the behavior kit's fixture car (1,000 kg chassis, four wheels at the corners of a 2.5 m wheelbase and
  a 1.6 m track, 0.3 m radius and rest, 2 Hz springs at damping ratio 0.3, rear wheels driving), on a static floor
  1,200 m long, level or turned −5° about X as the kit's slope fixtures turn it, the car facing up it. The output
  `speed` reads the car's `speed`. Level: the drive pair at step 240 (2 s to settle), read 10 s later. Slope: braked
  at 4,000 N from step 0, at step 240 `brake {force: 0}` and the drive pair, then 50 s.

## Readings where the issue leaves a choice

- "Reads 12.642 rad/s at 5 s": the centred difference at step 5 × rate, within 1% of the issue's number; the
  issue's 12.642, 17.293, 10.190 and −5.000 are used as written (20 × (1 − 0.981 ÷ 2) = 10.19 and 20 × (1 − 2.5 ÷ 2)
  = −5 worked here).
- "The same motor written with a cap reads 20 rad/s at 5 s": within 1%. It passes at the base, as the issue says.
- "Fails, naming the output and both values": the judge's failure line holds `output spin reads <x> rad/s, not 10.19
  rad/s`, with x within 1% of 20.
- "A wheel that keeps gaining speed": the twin's failure, and its speed at 30 s below its speed at 20 s and below
  −5.05 rad/s.
- "The three readings" of criterion 4: the spin-up (both its values), the loaded and the back-driven readings, each
  at 60, 240 and 480 Hz.
- "At the first step": sample 1 of `torque`, the reading after step 1. "Once settled": sample 30 × 120.
- Criterion 6's "tops out at 11.45 m/s": the speed 50 s after the drive within 3% of 20 × (1 − 1,000 × 9.81 × sin 5° ÷
  2,000), and no speed after it above that by more than 3%.
- Criterion 7's "a world whose motors all write a cap": the flywheel capped at 2 N·m under the capped 0.981 N·m load,
  baked 2 s at 120 Hz with `store`; its record's key and the sha256 of its bytes equal the merge base's.

## Run them

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  sh scripts/lease cargo build --locked -p deep-physics-rapier --bin deep-physics
NO_COLOR=1 node node_modules/vitest/vitest.mjs run --root tests/acceptance/4295 --no-file-parallelism --testTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/4295/tsconfig.json
```

Every file brings the debug `deep-physics` up to date with cargo (#191's `prebuild`), and
`ac7-check-and-unchanged.test.ts` also builds this checkout's release `deep-physics` and the merge base's in its own
checkout and target folder, so the folder runs alone (`lane.json`). No hub, no network, no model, no GPU, no timing.

## What the implementer adds outside this folder

- The motor's `stall` and `free_speed`, its cap worked out before each step from the joint's own speed by the physics
  module, never a backend; the read `motor_force`; the refusals and the lint above; the drive input's pair.
- The planted names `motor_cap_held_at_stall` and `motor_cap_never_past_stall`, accepted by `deep-physics --planted`
  on the shipped build.
