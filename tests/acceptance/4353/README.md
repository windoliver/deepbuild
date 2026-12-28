# Acceptance tests for #4353: a dynamic body with no shapes keeps its written mass

Written first, blind, from issue #4353 as saved for the job (title and body: opening paragraph, Runs on line, Scope,
five acceptance criteria and Proof line), the design sections it links (The physics module; Body `body@1`; Asset job:
imports) and base commit `8d10937f7` (`8d10937f7d6f15f519e9014a5f61a39f418c4226`). The job never saw an
implementation, a diff of one, or any other worktree, branch, stash or pull request. The implementing agent doesn't
edit these files (AGENTS.md, Proof). A dispute goes to a blind redraft of this job (design: Dogfooding).

## Files, one per criterion

| File | Criterion | Tests |
|---|---|---|
| `ac1-shapeless-with-inertia.test.ts` | `#4353.ec2c570f`: 3D, `shapes: []`, `mass: 2.0`, `inertia: [0.5, 0.5, 0.5]` from y = 10 m reads `mass` 2.0 kg and is at 5.095 m within 1% at 1 s; under 1 N·m about X it turns at 2.0 rad/s within 1% at 1 s; planted `shapeless_mass_ignored` | 2 |
| `ac2-point-mass.test.ts` | `#4353.c9deee20`: the same with no `inertia` reads 2.0 kg and is at 5.095 m within 1% at 1 s; under the torque it stays finite with zero angular velocity; planted `shapeless_mass_ignored` | 2 |
| `ac3-imported-link.test.ts` | `#4353.0616d56e`: an imported robot whose intermediate link `gimbal` has `<inertial>` and no `<collision>` falls and swings on its parent hinge as the same chain does with a collision shape on that link; planted `shapeless_mass_ignored` | 2 |
| `ac4-shapeless-2d.test.ts` | `#4353.b8a2ad17`: 2D at 120 Hz, `shapes: []`, `mass: 2.0` from y = 10 m is at 5.095 m within 1% at 1 s; planted `shapeless_mass_ignored` | 2 |
| `ac5-refusal-and-unchanged.test.ts` | `#4353.271ae46f`: `shapes: []` and no `mass` is refused at check with `physics.missing_field` at `bodies/<id>/mass`; worlds whose dynamic bodies all have shapes keep the merge base's step hashes and bake bytes | 2 |
| `helpers.ts` | the worlds, the runner calls and the judges, over `../191/helpers.ts` (imported read only) | |
| `fixtures/gimbal-chain.urdf` | `base` (collision box), `upper` (inertial and collision) on continuous `shoulder`, `gimbal` (inertial and a `<visual>`, no `<collision>`) on continuous `elbow` 0.4 m out, `tool` (inertial and collision) fixed 0.3 m past it; both hinges about URDF +Y | |
| `fixtures/gimbal-chain-shaped.urdf` | the same file with `gimbal`'s `<visual>` written as `<collision>`, nothing else changed | |
| `fixtures/shaped-worlds.json` | the worlds of criterion 5's second half, each with steps and track | |
| `twins.json`, `lane.json`, `tsconfig.json` | criteria 1 to 4 to their planted name; why the folder runs alone; the type-check | |
| `BASE-FAILURE.txt` | the suite run once at the base | |

## The surface under test

- The debug `deep-physics` runner, #191's `shipped` build (JSON lines in, one reply a line). `bake` is read for
  `bodies.<id>[k].pos` and `bodies.<id>[k].angular` (deg/s), `outputs.series.m` (a `mass` output, `{from: <body>,
  read: 'mass'}`), `step_hashes`, and, with `store`, the record `<store>/<key>.json`. `check` is read for
  `issues[].code` and `issues[].path`.
- `deep-physics --planted shapeless_mass_ignored` *(ours)*: the shipped build with the issue's wrong program.
- `importUrdf({ from: 'urdf' }, text)` from `packages/jobs/import/urdf/urdf.mjs` for the robot description.

## The probe worlds

