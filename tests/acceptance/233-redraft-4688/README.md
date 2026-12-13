# #233.f4f81b7b, blind redraft: math@1's budgets, judged by idle cores

A first draft from these sources only: issue #233's body, issue #4609's body (a timing run is loaded when it left under
one core idle; the one-minute load decides nothing), the criterion's text, and the base export of `main` at
`98d8c9d0e`. Nothing of #233's own acceptance suite was read. Per AGENTS.md the implementing agent doesn't edit these
files; a dispute goes to this job's blind redraft.

> Budgets, on the reference Mac in the local preflight, compared with the merge base: a math@1 document costs nothing
> per frame beyond the items it expands into, its frame time equal, under the frame-budget rule, to that of its
> expansion written by hand; a planted pack that expands again each frame adds work and fails, naming the recipe

## What was read

`AGENTS.md`, `GLOSSARY.md`, `docs/technical-design.md` ("How we know version 0 works": Dogfooding, Wrong programs,
"Failing on an assertion", Criteria to tests), `docs/parallel-proof.md` (12a), `scripts/benchmark.mjs` (`judgeLimit`,
`fingerprint`, `idleMark`, `idleSince`, `measureOnce`, `validateBudgets`), `scripts/budget-tasks.mjs`,
`tests/acceptance/1832/README.md` (the line form of a twin), `benchmarks/canvas.mjs` (`runs`, `release`, `once`, the
`math` workload, `judge`), `benchmarks/canvas-judge.mjs`, `benchmarks/math.mjs`, `benchmarks/tasks/0166-canvas-math.json`,
`crates/deep-show/src/math_twins.rs`, the planted branch in `crates/deep-show/src/frames.rs` and the `planted` parsing
in `crates/deep-show/src/main.rs`, and, for conventions, `tests/acceptance/226/ac7-budgets.test.ts`,
`149-redraft-3865/`, `556/ac05-budgets.test.ts` and `4609/`.

## How to run

```sh
npm ci                                                  # once, if node_modules is missing
node --test tests/acceptance/233-redraft-4688/budgets.test.mjs
```

Run it alone (`lane.json`). It builds release `deep-gpu` and `deep-show` through the bench itself
(`benchmarks/canvas.mjs math` runs `cargo build --release`), and needs `origin/main` in the checkout for the merge base.

Run time, estimated, not measured: the two release builds (minutes from a warm target, much longer cold), then a
warm-up and five rounds of `deep-gpu run` with two `frame_budget` calls of 5 s each at 1920 × 1080 (each with its own
warm-up and five runs), about 6 to 10 minutes, then two `deep-show run`s of seconds. The bench is bounded at 2 h.

## The test

One `node:test` test, `budgets.test.mjs`:

`#233.f4f81b7b a math@1 document costs nothing per frame beyond its expansion and draws in the frame time of its
expansion written by hand, under the frame-budget rule; a planted pack that expands again each frame adds work and
fails, naming the recipe`

In order:

1. **The record the perf lane compares with the merge base.** `benchmarks/budgets.json` (with `benchmarks/tasks/`)
   holds the task `canvas-math`, command `node benchmarks/canvas.mjs math`, targets
   `{ math_over_hand: 1.05, frame_expansions: 0 }`, naming `#233.f4f81b7b` among its criteria, and
   `validateBudgets` accepts it against the merge base's file (`git merge-base HEAD origin/main`).
