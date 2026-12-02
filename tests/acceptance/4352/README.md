# Acceptance tests for #4352: a hinge or slider honours frame_b.axis

Written first, blind, from issue #4352 as saved for the job (title and body: opening paragraph, Runs on line, Scope,
six acceptance criteria and Proof line), the design sections it links (The physics module; Joint `joint@1`;
Physics: behavior kit) and base commit `cf8c2e466` (`cf8c2e466189da37d93158171116284312a9282b`), by a job that never
saw an implementation, a diff of one, or any other worktree, branch, stash or pull request. The implementing agent
doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

## Files, one per criterion

| File | Criterion | Tests |
|---|---|---|
| `ac1-separate-hinge.test.ts` | `#4352.0e8581b9`: the separate hinge holds body B's authored rotation within 0.01° over 1 s and reads 0° within 0.01°; planted `joint_ignores_frame_b_axis` | 2 |
| `ac2-turned-hinge.test.ts` | `#4352.33235061`: body B turned +30° about world +Y reads 30° within 0.01°; a 60°/s velocity motor turns it 60° about world +Y in 1 s within 1%, local +Z on world +Y within 0.1° | 1 |
| `ac3-separate-slider.test.ts` | `#4352.7d03334b`: the separate slider with a 1 m/s velocity motor translates along world +Y, holding body B's rotation within 0.01°; planted `joint_ignores_frame_b_axis` | 2 |
| `ac4-articulated.test.ts` | `#4352.354ab926`: the articulated hinge at `Rx(−90°)·Ry(60°)` with limits [−30°, 30°] starts at 0° within 0.05°, stays inside its limits and still; the imported robot holds rest over 1 s; planted `joint_ignores_frame_b_axis` | 2 |
| `ac5-zero-axis.test.ts` | `#4352.b8710ab9`: a hinge or slider with `frame_a.axis` or `frame_b.axis` `[0, 0, 0]` is refused at check with `out_of_range`, naming the field | 1 |
| `ac6-unchanged.test.ts` | `#4352.41db39c3`: equal-axes worlds keep the merge base's step hashes and bake bytes; the new kit fixtures pass on macOS arm64 and wasm32 | 1 |
| `helpers.ts` | the probe world, the bake and check calls and the judges, over `../191/helpers.ts` and `../3035/model.ts` (imported read only) | |
| `fixtures/turned-joint.urdf` | a two-link robot: revolute `shoulder`, `<origin xyz="0.15 0 0" rpy="-1.5708 0 0"/>`, `<axis xyz="0 0 1"/>`, limits ±0.5236 rad | |
| `fixtures/equal-axes-worlds.json` | the base kit's hinge and slider fixture worlds whose `frame_a.axis == frame_b.axis`, with their steps and tracks, copied from the base's `behavior_fixtures` | |
| `twins.json`, `lane.json`, `tsconfig.json` | criteria 1, 3 and 4 to their planted name; why the folder runs alone; the type-check | |
| `BASE-FAILURE.txt` | the suite run once at the base | |

## The surface under test

- The debug `deep-physics` runner, #191's `shipped` build (JSON lines in, one reply a line): `bake` with
  `outputs: {q: {from: <joint>, read: 'joint_coordinate'}}`, reading `bodies.<id>[k].pos`, `bodies.<id>[k].rot`
  (`[x, y, z, w]`), `outputs.series.q`, `step_hashes` and, with `store`, the record `<store>/<key>.json`; `check`,
  reading `issues[].code` and `issues[].path`; `behavior_fixtures` and `behavior_kit`.
- `deep-physics --planted joint_ignores_frame_b_axis` *(ours)*: the shipped build with the issue's wrong program.
- `scripts/physics-wasm32.mjs` (through #191's `wasm32`) for the kit on `wasm32-unknown-unknown`.
- `importUrdf({ from: 'urdf' }, bytes)` from `packages/jobs/import/urdf/urdf.mjs` for the robot description.

## The probe world

Zero gravity, 120 Hz, 4 substeps. `body_a` is static at identity; `body_b` is dynamic at `[0, 1, 0]`, a 0.2 m cube
each. Joint `pin` (hinge or slider) has `frame_a {anchor [0, 1, 0], axis [0, 1, 0]}` and
`frame_b {anchor [0, 0, 0], axis [0, 0, 1]}`. Body B starts at `Rx(−90°)` (criteria 1, 3, 5), `Ry(30°)·Rx(−90°)`
(criterion 2) or `Rx(−90°)·Ry(60°)` (criterion 4, `articulated: true`, limits [−30°, 30°]). Each bake is 120 steps,
1 s.

## Readings where the issue leaves a choice

- "Holds its authored rotation within 0.01° over 1 s": at every one of the 121 states, the angle of
  `authoredᵀ · rot` is at most 0.01°. "Reads 0° within 0.01°": every sample of the `q` series.
- "Snaps body B by 90°": the twin's largest turn from the authored rotation is 90° within 1°, and the judge then
  names `body_b`.
- Criterion 2's motor is `{mode: 'velocity', target: 60, max_torque: 1000, hz: 50}` (a stiff velocity gain, so a
  right program spins up within the 1% window); "turns 60° in 1 s within 1%" is the twist about world +Y from state
  0 to state 120, 60° ± 0.6°. "Local +Z stays aligned with world +Y within 0.1°" holds at every state. "Reads 30°" is
  sample 0 of `q`.
