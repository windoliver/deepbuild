# Acceptance tests for #5917: gear, rack and pulley joints as a coupling inside one articulation

Written first, blind, from issue #5917, the design sections it links (Joint `joint@1`; World and backend
`physics.world@1`; Physics: behavior kit; The physics module), the design lines proposed in
`docs/spikes/4242/README.md`, and base commit `b15d8b1968`, by a job that never saw an implementation or any other
worktree, branch, stash or pull request. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute
goes to a blind redraft.

## Files

| File | Criterion | Tests |
|---|---|---|
| `ac1-ac3-kit.test.ts` | AC1 `#5917.c42ae48b`: the three pulleys; planted `coupling_dropped` | 2 |
| | AC2 `#5917.e37e2feb`: the gear pair; a third, uncoupled hinge keeps the engine's damping; planted `coupled_hinges_damped` | 3 |
| | AC3 `#5917.f9ae1d77`: the rack and pinion; planted `rack_opposite_sign` | 2 |
| `ac4-seek-and-unchanged.test.ts` | AC4 `#5917.49e35941`: each fixture's seek to step 30; two worlds with no coupling against the merge base; planted `checkpoint_drops_couplings` | 3 |
| `ac5-ac6-refusals-and-caps.test.ts` | AC5 `#5917.324d0f38`: what the check admits and refuses; planted `caps_allow_dynamic_gear` | 2 |
| | AC6 `#5917.e37f58d5`: the declared sentences and the two design lines | 1 |
| `helpers.ts` | the runner's calls, the kit's rows, the readings, over `../191/helpers.ts` (imported read only) | |
| `twins.json`, `lane.json`, `tsconfig.json` | each criterion's planted names; why the folder runs alone; the type-check | |
| `BASE-FAILURE.txt` | the suite run once at the base | |

## The surface

The release `deep-physics` runner (#191's `release` build), JSON lines in, one reply a line:

- `behavior_fixtures` gives each new fixture's own world document. The tests check that world against the issue's words,
  then `bake` it and work the reading out from the body states or the joint's `joint_coordinate`.
- `behavior_kit` gives each fixture's row: `measured`, `answer`, `tolerance`, `result`, and on a broken row `joint` and
  `what`.
- `seek` over a `bake` kept in a store, with `checkpoint: {every: 16}`; `check`'s issues.
- AC6 reads `RAPIER3D` in `crates/deep-canvas-physics/src/caps.rs`, since no call replies its declared list, and the two
  design documents.

## Planted names

The implementer adds these to the runner's `--planted` list, each changing only what it names:

| Name | What the wrong program does |
|---|---|
| `coupling_dropped` | the wrapper builds a dynamic world without any gear, rack or pulley: the check accepts the world and no coupling runs, so both weights of a pulley fall freely |
| `coupled_hinges_damped` | the wrapper couples as it should and leaves the engine's 0.1 N·m·s/rad on the coupled hinges |
| `rack_opposite_sign` | the wrapper couples a rack's slider at -`ratio` times the hinge's angle |
| `checkpoint_drops_couplings` | a restore from a checkpoint leaves the couplings out, so the steps after it run uncoupled; building and playing are right |
| `caps_allow_dynamic_gear` | at the base already: the check accepts every `gear` in dynamic mode, so `check` gives no issue that names one whose hinges aren't articulated or are in two articulations |

## Readings where the issue leaves a choice

- **The acceleration** of every fixture is twice the squared term of the least-squares parabola through all its samples,
  as the issue writes for the pulleys. The gear's is fitted to the second hinge's `joint_coordinate` in rad, the rack's to
  the slider's `joint_coordinate` in m, so its sign is the coordinate's.
- **The answer** is the issue's closed form, with g = 9.81 m/s². A kit row's `answer` may hold the closed form or the
  issue's printed figure.
- **The string's length** is the sum of each weight's distance to a ground point 2 m up, straight above where it starts,
  at every step. A fixture may write its `pulley` ground points or leave them out.
- **"From one fixed root"**: the two coupled joints have the same `a`, the world or a static body.
- **"Naming the joint"** in a kit row or an issue: the coupling joint or either joint its `of` names.
- **The first of `of`** is the gear's driven-by-motor hinge and the rack's pinion, as the issue's Scope orders them.
- **22.7% under** is read within 0.1 of a point, from the bake and not from the kit's row.
- **The refused worlds** are the kit's own worlds changed in one place: the second joint's `articulated` left out, its
  `a` moved to a second static body, `length_min` or `length_max` added under `pulley`, or a path joint added. A refusal
  names a joint when its `path` starts `joints/<ID>`. The Scope's refusal of an unarticulated rack or pulley and of
  `length_max` is held beside the criterion's four.
- **The uncoupled hinge** (Scope: the articulation's other turning coordinates keep the engine's damping) is the gear
  fixture's first hinge and disc copied 5 m aside on the same root, turned by 1 N·m. The damped closed form is
  2.146 rad at 0.5 s; an undamped disc turns 3.125 rad.
- **"From its checkpoint at step 16"**: the test writes `checkpoint: {every: 16}` on each fixture's world, and the seek's
  `from` must be 16.
- **The merge base's step hashes** were recorded at `b15d8b1968` with its release runner: the last hash and the sha256 of
  all 61, joined by newlines, of one world of articulated hinges and sliders and one of a separate hinge and a contact.
- **AC6** has no planted program, as the criterion names none; the base's own text fails it.

## Run

```sh
DEEP_LEASE_WAIT=120 scripts/lease cargo build --release --locked -p deep-physics-rapier --bin deep-physics
node scripts/throttle.mjs test --wait 240 -- npx vitest run --root tests/acceptance/5917 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/5917/tsconfig.json
```

With the folder as its root, vitest reads no config of the checkout's, which needs the packages built first.

At the base every test fails but the merge base's step hashes, which hold there by definition.
