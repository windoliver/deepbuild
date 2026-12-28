# Acceptance tests for #4356: angular velocity and joint velocity as physics outputs

Written first, blind, from issue #4356 as saved for the job (title and body: opening paragraph, Runs on line, Scope,
five acceptance criteria and Proof line), the design sections it links (The physics module; Physics output; Joint
`joint@1`; Physics: behavior kit) and base commit `51a747be4` (`51a747be4a96a6e66dc52c3587e975cb1af45972`), by a job
that never saw an implementation, a diff of one, or any other worktree, branch, stash or pull request. The
implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job
(design: Dogfooding).

## Files, one per criterion

| File | Criterion | Tests |
|---|---|---|
| `ac1-angular-velocity.test.ts` | `#4356.5462c2f8`: torque spin-up reads (0, 0, 114.59) deg/s at 1 s; the rolling `expr` ratio reads 1.00; planted `angular_velocity_in_rad` | 3 |
| `ac2-joint-velocity.test.ts` | `#4356.21aebe74`: separate and articulated hinges at 90 deg/s, a slider at 1.5 m/s; planted `joint_velocity_reads_coordinate`, `joint_velocity_reads_zero` | 3 |
| `ac3-crossing.test.ts` | `#4356.eb8f4074`: one `crossing` at level 45, direction 1, at the step-interpolated flick; planted `joint_velocity_crossing_at_step` | 2 |
| `ac4-refused.test.ts` | `#4356.c6be19d5`: `joint_velocity` on a fixed and a ball joint refused at check with `out_of_range`, naming the output; planted `joint_velocity_on_any_joint` | 2 |
| `ac5-seek-and-unchanged.test.ts` | `#4356.b833eaf2`: seek to 1 s equals play to 1 s by samples and step hash; worlds without the new reads keep the merge base's step hashes and bake bytes; planted `joint_velocity_from_last_step`, `step_hash_holds_joint_velocity` | 4 |
| `helpers.ts` | the worlds, the runner call, the series and issue readers, over `../191/helpers.ts` (imported read only: `prebuild`, `physicsBin`) | |
| `twins.json`, `lane.json`, `tsconfig.json` | each criterion's ID to its planted names; why the folder runs alone; the type-check | |
| `BASE-FAILURE.txt` | the suite run once at the base | |

## The surface under test