2. Off macOS: skipped, `INCONCLUSIVE` (the frame budget is drawn on Metal).
3. **The bench, under a planted load.** `node --import load-above-cores.mjs benchmarks/canvas.mjs math`. The preload
   sets `os.loadavg()` to `2 × cores + 1` and calls `syncBuiltinESMExports()`; `os.cpus()` stays real, so each run's
   `idle` (from `idleMark`/`idleSince` in the bench's `runs`) is the machine's own. The report must name `canvas-math`, a
   release build, five runs; every run's `frame_expansions` is 0 (a count, judged on any machine); every run read both
   documents' GPU p95; every run's `loadStart` and `loadEnd` read above the cores (the plant took).
4. **Nothing per frame, and the plant** (after the timing verdict of step 5 is computed and printed). `target/release/deep-show run` on the same math@1 document (axes on
   x [−3, 3, 1] and y [0, 9, 3] over 8 × 5 units, x² plotted, a square a channel moves), `deep show`, then `eval` at
   0.5 s and 0.55 s. `ax` and `curve` each expand at check into derived items; the frame at 0.55 s runs no node for
   either instance and no `pack.expand` node. With `planted: "math_expands_each_frame"` the same frame runs at least
   one such node, and the work listed names a `math.axes` or `math.plot` recipe.
5. **The frame time, by the frame-budget rule.** `judgeLimit({ limit: 1.05, runs: math_over_hand per run, fingerprint:
   the report's, loads: each run's { start, end }, idle: each run's idle })`, imported from `scripts/benchmark.mjs`.
   - `PASS` passes. `FAIL` fails at an assertion starting `FAIL:`. `BLOCKED` fails.
   - `INCONCLUSIVE` on a fit reference Mac (a probe `judgeLimit` call on the report's fingerprint with five runs at the
     limit, loads of 0 and one core idle reads `PASS`) with every run's `idle` ≥ 1000, and a reason other than the
     five runs' spread: fails at an assertion, `the judge read the load`.
   - Any other `INCONCLUSIVE` (not a reference Mac or not fit, a run under one core idle, the five runs straddling the
     limit within the margin): skipped with a message starting `INCONCLUSIVE`.

## Expected values

- `frame_expansions` 0 in each of the five runs; no instance or `pack.expand` node in the frame at 0.55 s.
- `math_over_hand` (median GPU p95 of the math@1 document over that of its hand-written expansion) within 1.05 in all
  five runs.
- Under `math_expands_each_frame`: one or more `pack.expand` nodes, naming `math.axes`/`math.plot`.

## Readings where the issue leaves a choice

- **"Equal, under the frame-budget rule"** is read as the math@1 document's GPU p95 (the frame-budget rule's five runs
  after warm-up at 1920 × 1080, 5 s, 60 fps, as `frame_budget` measures it) over its hand-written expansion's, at most
  1.05: equal within the lane's smallest margin (5%). The ratio is per run of the bench, five runs, judged by
  `judgeLimit`. The bench's own `byHand` builds the hand-written expansion from `deep show`'s reported expansions.
- **"Costs nothing per frame beyond the items it expands into"** is read twice: the bench's `frame_expansions` count
  (0 every run) and this test's own `deep-show` frame at 0.55 s, which runs nothing for an instance.
- **"Adds work and fails, naming the recipe"** is read as nodes that ran in the frame (work) for the instances, each
  listed with its recipe: the node's own `kind` where it carries one, else the instance's kind in the document. The
  plant is `deep-show`'s `planted: "math_expands_each_frame"`; it is not timed (the issue names the work, and it is a
  count on any machine).
- **"Compared with the merge base"** is read as the perf lane's comparison of the `canvas-math` task: the task is held
  and the lane's validator accepts it against the merge base's `budgets.json`. The lane's own p50/memory comparison is
  not run here.
- **The document** is the issue's first criterion's axes and parabola plus a moving square, so frames change.
- **The load plant** is in the bench process (`--import`), where the loads the judge is given are read; `judgeLimit`
  itself is called in the test process with those loads.
- **A spread INCONCLUSIVE** (runs straddling the limit) with idle cores and a fit Mac is a skip, not a failure: it is
  not the judge reading the load.

## Wrong program

`twins/judge-reads-load/lines.json` (line form of `tests/acceptance/1832/README.md`), named in `twins.json` under
`#233.f4f81b7b`: in `scripts/benchmark.mjs`'s `judgeLimit`, the three lines that read `idle` become two lines that read
`loads`: INCONCLUSIVE when a run's load at its start or end is at or above `cpus().length`, `idle` ignored. With the
planted load every run reads loaded, the probe (loads of 0) still reads `PASS`, so on a fit reference Mac with idle
cores the test fails at `the judge read the load`. Elsewhere it is skipped `INCONCLUSIVE`, as is the right program.

## Return 1: the run on the reference Mac

The first draft ran once on the reference Mac at main (about 266 s) and failed at `the planted pack that expands again
each frame adds work to the frame`: with `planted: "math_expands_each_frame"` the frame at 0.55 s ran no node for `ax`
or `curve` and no `pack.expand` node. Everything before it held (the record, the bench's five runs, the planted load).

Reading the export, the fault is the program's, not the test's: `deep-show`'s plant (`frames.rs`, `math_twins::expand_again`)
checks again the form the session holds, and that form is the drawn one (`checked_form` → `expands::drawn`), in which
each math@1 instance is already a `group@1` or gone, so the check expands nothing and the plant adds no work. The
criterion asks that the planted pack add work, so the assertion stays as it was.

Changed on this return, to make the failure say more and hide less:

- The timing verdict (`judgeLimit` on the five runs) is computed and its line printed before the `deep-show` checks,
  so a fault in the plant no longer hides the frame-time reading. Its assertions still come last, unchanged.
- The plant assertion's message lists the nodes the planted frame ran.

The twin, its `find` lines, the criterion ID and the expected values are unchanged.

## What this draft does not prove

- Not type-checked by `tsc` (JavaScript); `node --check` was run on both `.mjs` files.
- Nothing was run here: no build, no bench, no `deep-show`, no lane. The run time is an estimate.
- The merge base's binaries are not timed against the change's; the perf lane does that from the `canvas-math` task.
