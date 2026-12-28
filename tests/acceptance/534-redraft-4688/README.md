# #534, criterion `#534.e281f3dd`, redrafted blind under #4609's rule

The criterion: budgets, on the reference Mac in the local preflight, compared with the merge base: rewriting a 1 MB
program takes under 200 ms once at check; a flock step takes under 0.5 ms of CPU with the metering; a checkpoint of a
4 MiB memory under 2 ms; a save of a 4 MiB memory reads back whole in under 50 ms off the UI thread; and a piece without
logic gains no work per frame.

This draft judges each limit with `scripts/benchmark.mjs`'s `judgeLimit`, where a run counts by the cores the machine
left idle over it (#4609), never by the one-minute load.

## What I read

Issue #534's body, #4609's body and the criterion, and in the base export: `docs/technical-design.md` (The logic
module: Sandbox and budgets, Logic bake and checks, Saves; How we know version 0 works, Wrong programs, Dogfooding),
`docs/parallel-proof.md` (sections 3, 7 and 12a), `AGENTS.md`, `GLOSSARY.md`, `tests/acceptance/1832/README.md` (the
line-twin form), `scripts/benchmark.mjs` (`judgeLimit`, `idleMark`, `idleSince`, `fingerprint`, `references`),
`scripts/loads-lint.mjs`, `scripts/proof-runs.mjs` (`atAssertion`, `twinsOf`), `crates/deep-logic` (`README.md`,
`src/main.rs`, `src/lib.rs`, `src/live.rs`, `src/saves.rs`, `src/piece.rs`, `src/piece/checks.rs`,
`src/world/world_impl.rs`, `src/world.rs`, `src/bake.rs`, `src/budget.rs`), `crates/deep-canvas-sandbox/src/check.rs`,
and for conventions `benchmarks/logic-budgets.mjs`, `benchmarks/logic.mjs`, `tests/acceptance/532/` and
`tests/acceptance/4609/`. Nothing here is imported from another suite.

## How to run

On the reference Mac, from the checkout's root, with Node 24 and rustup's cargo:

```sh
node --test tests/acceptance/534-redraft-4688/budgets.test.mjs
```

The first test builds `cargo build --locked --release -p deep-logic --bin deep-logic` (into `CARGO_TARGET_DIR` when it
is set); a cold build takes minutes. After it, each test takes a few seconds: a warm-up run and five runs.

## The surface

`deep-logic`, the release binary, over its JSON lines (one call a line, one reply a line), each run a fresh process:

| Budget | Calls | One run's reading | Limit |
|---|---|---|---|
| Rewriting a 1 MB program once at check | `about` (which answers its interface, `logic@1`, and no `ok`), then `check` of at least four different programs of 1,048,576 bytes or more, until the run has lasted 400 ms | mean wall time of a `check` call, from the line sent to the reply read, in ms | 200 |
| A flock step, metered | `view` of the flock (60 Hz), then `frame` with `play: true` (1/60 s on) until 600 frames and 400 ms | the frames' summed `eval_ns` (the render worker's thread CPU for its steps) over their summed `steps`, in ms | 0.5 |
| A checkpoint of a 4 MiB memory | `bake` of 1,800 steps of a 64-page program that writes every page each step, `checkpoint: {every: 60, budget: 256 MiB}`, until 400 ms | median `ns` of the bake's `ring.state.checkpoints`, each of which must hold `memory` = 4 MiB, in ms | 2 |
| A save of a 4 MiB memory, read back whole, off the UI thread | `bake` of 600 steps of that program with `saves: {slots: 1, request: "save"}` into a fresh `saves_dir`; the program asks for slot 1 at steps 30, 90, ..., 570, until 400 ms | median `write_ns` of the bake's `saves` (from the asking step's end until the save read back whole and was renamed), in ms | 50 |
| A piece without logic gains no work per frame | `view` of `{seed: 534, items: {}}`, then `frame` with `play: true` until 2,000 frames and 400 ms | mean of `eval_ns + saves_ns` per frame, in ns | 0 |

