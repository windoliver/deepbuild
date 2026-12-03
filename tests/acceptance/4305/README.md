# Acceptance tests for #4305: play's bake keeps a series only for a body an output reads

Written first, from issue #4305 (its six acceptance criteria and their numbers), the design sections it links and base
commit `152ff3a5e`, by a job that never saw an implementation. None existed, and no other worktree, branch or pull
request was read. The code read to find the surface was the base's own: `crates/deep-play/src/worlds.rs` (`inline`,
`readings`), `crates/deep-canvas-physics/src/written.rs` (`arrays`) and `plot.rs`, `crates/deep-show/src/physics.rs`
(`physics_bake_read`), `benchmarks/physics.mjs` and `scripts/benchmark.mjs`. The suites of #1921, #1918, #2009, #522,
#524 and #1417 were read for their helpers and form. The implementing agent doesn't edit these files (AGENTS.md, Proof);
a dispute goes to a blind redraft of this job (design: Dogfooding).

## How to run

```sh
PATH=/opt/homebrew/opt/rustup/bin:$PATH NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 \
  npx vitest run --root tests/acceptance/4305 --testTimeout=600000 --no-file-parallelism
```

`lane.json` runs the folder alone: it builds deep-show and deep-physics in this checkout and in the merge base, bakes
the 801-body drop for 1,200 steps several times, and ac5 runs three earlier suites. `ac4-budgets.test.ts` is the timed
file.

The merge base is `git merge-base HEAD origin/main`. It is exported by `git archive` into
`target/acceptance-4305-base/<sha12>` (git-ignored) and built there with `--target-dir <that folder>/target` and
`CARGO_TARGET_DIR` unset, which is #1417's `mergeBaseShow` pattern. It is unset rather than empty because
deep-physics-rapier's build script runs `cargo tree`, which refuses an empty `CARGO_TARGET_DIR`.

## The surface under test

Taken from the base as it is:

- **The drop** is #1921's `dropScene` (../1921/helpers.ts) with `transport.span` set to `"10s"`, so play bakes it for
  1,200 steps at 120 Hz. It holds 801 bodies (`ground`, `boxes#1000…1399`, `balls#1000…1399`) and two outputs:
  `boxes` and `balls`, `{from: "<inst>#*", read: "pose", to: "items/<inst>"}`.
- **The four instancer arrays** `drop.boxes.pos`, `drop.boxes.rot`, `drop.balls.pos` and `drop.balls.rot` are read
  as play writes them. A `marks@1` item `set` names each as a column (`as: "f64"`, `part: "x"`), and `eval` at frame 0
  of `items/set/params/columns/<inst>_<pos|rot>` returns each column whole: its data as built and its `steps`. On the
  base this returns all 1,201 steps.
