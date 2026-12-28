# Acceptance tests for #4292: a motor that slows as it is loaded

Written first, blind, from issue #4292 (its opening, Runs on line, Scope, six acceptance criteria and Proof line), the
design sections it links (docs/technical-design.md "The physics module"; docs/canvas-primitives.md "Joint `joint@1`"
and "Physics: behavior kit") and base commit `8b475f2e82909ac2ff1a30c1588b23994ffbe82c`, by a job that never saw an
implementation, a diff of one, or any other worktree, branch, stash or pull request. The implementer doesn't edit these
files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

At the base, `stall_torque` and `stall_force` are unknown fields of a joint's motor, so every right-program test here
fails there: the bakes and checks of worlds that write them are refused with `unknown_field`, the reference backend's
caps() lack `stall_motors`, the kit holds none of the fixtures below, and the test backends below are unknown names.

## Files, one per criterion

| File | Criterion | Tests |
|---|---|---|
| `ac1-spin-up.test.ts` | `#4292.e5a54dcc` | the 5 kg ball of radius 0.2 m (0.08 kg·m²) with `target: 1200`, `stall_torque: 0.8` reads 758.4°/s (63.2% of 1,200) within 1% at 2.094 s and 1,200°/s within 1% at 12 s; on `--backend stall_as_cap` the same judge fails, its failure naming `stall_motor_spin_up` and a speed within 3% of 1,200°/s at 2.094 s |
| `ac2-lift.test.ts` | `#4292.78222261` | weights of 1, 2 and 3 kg on a vertical slider with `target: 2`, `stall_force: 40` read every sample of their third second within 1% of 1.510, 1.019 and 0.529 m/s, and 5 kg reads below 0 at every sample of its third second; on `stall_as_cap` the judge fails for each of the three, each failure naming its fixture and a speed within 2% of 1.219 m/s |
| `ac3-lift-power.test.ts` | `#4292.daaae486` | an output `power`, `{expr: "m * 9.81 * v", reads: {m: weight's mass, v: the slider's joint_velocity}}`, averaged over the third second, reads 20.0 W within 2% at 2 kg and less at 1 kg and at 3 kg |
| `ac4-heavier-ball.test.ts` | `#4292.00fabc7a` | the ball of twice the inertia (10 kg, 0.16 kg·m²) reads 758.4°/s within 1% at 4.189 s, first reaches 758.4°/s within 2% of 4.189 s, and reads 1,200°/s within 1% at 24 s; on `--backend slope_scales_with_inertia` the judge fails naming `stall_motor_heavy_spin_up`, and its speed first reaches 758.4°/s within 2% of 2.094 s |
| `ac5-refusals.test.ts` | `#4292.e92e1eea` | the check accepts the right hinge and slider motors and raises an error at the named path for each refusal below; the reference backend's `backend` caps hold `stall_motors`, and `--backend no_stall_motors` lacks it and refuses both motors with an error at the field's path whose sentence names `no_stall_motors` |
| `ac6-kit-and-unchanged.test.ts` | `#4292.00fe60ca` | `behavior_fixtures` holds each of the seven fixtures below once, with its answer, `{"relative": 0.01}` and a world writing its stall field, and `behavior_kit` passes each on `rapier3d` with target `aarch64-apple-darwin`; the same in wasm32 (target `wasm32-unknown-unknown`); worlds with today's capped motors give step hashes, a record key and record bytes (sha256) equal to the merge base's release build, while the stall-motor ball bakes here with other step hashes than the capped ball |
| `helpers.ts` | | the worlds, the runner, the readings and the judges, over `../191/helpers.ts` (imported read only: `prebuild`, `physicsBin`, `wasm32`, `mergeBase`, `mergeBasePhysics`, the JSON readers) |
| `twins.json`, `lane.json`, `tsconfig.json` | | criteria 1, 2 and 4 to their planted backends; why the folder runs alone; the type-check |

## The surface under test

- `deep-physics` (crate `deep-physics-rapier`), JSON lines in, one reply a line: `bake` with `frame_rate: "120/1"`
  (one sample before the first step and one after each), reading `outputs.series.<id>`, `step_hashes` and, with
  `store`, `key` and the record `<store>/<key>.json`; `check`, reading `issues[]` of `severity: "error"` by `path`;
  `backend`, reading `backend` and `caps`; `behavior_fixtures` and `behavior_kit`, reading `fixtures[]` (`name`,
  `world`, `answer`, `tolerance`) and `results[]` (`fixture`, `result`, `measured`, `backend`) and `target`.
- Builds, through #191's helpers: the release build for every reference run; the `test-backends` build with
  `--backend <name>` for the three test backends; `node scripts/physics-wasm32.mjs` for wasm32; a release build of
  `git merge-base HEAD origin/main` in `target/acceptance-191-base/<sha>/` for the unchanged bytes.

## Names this suite chooses

- The motor fields, as the issue drafts them: `motor: {mode: velocity, target, stall_torque}` on a hinge (N·m, the
  target in deg/s as a hinge's motor target is today) and `motor: {mode: velocity, target, stall_force}` on a slider
  (N, m/s). The target is the no-load speed. Speeds are read through the joint's `joint_velocity` output, in deg/s on a
  hinge and m/s on a slider, positive in the target's direction.
- The cap: `stall_motors`, a name in a backend's caps() (the `backend` call's `caps`), held by the reference backend.
- Test backends (`--backend`, in the `test-backends` build), each Rapier as a candidate:
  - `stall_as_cap`: runs a stall motor as today's velocity motor with `max_torque` (or `max_force`) set to the stall
    and the document's default `hz` and `damping_ratio`. Its caps hold `stall_motors`.
  - `slope_scales_with_inertia`: the line's slope scales with the inertia the motor turns, as if the stall it uses were
    the written stall × (the inertia it turns about its axis ÷ 0.08 kg·m²), so every ball reaches 63.2% at 2.094 s.
    Its caps hold `stall_motors`.
  - `no_stall_motors`: Rapier whose caps() lack `stall_motors`, under that name, so a refusal by its caps names it.