- The debug `deep-physics` runner, #191's `shipped` build (`cargo build --locked -p deep-physics-rapier --bin
  deep-physics`), JSON lines in, one reply a line; `--planted <name>` selects a wrong program.
- `bake` of a `physics.world@1` document with `frame_rate: "120/1"`, so frame k of `outputs.series.<output ID>` is the
  reading after step k (Physics output: α = 0 at every frame). A vec3 read is `[x, y, z]`; a scalar read is a number
  *(ours: a one-element array is read as the number too)*.
- Outputs `{from: <body>, read: angular_velocity}` (a vec3, deg/s), `{from: <hinge | slider>, read: joint_velocity}`
  (deg/s or m/s), and an `expr` with `reads: {v: {from, read: velocity}, w: {from, read: angular_velocity}}`, using the
  closed function list's `length` and `pi`.
- The bake's `occurrences`: a row of `kind: crossing` with `t` (flicks), `output`, `level` and `direction`, as #523's
  crossing rows are written at the base.
- `check`'s `issues`: a refusal is an issue with `code: out_of_range` and `path` `outputs/<id>/from` or
  `outputs/<id>/read` (the Scope's wording).
- `seek` of a bake kept in a `store` folder, with `frame` at `frame_rate: "120/1"` (#2035's form): its `from`, its
  `step_hashes` (the last is the step sought) and `outputs`, each output's sample at that frame.
- The bake reply's raw line, `step_hashes` and `checkpoints` (`checkpoints: true`) for the merge-base comparison.

## Readings where the issue leaves a choice

- "A constant (0, 0, 1) N·m torque": the base has no torque force, so the body (mass 1 kg, inertia [0.5, 0.5, 0.5]
  kg·m², gravity off) turns on a separate hinge about +z through its centre whose velocity motor wants 10,000 deg/s with
  `max_torque: 1`; the motor never reaches its target in 1 s, so it pushes its full 1 N·m every step. 2.0 rad/s is
  114.59 deg/s; the x and y parts must be within 1% of 114.59 of 0.
- "A rolling sphere": a 0.5 m sphere set down on a static floor at 2 m/s with no spin, friction 0.5 against 0.5, under
  gravity; friction brings it to rolling within about 0.12 s, and the ratio is read at 1 s, so the read must follow the
  body's real spin, not its written start.
- "Once settled": every step from 0.5 s to 2 s (the kit's hinge motor fixture reads at 0.5 s). Reading one instant would
  let `joint_coordinate` pass: near 1 s a hinge at 90 deg/s stands near 90° and a slider at 1.5 m/s near 1.5 m.
  The motors have torque and force to spare (100 N·m, 100 N), `hz: 10`, `damping_ratio: 1`.
- "Spinning up from 0 to 90 deg/s": a 1 kg·m² wheel on a hinge whose velocity motor targets 90 deg/s with
  `max_torque: 1`, so its speed rises at 1 rad/s² and crosses 45 deg/s near 0.785 s. "The step-interpolated flick" is
  worked out from the bake's own `joint_velocity` series: for the first step k with r(k−1) < 45 ≤ r(k),
  (k−1)·h + ⌊(45 − r(k−1)) ÷ (r(k) − r(k−1)) × h⌋ with h = 5,880,000 flicks, as #523's crossing is; within 1 flick.
- "Naming the output": the issue's path `outputs/tie_speed/from` or `outputs/tie_speed/read`, either.
- "A seek to 1 s": the bake of the three-joint world (also reading the disc's `angular_velocity`), stored, 2 s long,
  with `checkpoint: {every: 119}`, so the seek restores step 119 and steps once; each output's sample and the step hash
  at step 120 must equal the played bake's, exactly.
- "Bake bytes": the sha256 of the bake reply's line as the runner writes it (its key, step hashes, outputs, occurrences
  and checkpoints), for a 2 s bake with `checkpoints: true`. "Step hashes": the last step hash, and the sha256 of all
  241 joined by newlines.

## The merge-base values

Two worlds that use neither new read: the three-joint world reading `joint_coordinate` (crossings at 45) on each joint
and the disc's `velocity`, and the rolling world reading the ball's `velocity` and an `expr` of `length(v)`. Their
values in `ac5-seek-and-unchanged.test.ts` were taken at the base by running the same calls through the base's debug
`deep-physics` (built with the command below), on macOS arm64 with rustc 1.99.1: the last of `step_hashes`, the sha256
of the hashes joined by `\n`, and the sha256 of the reply line. The bake key holds the target triple and rustc's
version, so they hold for this machine's toolchain (aarch64-apple-darwin, 1.99.1).

## Run them

```sh
npm ci
export PATH="$HOME/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH" CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0
sh scripts/lease cargo build --locked -j 6 -p deep-physics-rapier --bin deep-physics
NO_COLOR=1 node node_modules/vitest/vitest.mjs run --root tests/acceptance/4356 --no-file-parallelism --testTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/4356/tsconfig.json
```

Each file brings the debug `deep-physics` up to date with cargo (#191's `prebuild`), so the folder runs alone
(`lane.json`, `binary`). No hub, no network, no model, no GPU, no timing.

## What the implementer adds outside this folder

`read: angular_velocity` on a body (vec3, deg/s) and `read: joint_velocity` on a hinge (deg/s) or slider (m/s),
separate or articulated, through `JointState` behind the backend interface; both in `expr` reads, and `crossings` on
`joint_velocity`; `out_of_range` for `joint_velocity` on any other joint kind; and these planted names in the runner's
`--planted` list, each changing only what it names:

| Planted name | What it must do |
|---|---|
| `angular_velocity_in_rad` | `angular_velocity` reads the body's angular velocity in rad/s in place of deg/s |
| `joint_velocity_reads_coordinate` | `joint_velocity` reads the joint's `joint_coordinate` |
| `joint_velocity_reads_zero` | `joint_velocity` reads 0 on every hinge and slider |
| `joint_velocity_crossing_at_step` | a `joint_velocity` output's crossing is written at t = k·h, the flick of the step k its reading reached the level, not interpolated |
| `joint_velocity_on_any_joint` | `check` accepts `joint_velocity` on every joint kind (reading 0 on one that is no hinge or slider) |
| `joint_velocity_from_last_step` | `joint_velocity` reads (coordinate now − the coordinate it held after the step before) ÷ the step length, holding that coordinate outside the world's state, so no checkpoint or step hash holds it and it is 0 after a build or a restore |
| `step_hash_holds_joint_velocity` | each step hash also hashes every hinge's and slider's joint velocity, in every world |