- **The merge base's occurrence list, step hashes and key** come from the base's `deep-show` call `world` (#540).
- **The velocity readout** is an `overlay.text@1` item `vy` (`anchor: "corner"`, `role: "readout"`,
  `template: "{value/1}"`) written by the output `fall`, `{from: "balls#1000", read: "velocity", to: "vy"}`. The
  drop's `sun` item is dropped from this scene, because the base refuses a corner readout beside a light.
  `items/vy/params/text` is read at frames 0, 1, 6, 30, 120 and 299.
- **The velocity reading** is a `marks@1` item `probe` whose column `y` names `drop.balls#1000.velocity`
  (`as: "f64"`, `part: "y"`, `encode.y: {column: "y"}`). `eval` of `items/probe/params/columns/y` returns its baked
  steps.
- **The no-`read` bake** is deep-physics's `{call: "bake", scene, world: "drop", steps: 1200, frame_rate: [60, 1],
  track: []}`, compared with the base binary's reply byte for byte.

This job's invention, kept to what the criteria need:

- **`deep-show` call `play_bake`** (this job's invention), `{call: "play_bake", doc, world}`. It bakes world `world`
  of the document as play's inline bake does (`deep_play::worlds::inline`) and answers `{ok, key, step_hashes,
  occurrences, kept}`. `key`, `step_hashes` and `occurrences` are the bake's own. `kept` maps each body that holds a
  series to the list of state fields its series keeps, for example `{"boxes#1000": ["pos", "rot"]}`. A body that holds
  no series is absent.
- **Planted names** (this job's invention) are three values of the scenario field `planted`, the base's mechanism for
  module twins. They are listed under Planted twins.
- **Budget task `physics-play-bake`** (this job's invention): `{"id": "physics-play-bake", "command": ["node",
  "benchmarks/physics.mjs", "play-bake"], "margin": 0.5, "targets": {"play_bake_peak_mb": 500, "play_bake_ratio": 2,
  "play_bake_600_peak_mb": 300}, "criteria": ["#4305.546cfb95", …], "initialReason": "Issue #4305 …"}` in
  `benchmarks/tasks/`.
  - `play_bake_peak_mb` is the peak resident MB of the 1,200-step bake and its arrays, in one process as play runs
    them.
  - `play_bake_ratio` is that bake's time divided by the same bake asked for no series. Both are timed in one run,
    alternated, five runs a side.
  - `play_bake_600_peak_mb` is the 600-step bake's peak.
  - `physics.mjs judge` holds each target under the reference-Mac rule. ac6 reads `initialReason` for the first
    reading (a figure in MB or GB), the machine (a `MacNN,NN` model) and the load (the word "load" followed by a
    number).

## Planted twins

Each one is a value of `deep-show run`'s scenario field `planted`:

| Name | Criterion | The wrong program |
|---|---|---|
| `play_bake_drops_read_body` | 1 | play's bake keeps no series for one body an output reads, so that body's rows of its output's instancer arrays aren't written after it is built |
| `play_bake_keeps_every_body` | 2 | play's bake keeps a series for every body, the static ground included (801 in the drop) |
| `play_bake_poses_only` | 3 | play's bake keeps only `pos` and `rot` for every body, so an output or a reading of `velocity` reads no velocity |

`twins.json` maps each criterion's ID to its twin.

## Criteria to tests

| Criterion | ID | Tests |
|---|---|---|
| arrays, occurrences, step hashes and key equal the merge base's; twin names the output and body | `#4305.e831768e` | `ac1-arrays-and-key.test.ts`: play_bake against the base's `world`, and the four arrays here against the base's; twin `play_bake_drops_read_body` |
| ground has no series; no velocity or contact impulse kept; one output on `boxes#1000` keeps one series; twin names the count | `#4305.6c2f3606` | `ac2-kept-series.test.ts`: the drop's `kept` (800 bodies, no `ground`, no `linear`, `angular` or `contact_impulse`), the one-output scene's `kept` (1); twin `play_bake_keeps_every_body` (801) |
| velocity read by an output, and by a reading, equals the merge base's; twin names the output | `#4305.f6dc31df` | `ac3-velocity-reads.test.ts`: the readout `fall` and the reading `drop.balls#1000.velocity` against the base; twin `play_bake_poses_only` |
| the budgets on the reference Mac | `#4305.546cfb95` | `ac4-budgets.test.ts`: the task's targets; INCONCLUSIVE unless `judgeLimit`'s rule finds a reference Mac at rest; then the task's own `judgeTargets` |
| earlier suites pass unchanged; a no-`read` bake answers as on the merge base | `#4305.48ea2972` | `ac5-earlier-suites.test.ts`: the base binary's reply byte for byte; `tests/acceptance/{2009,1918,1921}` unchanged from the merge base and passing |
| the task is in budgets.json with its first reading, machine and load | `#4305.39f48c8c` | `ac6-budget-record.test.ts`: #524's record check with #4305, and the reason's reading, machine and load |

The budget criterion never passes off a reference Mac or under load. It throws `INCONCLUSIVE: …; this is not a pass`.
