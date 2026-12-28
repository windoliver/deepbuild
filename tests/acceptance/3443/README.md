# Acceptance tests for #3443: a rigid body or collider Rapier disables for a non-finite state writes `fault {kind: nan}`

Written first, from issue #3443 (its opening paragraph, Scope, seven acceptance criteria and Proof), the design
sections it links (technical design: The physics module, Bake and golden, Dogfooding; canvas primitives: Occurrence
list, World and backend `physics.world@1`), AGENTS.md and base commit `2d8281c90`, by a job that never saw an
implementation. Nothing was built or run here: the implementer runs the suite on the base first and saves its output
as `BASE-FAILURE.txt`. The implementer doesn't edit these files (AGENTS.md, Proof); it adds the cargo feature below,
the twins named below (`twins/<name>/...` and `twins.json`), and nothing else here. A dispute goes to a blind redraft.

## What was read

- `crates/deep-physics-rapier`: Cargo.toml (`[features]`), src/main.rs, lib.rs (the step, `soft_faults`), soft.rs
  (`quarantined`), occurrences.rs, planted.rs, dim2.rs, runner.rs (`bake`, `golden`), runner/audit.rs, runner/replay.rs,
  runner/dims.rs.
- `crates/deep-canvas-physics/src`: occurrence.rs (`json`, `FAULTS`), doc.rs and doc/dims.rs (body fields, 2D shapes).
- `tests/acceptance/191`, `2009`, `2010`, `2012`, `2098`, `2317`, `2434`, `3258`, `524` (helpers, lane.json, twins).
- `scripts/physics-budget.mjs`, `scripts/benchmark.mjs` (`judgeLimit`), `scripts/proof-change.mjs` (criterion IDs),
  `scripts/comment-ratchet.mjs`, `scripts/wait-ratchet.mjs`.
- `docs/evidence/2010/golden-macos.json` and `docs/evidence/2012/golden-macos.json`: the cross-machine goldens on
  main, #2010's and #2012's pile of twelve boxes and a ball, 361 and 241 step hashes.

## The test build

One cargo feature of `deep-physics-rapier`, **`test-nan-plant`**, declared in its `[features]` beside the other
`test-*` features, and nothing else in the build changes:

```sh
cargo build --locked -p deep-physics-rapier --bin deep-physics --features test-nan-plant
```