- The kit's fixtures (`behavior_fixtures`, `behavior_kit`), each with `tolerance: {"relative": 0.01}`:

  | Fixture | World | Answer |
  |---|---|---|
  | `stall_motor_spin_up` | the ball, read at 2.094 s | 758.4°/s |
  | `stall_motor_no_load` | the ball, read at 12 s | 1,200°/s |
  | `stall_lift_1kg`, `stall_lift_2kg`, `stall_lift_3kg` | the weight on the slider, read over its third second | 1.510, 1.019, 0.529 m/s |
  | `stall_motor_heavy_spin_up` | the ball of twice the inertia, read at 4.189 s | 758.4°/s |
  | `stall_motor_heavy_no_load` | the ball of twice the inertia, read at 24 s | 1,200°/s |

  The kit's answer is held within 0.2% of the table's (so 1,200 × (1 − 1/e) = 758.55 or 2 × (1 − m × 9.81 ÷ 40)
  worked out passes), and its world must write `stall_torque` (ball fixtures) or `stall_force` (lift fixtures).
- The refusals' paths: `joints/axle/motor/max_torque` for `stall_torque` beside `max_torque`, `joints/axle/motor/hz`
  beside `hz` (the field written beside the stall, as #4295 names a cap beside its pair), `joints/axle/motor/stall_torque`
  on a position motor, `joints/lift/motor/stall_torque` on a slider, `joints/axle/motor/stall_force` on a hinge, and
  `joints/<joint>/motor/target` for a target of 0. The code isn't pinned; the issue must be an error.

## The worlds

- The ball: zero gravity, 120 Hz, 4 substeps, a dynamic body `ball` (sphere of radius 0.2 m, `mass: 5`,
  `inertia: [0.08, 0.08, 0.08]`, damping 0, sleep off) at the origin on the hinge `axle` from the world about +Y
  through its centre; output `speed` reads `axle`'s `joint_velocity`. The heavier ball is `mass: 10`, `inertia: 0.16`.
- The lift: gravity 9.81 m/s² down −Y, a dynamic box `weight` (half extent 0.1 m, `mass` 1, 2, 3 or 5 kg, damping 0,
  sleep off) at [0, 2, 0] on the slider `lift` from the world along +Y; output `speed` reads `lift`'s `joint_velocity`.

## Readings where the issue leaves a choice

- "After 2.094 s": the sample after step round(2.094 × 120) = 251; "after 12 s": step 1,440; 4.189 s is step 503 and the
  heavier ball's "reaches the same 1,200°/s" is read at 24 s (step 2,880), the same 5.73 time constants as 12 s.
- "Settles ... read over its third second": every sample after steps 241 to 360 within 1%. "Sinks": every one of those
  samples below 0. Criterion 3's power is the mean of the same samples.
- "Fails, naming the fixture and the speed(s)": the suite's judge, the one that passes the right program, fails on the
  planted backend's bake of the same world, and its failure line reads `fixture <name>: output speed reads <x> ...`.
- "Takes 4.189 s to 63.2%" and the twin's "2.094 s again": the first sample at or above 758.4°/s, within 2% (a 1%
  speed tolerance at that point of the curve allows about 1.7% in time).
- "Passes them on macOS arm64": the kit's report names target `aarch64-apple-darwin`, so the native test fails on
  another machine rather than passing there.
- "A world with no such motor": the ball with today's motor capped at 0.8 N·m and the 2 kg weight with today's motor
  capped at 40 N, each baked 2 s with `store`.

Not tested, as no criterion names them: a channel as `target`, a stall of 0 or less, `max_force` and `damping_ratio`
beside a stall.

## Run them

```sh
npm ci
NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node node_modules/vitest/vitest.mjs run --root tests/acceptance/4292 --no-file-parallelism --testTimeout=3600000
node node_modules/typescript/bin/tsc -p tests/acceptance/4292/tsconfig.json
```

Every file builds what it uses once before its tests (#191's `prebuild`): the release `deep-physics`, and the
`test-backends` build in ac1, ac2, ac4 and ac5. ac6 also builds the physics crate for wasm32 and the merge base's
release `deep-physics` in its own checkout and target folder, so the folder runs alone (`lane.json`). No hub, no
network, no GPU, no timing.

## What the implementer adds outside this folder

- `stall_torque` and `stall_force` on a velocity motor, with the line stall × (1 − speed ÷ `target`), never more than
  the stall in size; the refusals above; the cap `stall_motors` in the reference backend's caps() and the refusal of the
  field on a backend without it.
- The seven fixtures above in the behavior kit's data.
- The test backends `stall_as_cap`, `slope_scales_with_inertia` and `no_stall_motors` in the `test-backends` build, and
  the twins `twins.json` names (`stall_as_cap`, `slope_scales_with_inertia`) as line twins under `twins/<name>/lines.json`
  (tests/acceptance/1832/README.md) that make the reference backend behave as the test backend of that name does.
