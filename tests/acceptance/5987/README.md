# Acceptance tests for #5987: body-frame forces, `thrust {force, at, torque}`

A turning sphere, an off-centre push and a torque, the behavior kit's vehicle body pressed down and into a wall, a
thrust fired by a logic item and derived from a control replayed and seeked, and the refusals, the `deep_kinds` entry
and the unchanged step hashes.

Written first, blind, from issue #5987 as saved for this job on December 18, 2026 (title, state and body; no
comments), the design and base commit `03dd57e006` ("Merge pull request #6100 …"), by a job that never saw an
implementation; no other worktree, branch, pull request or issue was read. The implementer doesn't edit these files
(AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

## What was read

- The issue's body, for the criteria and their IDs (`scripts/proof-change.mjs`'s `criterionId`).
- `docs/canvas-primitives.md`: Input track entries; Force; Body `body@1`: vehicle; Checkpoint ring; Physics: behavior
  kit; Logic `logic@1` (the fire region) and Logic: readings. `docs/technical-design.md`: The physics module. AGENTS.md.
- At the base, for surfaces only: `crates/deep-physics-rapier/src/{main.rs, runner.rs, runner/timeline.rs,
  runner/vehicle.rs, planted.rs}`; `crates/deep-canvas-physics/src/{module.rs, built.rs, nav.rs, track.rs,
  doc/inputs.rs, kit/vehicles.rs, kit/fixtures.rs}`; `crates/deep-logic/src/{play.rs, piece/checks.rs}` (a world
  reading's place in the read region); `crates/deep-show/src/logic.rs`; the suites `1834/`, `522/`, `1918/`, `2009/`,
  `538/` (helpers, read only, imported), `251/`, `2307/`, `2371/`, `2717/`, `923/`, `6008/`, `2098/` (for call shapes).

## The surface under test

`deep-physics` JSON lines (#2009's debug build, `cargo build --locked --bin deep-physics`, through `../1834/helpers.ts`
→ `../522/` → `../1918/` → `../2010/` → `../2009/`): `check`, `bake {world, track, steps, read, store?, frame_rate?}`
(`bodies.<ID>[k]` and `step_hashes[k]` the state after k steps, `outputs.series` the wheel poses), `seek {…, store, to,
play, read}` (`from`, `step_hashes`, `bodies` from the restored checkpoint on), `behavior_fixtures`, and `--planted
<name>`. `deep-show run` (the full set, `cargo build --locked -p deep-show --bin deep-show`) for the scene with its logic
item and controls (`deep_show`, #522's `physics_bake {doc, world, track}` with its kept `inputs`) and for `deep_kinds
{op: list}`. #544's assembler (`../538/helpers.ts`) for the logic program.

**Every name marked (mine) is this job's choice**; the implementer builds it as written here or a dispute goes to a
blind redraft.

- The input kind `thrust` with data `{force: [x, y, z] N, at: [x, y, z] local m, torque: [x, y, z] N·m}`, declared as
  `inputs.<ID> = {kind: "thrust", targets: [...]}` and stamped on the track as `{step, kind: "thrust", target, data}`, as
  the issue's Fields line names it.
- (mine) **A thrust's fire slot**: a logic item that fires a thrust writes, after the slot's i32 count, its `force` and
  then its `torque`, each as three f64 (x, y, z), little-endian, end to end; its `at` comes from the world input's own
  field. The design's fire region gives vectors from the input's fields, which would leave a logic item no way to
  work a force out of `.speed` as criterion 4 asks; this is the smallest addition that lets it.
- (mine) `deep_kinds {op: list}`: the physics module's row lists an entry whose `kind` is `thrust` (or whose `name` ends
  in `thrust`) with `fields` `force`, `at` and `torque` (keys may carry a prefix, `thrust.force`), each text naming its
  unit and default: force `N … = 0`, at `m … the centre of mass`, torque `N·m … = 0`.

## The worlds (mine)

All 3D at 120 Hz, 4 substeps, gravity (0, −9.81, 0), seed 5987, rapier3d `=0.36.1`, capacity as the kit's.

| World | Bodies | Track |
|---|---|---|
| `turningWorld` | `ball`: sphere r 0.5, 2 kg, `gravity_scale` 0, angular (0, 90, 0) °/s | thrust of `ball` at step 0, force (0, 0, 4) |
| `spinWorld` | `rim` and `twist`: spheres r 0.5, 1 kg (I = 0.1), `gravity_scale` 0, 20 m apart | `rim` force (0, 0, 1) at (0.5, 0, 0); `twist` torque (0, 1, 0); both at step 0 |
| `floorCar` | the kit's car (`kit/vehicles.rs` `car_world(0)`: 1,000 kg, chassis box half (0.9, 0.25, 2.0), wheels at (±0.8, 0, ±1.25), radius 0.3, rest 0.3, travel 0.2, 2 Hz, damping 0.3, grip 1, front steers, rear drives) on the kit's floor, `car` | thrust force (0, −9,810, 0) at step 0 |
| `wallCar(F)` | the same car rolled −90° about Z, its −Y into a static wall whose face is x = 0, its heading +Z level, springs already F ÷ k shorter (k = m (2π × 2)²) | thrust force (0, −F, 0) and brake 10,000 N at step 0 |
| `arenaWorld` | the kit's car on the floor; `puck`, a floating 1 kg sphere | `downforce` on `car`, `on: {logic: pilot}`; `boost` (force (0, 0, 1)) and `coast` (force 0) on `puck`, `on: {control: go | stop, each: entry}`; output `car_speed` reads `car`'s `speed`; checkpoint every 60 steps |
| `targetWorld(t)`, `flatWorld` | a dynamic `ball` beside a static `slab`, a kinematic `lift` or a character `walker`; a 2D world (rapier2d) with a dynamic `disc` | input `push`, a thrust of `t` |

Every wheel's spring length is read as #251's suite reads it: the wheel's pose output against its mount, along the
chassis's up.

The scene (`arenaScene`): 2 s at 60 fps, the world `arena`, controls `go` and `stop` (press buttons), pressed at step 30
and step 150, and the logic item `pilot` at 60 Hz reading `arena.car.speed` (one f64 at `reads_at` 0, as deep-logic lays
out a vehicle's `speed` read) and firing `downforce` at each of its steps with force (0, −50 v², 2,000) N: a forward push
so the speed rises, and a downforce worked out from it.

## The wrong programs (mine)

| Name | How it runs | What it must do |
|---|---|---|
| `thrust_world_axes` | `deep-physics --planted` | push the force and the torque along world axes, never turned by the body's rotation (criteria 1 and 3) |
| `thrust_at_centre` | `--planted` | push every thrust at the centre of mass, whatever its `at` says (criterion 2) |
| `checkpoint_drops_thrust` | `--planted` | take checkpoints, and restore them, without the held thrust (criterion 4) |

## Criteria to tests

| Criterion | File | Tests |
|---|---|---|
| `#5987.820d662b` turning sphere | `ac1-turning-sphere.test.ts` | peak speed 2.546 m/s within 1%, under 1% of it at 4 s, moved (5.093, 0, 0) m within 1%; `thrust_world_axes` ends 16 m along Z at 8 m/s (within 1%) and the judge fails naming `ball`, its position and the due one |
| `#5987.bac6bdb1` off-centre push and torque | `ac2-off-centre-push-and-torque.test.ts` | `rim` −143.2°/s and `twist` 286.5°/s about Y at 0.5 s within 1%; `thrust_at_centre` reads 0°/s on `rim` and the judge fails naming `rim` |
| `#5987.68f45c4f` vehicle downforce and wall | `ac3-vehicle-downforce-and-wall.test.ts` | each spring 0.1242 m short after 3 s within 2%; on the wall 19,620 N holds it under 1 mm from 1 s to 6 s, 4,905 N slides it at 4.905 m/s² (from 1 s to 3 s) within 2%; `thrust_world_axes` drops it at 3 g within 2% and the judge fails naming `car` |
| `#5987.19008e05` logic, control, replay, seek | `ac4-logic-control-replay-seek.test.ts` | the scene's bake keeps a thrust of `car` from `logic:pilot` at each of the pilot's steps, each force (0, −50 v², 2,000) for the car's speed after one of the 7 steps up to its own, and the two thrusts of `puck` from the presses; a replay of the kept entries gives the bake's step hashes, and seeks from the checkpoints at 60, 120 and 180 give them on to 240; two thrusts on one step give the second's hashes alone, either way round; `checkpoint_drops_thrust` fails the seek judge from step 60, naming the step (60 or 61) and a body's field |
| `#5987.ebdd6854` refusals, deep_kinds, hashes | `ac5-refusals-kinds-hashes.test.ts` | a thrust of a static, kinematic or character body, or in a 2D world, refused at check by an error naming `push` and the target, beside the same world with the thrust on its dynamic body taken; the `deep_kinds` entry; the kit's every fixture (from the merge base's `behavior_fixtures`, with its own track and steps) and two worlds of this suite without a thrust, baked by this build and by the merge base's, with byte-identical step hashes, after this build is seen to take a thrust world the merge base refuses |

Readings where the issue leaves a choice:

- "Moved 5.093 m along +X" also holds the move off +X under 1% of it.
- "Holds it, moving less than 1 mm in 5 s": from 1 s after the press (step 120) to step 720, the farthest the chassis
  gets from where it was at step 120. The springs start already carrying the press, so grip holds from the first step.
- "Slide down at 4.905 m/s²": the change of its vertical velocity from step 120 to step 360, over 2 s.
- "Naming the field" (criterion 4): the judge names the first step whose hash differs after the seek and the first
  body field (`pos`, `rot`, `linear` or `angular`) that differs from the straight run.
- "Byte-identical to the merge base's": `git merge-base HEAD origin/main`, built in its own target folder.

## Not tested through a named surface

- That the held thrust joins every checkpoint and the canonical hash "after the body's": only its effect, the seek
  judge and the unchanged hashes of worlds without it, is held here.
- The wake of a sleeping body by a thrust other than 0, and the vehicle hold counting the thrust's part along the
  ground beyond the wall, which no criterion names a number for.

## Run them

```sh
npm ci   # once, if node_modules is missing
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node node_modules/vitest/vitest.mjs run --root tests/acceptance/5987 --no-file-parallelism --testTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/5987/tsconfig.json
```

Builds, each once a file: `cargo build --locked --bin deep-physics`; for ac4 and ac5 `cargo build --locked -p deep-show
--bin deep-show`; for ac4 #544's assembler; for ac5 the merge base's `cargo build --locked -p deep-physics-rapier --bin
deep-physics` in `target/acceptance-5987-base/<sha>`. No cargo is `BLOCKED:`, never a pass.