In a build with it, the 3D backend (rapier3d) and the 2D backend (`dimensions: 2`, rapier2d) each plant, once, after
step 10 has finished and before the engine runs step 11 (the backend's own step count is 10 as step 11 starts), so
the rows it causes carry `step: 11`:

| Body ID in the world | What the plant sets | 3D | 2D |
| --- | --- | --- | --- |
| `nan_velocity` (dynamic) | its linear velocity's x to NaN, the body woken | `(NaN, 0, 0)` | `(NaN, 0)` |
| `nan_shape` (dynamic) | the shape of the collider of its shape use 1 (its second `shapes` entry) to a shape of NaN size; the body's own mass properties, pose and velocity are left as they were, so the collider alone is non-finite | a ball of radius NaN | a disc (ball) of radius NaN |

A world with neither ID is untouched, and the plant runs on every call that steps a world (`bake` and `audit` here).
The plant is the fixture, not the fix: it makes the state non-finite, and the shipped reading of the engine's report
is what the tests judge.

## What the tests expect of a row

A row is read from a `bake` reply's `occurrences`, as `deep_canvas_physics::occurrence::json` lists it today:

- the body: `{step: 11, kind: "fault", a: "nan_velocity", b: null, fault: {kind: "nan"}}`;
- the collider: `{step: 11, kind: "fault", a: "nan_shape", a_use: 1, b: null, fault: {kind: "nan"}}`, the shape use
  as `a_use`, written without a `b_use` (today `json` writes `a_use` only beside `b_use`).

A collider's row is the only `fault {kind: nan}` row its body writes, even if the engine lists the body too. A
`physics.audit` failure by its nan rule is the one it writes today: `{rule: "faults", fault: "nan", id, step, what}`,
its `what` naming the body and `step 11`.

## The worlds (`worlds/`)

All four: 120 Hz, 4 substeps, no gravity, two dynamic bodies kept awake (`sleep: false`) moving at 2 m/s along +x,
3 m apart, so nothing touches, rests or wakes in the 60 steps, and `physics.audit` finds nothing else wrong with the
3D one (no contact, and its energy rule's one-second window is longer than the run).

- `velocity-3d.json`, `velocity-2d.json`: `nan_velocity` (a 0.5 m box in 3D, a 0.25 m disc in 2D) and `bystander`.
- `shape-3d.json`, `shape-2d.json`: `nan_shape` with two shape uses (box then ball in 3D, disc then pebble in 2D) and
  `bystander`.

## The tests

Each file builds the test build once (helpers.ts, into this checkout's `target/`, the binary copied out). Every
fixture bakes 60 steps.

| File | ID | What it asserts | Wrong program it fails on |
| --- | --- | --- | --- |
| ac1-velocity-row | #3443.ec560f84 | step 11 holds exactly one `fault {kind: nan}` whose `a` is `nan_velocity`; `bystander` writes none. The message names step 11 and the count found | merge base: no feature to build. Twin **soft-only**: the change with the step reading only the report's soft bodies, as main does: step 11 holds 0, named |
| ac2-shape-row | #3443.52f615ba | the bake's `fault {kind: nan}` rows are exactly `[{step: 11, a: nan_shape, a_use: 1}]` | twin **soft-only** (no row) |
| ac3-written-once | #3443.6f36ec82 | over 60 steps, `nan_velocity` and `nan_shape` each write one row, at step 11; the message names each body's count and how many fall in steps 12 to 60 | twin **every-step**: a reader that writes a row for every disabled body (`!is_enabled()`) at every step: 50 rows each, steps 11 to 60, named |
| ac4-audit | #3443.826335b8 | `physics.audit` over `velocity-3d` for 60 steps answers `FAIL` with exactly one failure, the nan rule's, `id: nan_velocity`, `step: 11`, its `what` naming both | twin **soft-only**: the audit answers `PASS` with no failures, which the message prints with the bake's rows: that is the merge base's reading of the same bake, shown |
| ac5-flat-world | #3443.115d5ec0 | `velocity-2d` and `shape-2d` each write the rows the 3D world writes for the same plant, and those are one row at step 11 naming the body (and `a_use: 1` for the collider) | twin **solid-only**: the report read in the 3D backend alone, the 2D one writing none. **soft-only** fails it too |
| ac6-goldens-and-budget | #3443.a01a532a | two processes of the test build bake each of the four fixtures to the same 61 step hashes and the same lists; this checkout's release build bakes each golden's world on main to every one of its step hashes, and writes the same `occurrences` and `occurrences_hash` as the merge base's release build | twin **lists-every-body**: a reader that writes a `fault {kind: nan}` row for every body it reads, disabled or not: the pile's list differs from the merge base's at its first row |
| ac6-goldens-and-budget | #3443.56d96881 | `node scripts/physics-budget.mjs` times #2012's pile (240 steps) on this checkout's release build and the merge base's, run for run; each run's step p95 here over the merge base's beside it is judged by `judgeLimit` at 1.05, the lane's smallest margin. Off a reference Mac at rest it reads `INCONCLUSIVE:` and fails, never passing | the merge base can't fail it (it is its own base). Twin **serializes-world-each-step**: a reader that, each step, serializes the whole world (`bincode`) to look for disabled bodies |

The budget's limit, 1.05, is "within its margin": the margin the design names is the larger of 5% and the five runs'
spread, and `judgeLimit` adds the spread on top of 1.05 before it reads `FAIL`.

## Twins the implementer adds

`twins.json`, mapping each ID above to the twin names in its row (`soft-only`, `every-step`, `solid-only`,
`lists-every-body`, `serializes-world-each-step`), each a copy of the changed source under
`twins/<name>/<repo path>` or a `lines.json`. Each twin is the change with only the wrong behavior its row names.

## Run them

```sh
NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 npx vitest run --root tests/acceptance/3443 --testTimeout=600000
npx tsc -p tests/acceptance/3443/tsconfig.json
```

`lane.json` runs the folder alone: every file builds `deep-physics` into this checkout's `target/`, ac6 builds the
merge base's release build in its own checkout under `target/acceptance-191-base/`, and ac6's budget test is timed.
ac6 holds both of its criteria so the merge base's build is made once, in one file.