Alongside the timed readings the tests assert, on every run: each reply is `ok`; the checked program is the 1 MB one
sent; the flock's bake meters each step (`fuel` > 0) and its positions move; the live flock steps; every ring
checkpoint holds the whole 4 MiB; exactly ten saves, each with `on_ui_thread: false`, the newest kept on disk with at
least 4 MiB; and every frame of the piece without logic reports `steps`, `eval_ns` and `saves_ns` of 0.

## Timing (#4609)

- Each budget is one top-level `node:test` test: a warm-up run, then five runs. Each run's `idle` is
  `idleSince(idleMark())` from before its process starts to after it exits, in thousandths of a core; each run lasts
  400 ms or more, so no run is under the 100 ms the counters resolve.
- The load is pinned. `helpers.mjs` replaces `os.loadavg` with a function returning twice the cores plus one and calls
  `module.syncBuiltinESMExports()`, in the process that calls `judgeLimit`. The `loads` it passes are that reading at
  each run's start and end. `os.cpus()` stays real. So only `idle` can decide.
- Verdicts: `PASS` passes. `FAIL` fails. `BLOCKED`, and a build that fails, throws. `INCONCLUSIVE` on a fit reference
  Mac (one of `references`, mains power, Low Power Mode off, thermal state nominal, a macOS build) with every run's
  `idle` >= 1000 and the five runs all within the limit, or all over it by the margin, fails at its assertion: the
  judge read the load. Any other `INCONCLUSIVE` is a skip whose reason starts `INCONCLUSIVE` and names why (not a
  reference Mac, a condition, a run under one core idle, or five runs on both sides of the limit).

## The wrong program

`twins/judges-by-load/lines.json`, named under `#534.e281f3dd` in `twins.json`, is a line twin of
`scripts/benchmark.mjs`: `judgeLimit` reads a run as loaded when its load at start or end is at or above
`cpus().length`, and ignores `idle`. Its one edit finds the three lines that read `idle` (they match once). Under it,
with the planted loads above the cores, every test's judge reads INCONCLUSIVE, and on a fit reference Mac with the
cores idle each test fails at the assertion in `judge` (`helpers.mjs`), after its run's other assertions passed.

## Readings where the issue leaves a choice

- **1 MB** is at least 1,048,576 bytes: one memory page, `init`, a `step` that stores its step, and about 4,300
  small functions with branches, blocks and stores, never called, so the rewrite has a 1 MB program's blocks to meter.
  Each check gets a program no earlier check saw, so nothing is reused between calls.
- **Rewriting once at check** is read through `check`'s wall time, since `deep-logic` reports no rewrite time of its
  own. That includes reading the 1.4 MB line and the checks around the rewrite, so it can only overstate the rewrite.
- **A flock** is 100 boids in one 60 Hz item, each step reading every other boid (cohesion and alignment within a
  radius of 10, separation within 2), O(n squared), writing `pos: vec2 x 100`. "Of CPU with the metering" is the render
  worker's thread CPU for the steps (`eval_ns`), on the rewritten, fuel-counting program, with `budget.fuel` at
  10,000,000 so no step traps.
- **A checkpoint of a 4 MiB memory** is any ring checkpoint of a 64-page memory whose every page was written since the
  one before, so each holds all 4 MiB; a run's reading is the median, as `benchmarks/logic-budgets.mjs` reads the ring.
- **A save of a 4 MiB memory** holds 64 pages with a nonzero byte. "Reads back whole in under 50 ms" is the save's
  `write_ns`, which the implementation counts from the end of the step that asked; a run's reading is the median.
  Saves are asked away from checkpoint steps, so no checkpoint's time is inside one.
- **No work per frame** is the logic module's own work reported for a frame: `steps`, `eval_ns` and `saves_ns`, judged
  against 0 (`judgeLimit` reads PASS only when all five runs are 0).
- **Compared with the merge base** and **in the local preflight**: by `docs/parallel-proof.md` 12a that is the budget
  window's comparison, once a task of `benchmarks/budgets.json` names this criterion. These tests judge the issue's
  limits on the change alone; they don't build or time the merge base.

## What this suite does not prove

- The merge-base comparison and the budget window's record (above).
- The web player's costs: every reading is the app's (wasmtime) runner.
- The UI thread's own time for a save; `on_ui_thread` is the implementation's report of where the writer ran.