- Criterion 3's motor is `{mode: 'velocity', target: 1, max_force: 1000, hz: 20}`. "Translates along world +Y":
  body B's travel from state 0 to state 120 is positive along +Y and strays at most 1 mm off it.
- Criterion 4's "zero motion" is a turn of at most 0.05° and a move of at most 0.1 mm from state 0, every state.
  "Holds rest pose" is the same of every body of the imported robot, baked with `gravity: [0, 0, 0]`, its
  `shoulder` reading 0° within 0.05°. The base already passes the robot half; the compound-rotation half fails there.
- Criterion 5 asks four worlds (hinge and slider, each frame) and wants an issue with `code: 'out_of_range'` and
  `path: 'joints/pin/<frame_a|frame_b>/axis'`.
- Criterion 6's "every world whose joints have `frame_a.axis == frame_b.axis`" is read as the base kit's eight
  hinge and slider fixture worlds in `fixtures/equal-axes-worlds.json` (`hinge_limit`, `slider_limit`,
  `hinge_motor`, `bar_period`, `bar_period_centre`, `vehicle_beam`, `articulated/hinge_limit`,
  `articulated/hinge_motor`). The merge base's readings are the sha256 of the `step_hashes` joined by `\n` and the
  sha256 of the stored record bytes, taken from the base build on this machine and written into the test. The key in
  the record holds the carried crates' digests, so the implementation must not touch the carried vendor crates.
- "The new fixtures" are five kit fixtures *(ours)*, below. wasm32 runs through `scripts/physics-wasm32.mjs` in the
  same test.

## Run them

```sh
npm ci
export PATH="$HOME/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH" CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0
sh scripts/lease cargo build --locked -j 6 -p deep-physics-rapier --bin deep-physics
NO_COLOR=1 node node_modules/vitest/vitest.mjs run --root tests/acceptance/4352 --no-file-parallelism --testTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/4352/tsconfig.json
rm -rf tests/acceptance/4352/node_modules
```

Every file brings the debug `deep-physics` up to date with cargo (#191's `prebuild`), and `ac6-unchanged.test.ts`
also builds the crate for wasm32, so the folder runs alone (`lane.json`, `binary`). No hub, no network, no model, no
GPU, no timing.

## What the implementer adds outside this folder

- `joint()` (separate and articulated) builds `local_frame2` from `frame_b.axis` so it maps onto `frame_a.axis`
  without twisting body B, identical to today when the two axes are equal; `joint_coordinate`, `turn_rate` and the
  kinematic solves follow.
- `check` refuses a zero-length `frame_a.axis` or `frame_b.axis` on a hinge or slider with `out_of_range` at
  `joints/<id>/frame_a/axis` or `joints/<id>/frame_b/axis`.
- The planted name `joint_ignores_frame_b_axis`, accepted by `deep-physics --planted` on the shipped build: it builds
  both ends of every hinge and slider from `frame_a.axis`, as the base does. Its expected readings, which the base
  binary gives without the flag: criterion 1's and 3's body B turned 90° (±1°) from its authored rotation by step 3;
  criterion 4's `q` sample 0 at 60° (±0.05°).
- Five behavior-kit fixtures *(ours)*, each in `behavior_fixtures` and `behavior_kit` once, with result `pass`, on
  both targets, each holding a hinge or slider whose `frame_a.axis` differs from its `frame_b.axis`:
  `frames/hinge`, `frames/slider`, `articulated/frames/hinge`, `articulated/frames/slider`, and
  `articulated/frames/robot` (a world converted from a robot description with a non-zero joint origin rotation). The
  three `articulated/` ones list `articulations` in their caps. Their measures and answers are the implementer's.