- 3D (ac1, ac2, ac5's refusal): 120 Hz, 4 substeps, gravity [0, −9.81, 0], `rapier3d =0.36.1`. Two dynamic bodies
  with `shapes: []`, `sleep: false`, the same written fields on each: `faller` at [0, 10, 0], free, and `spinner` at
  [5, 10, 0], held by the hinge `axle` to the world about +X through its centre. The hinge's velocity motor aims at
  36,000 deg/s with `max_torque: 1`, `hz: 10`, `damping_ratio: 1`. The output `m` reads `faller`'s `mass`.
- 2D (ac4, ac5's refusal): `dimensions: 2`, `rapier2d =0.36.1`, 120 Hz, 4 substeps, default gravity; `faller` at
  [0, 10] with `shapes: []`.
- Each bake is 120 steps, 1 s; "at 1 s" is state 120.

## Readings where the issue leaves a choice

- **How the torque is written.** A world document writes no free torque, so "under a 1 N·m torque about X" is a
  hinge motor about X that presses with all of `max_torque: 1` toward a speed it never reaches, as #2098's suite
  does. A hinge holds the body's centre in place, so `spinner` can't also show the fall. `faller` shows the fall and
  `mass`, and `spinner` the turn. With inertia 0.5 kg·m², the turn rate at 1 s is 1 ÷ 0.5 = 2.0 rad/s = 114.59 deg/s,
  read as `angular[0]` at state 120, ±1%.
- **Mass and fall.** "Reads `mass` 2.0 kg" means every sample of `m` is 2 within 1e-4. "Reaches y = 5.095 m within
  1% at 1 s" means `pos[1]` at state 120 is within 1% of 5.095 (the issue's own probe gives 5.0848).
- **Point mass under torque.** "Stays finite with zero angular velocity under an applied torque": `spinner`, with no
  `inertia`, on the same motor hinge. Every state's `pos` and `angular` are finite, and every `angular` component is
  within 1e-6 deg/s of 0.
- **"Falls and swings normally ... instead of freezing the chain".** This is read as moving as the same chain does
  when the shapeless link carries a collision shape. The two imports differ only in that one element: every body of
  the shapeless import stays within 10 mm of the shaped import's same body, at every one of the 121 states. The
  shaped twin carries `centre_of_mass: [0, 0, 0]` from the import, which says nothing for a sphere centred on the
  link. `gimbal` must also drop more than 0.1 m in 1 s. At the base the shapeless chain isn't frozen outright
  (`upper` still swings and carries `gimbal`), but `gimbal` weighs nothing, so the chain leaves the shaped path by
  0.36 m.
- **"Any world whose dynamic bodies all have shapes"** is read as the ten worlds in `fixtures/shaped-worlds.json`.
  Six are base kit fixtures copied from the base's `behavior_fixtures` (`free_fall`, `bar_period`,
  `bar_period_centre`, `turntable`, `articulated/swing`, `articulated/frames/robot`). They cover written `mass`,
  `centre_of_mass` and `inertia`, and articulations. Four are *(ours)*: `shaped/inertia` and `shaped/mass` (ac1's and
  ac2's worlds with a 0.1 m sphere on each body), `shaped/2d` (ac4's with a 0.1 m circle) and `shaped/gimbal_chain`
  (`gimbal-chain-shaped.urdf` as imported). The merge base's readings are the sha256 of the `step_hashes` joined by
  `\n` and the sha256 of the stored record bytes. They were taken twice from the base build on this machine, gave the
  same values both times, and are written into the test. The record's key holds the carried crates' digests, so the
  implementation must not touch the carried vendor crates.
- **The refusal.** It is read in 3D and in 2D, each wanting an issue with `code: 'physics.missing_field'` and
  `path: 'bodies/faller/mass'`. The world also holds `spinner` with no mass; its own refusal is allowed and not read.

## Run them

```sh
npm ci
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  nice -n 10 sh scripts/lease cargo build --locked -j 6 -p deep-physics-rapier --bin deep-physics
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  node node_modules/vitest/vitest.mjs run --root tests/acceptance/4353 --no-file-parallelism --testTimeout=600000
node node_modules/typescript/bin/tsc -p tests/acceptance/4353/tsconfig.json
rm -rf tests/acceptance/4353/node_modules
```

Every file brings the debug `deep-physics` up to date with cargo (#191's `prebuild`), so the folder runs alone
(`lane.json`, `binary`). There is no hub, no network, no model, no GPU and no timing.

## What the implementer adds outside this folder

- The fix the issue's Scope names: a shapeless dynamic body with a written `mass` is built at that mass (and its
  `inertia`, or none for a point mass) in 3D and 2D, the `mass` output reads it, and `check` refuses a shapeless
  dynamic body with no `mass` with `physics.missing_field` at `bodies/<id>/mass`.
- The planted name `shapeless_mass_ignored`, accepted by `deep-physics --planted` on the shipped build. It builds a
  dynamic body with `shapes: []` at 0 kg, as the base does, and changes nothing else. The planted tests expect these
  readings, which the base binary gives without the flag: ac1's and ac2's `faller` at y = 10 m within 1e-4 at 1 s,
  failing both the mass and the fall judge; ac4's `faller` at y = 10 m within 1e-4; ac3's chain off the shaped
  chain's path, naming `gimbal`. Its `check` is the shipped one, so the planted bakes must still be accepted.
