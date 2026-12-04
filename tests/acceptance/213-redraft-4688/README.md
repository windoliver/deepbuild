# #213, budgets: blind redraft under #4609's timing rule

Criterion **#213.16543e66**: "Budgets, on the reference Mac in the local preflight, compared with the merge base: 256
rays in a level of 300 static shapes are answered in under 1.3 ms of CPU; a mirror of a 1,000,000-element f64 array
whose writer changed 1% in 64 runs costs under 0.1 ms a step; and an item without services or mirrors gains no work".

## What this job read

Issue #213's body, issue #4609's body and the criterion text; in the export of `main` at 98d8c9d0e:
`docs/technical-design.md` (How we know version 0 works with Dogfooding and Wrong programs; The logic module:
Between-step services, Mirror reads), `AGENTS.md`, `scripts/benchmark.mjs` (`judgeLimit`, `idleMark`/`idleSince`,
`references`), `scripts/budget-tasks.mjs`, `benchmarks/canvas.mjs` (its `runs`, `release`, `once` and `judge`),
`benchmarks/canvas-judge.mjs`, `benchmarks/between-steps.mjs`, `benchmarks/tasks/0157-logic-between-steps.json`, and
other suites' conventions (`tests/acceptance/1832/README.md` for the line form, `4609`, `262-redraft-1830`,
`212-redraft-3975`, `1432`, `2627`).

## How to run

```sh
node --test tests/acceptance/213-redraft-4688/
```

It runs alone (`lane.json`): it builds release `deep-show` and `deep-logic` and #544's assembler through the task's own
command, then times a warm-up run and five runs.

## The test

`budgets.test.mjs`, one test, **`#213.16543e66 256 rays in a level of 300 static shapes are answered in under 1.3 ms of
CPU, ...`**:

1. **The judge decides by the cores left idle.** `pinned-load.mjs` sets `os.loadavg` to `2 × cores + 4` and calls
   `syncBuiltinESMExports()`, and the test imports it before `scripts/benchmark.mjs`, so every load the judge could read
   in this process is above the core count. `os.cpus()` stays real. Before anything is built, `judgeLimit` gets five
   runs within the limit, each with 2,000 thousandths of a core idle, the pinned loads, and a stand-in fit reference
   Mac's fingerprint. It must read PASS.
2. **The preflight's task.** `benchmarks/budgets.json` (with `benchmarks/tasks/`, read by `budgetsText`) holds
   `logic-between-steps`, whose command is `node benchmarks/canvas.mjs between-steps`, whose targets are exactly
   `cast_256_ms: 1.3`, `mirror_1pct_ms: 0.1`, `idle_work: 0`, and whose `criteria` name #213.16543e66. The local
   preflight compares that task with the merge base (`scripts/perf.mjs`).
3. **The task's runs.** The test runs that command as `node --import pinned-load.mjs benchmarks/canvas.mjs
   between-steps`, so the loads the bench records for each run (`loadStart`, `loadEnd`) are pinned too. The test asserts
   that they read the pinned value. The report must name a release build and give five runs after its warm-up.
4. **No added work (judged on any machine).** Every run's `idle_work` must be 0. That is the number of steps at which
   an item with neither services nor mirrors read any service or mirror time. Every run's `cast_256_ms` and
   `mirror_1pct_ms` must be finite and above 0.
5. **The times.** `judgeLimit` judges `cast_256_ms` against 1.3 ms and `mirror_1pct_ms` against 0.1 ms. Each call gets
   the five readings, the report's fingerprint, the runs' loads and each run's `idle`.
   - FAIL or BLOCKED fails the test.
   - On a fit reference Mac (model, chip and memory one of `references`, mains power, Low Power Mode off, thermal state
     nominal, macOS build read), where every run's `idle` is 1,000 or more, both must read PASS. INCONCLUSIVE fails
     there.
   - Anywhere else, anything but PASS skips with a message that starts `INCONCLUSIVE`.

### How each run lasts over 100 ms

The runs are `benchmarks/canvas.mjs`'s own: each is one call of the task's `measure`. That call runs three
release-binary processes: `deep-show` stepping the volley item 60 steps beside the 300-box level, `deep-logic` baking 64
steps of a 1,000,000-element f64 writer and its mirror, and `deep-show` stepping the idle item 30 steps. Each run's
`idle` is `idleSince(idleMark())` over that call, so it lasts far over 100 ms. The criterion's numbers are per-step
medians that the binaries read inside a run (`service_ns`, `mirror_ns`). They are not the run's length.

## Expected values

| Reading | Expected |
|---|---|
| `cast_256_ms`: CPU time `physics.cast@1` takes to answer 256 rays in the 300-static-box level, median per step | under 1.3 ms on the reference Mac |
| `mirror_1pct_ms`: time to update a mirror of 1,000,000 f64 whose writer changed 1% in 64 runs, median per step | under 0.1 ms on the reference Mac |
| `idle_work`: steps at which an item without services or mirrors does service or mirror work | 0, on any machine |

## Readings where the issue leaves a choice

- **"In the local preflight, compared with the merge base."** Here this means the task that the preflight's perf lane
  runs on both sides. The test checks that the task exists with the criterion's targets, then runs that same command
  on this checkout. The test does not repeat the merge-base comparison. There is no git history in a lane copy, and
  `scripts/perf.mjs` / the budget window already do that work.
- **"An item without services or mirrors gains no work."** This is read as the task's `idle_work` count. It is judged on
  every machine, as the task's record says. That count is: steps whose `service_ns` or `mirror_ns` is non-zero.
- **The bench surface.** The test runs `benchmarks/between-steps.mjs` as it is on main, because it is the task's
  command. This job did not write its own scene or programs: the programs need #544's assembler, and this job may not
  import from another suite's folder.

## Wrong program

`twins/decides-by-load/lines.json` edits `judgeLimit` in `scripts/benchmark.mjs`. It replaces the three lines that read
`idle` with lines that read `loads`: a run is loaded (INCONCLUSIVE) when its load at start or end is at or above
`cpus().length`, and `idle` is ignored. Its `find` matches one place in the export, and the edited file passes
`node --check`. Under it, step 1's `judgeLimit` reads INCONCLUSIVE on the pinned load. The test then fails at its
`assert.equal(probe.status, 'PASS', ...)`, on any machine and before any build. `twins.json` maps #213.16543e66 to it.

## What this does not prove

- **The merge-base comparison of the whole command** (p50, peak memory, instructions retired). That is `scripts/perf.mjs`'s
  job in the preflight; no test here runs it.
- **Whether the bench's readings are honest.** `service_ns` and `mirror_ns` are the binaries' own readings, as the task
  records them. This suite does not time the rays or the mirror from outside.
- **Wall time.** The release builds of `deep-show` and `deep-logic` on a cold `target/` are the slowest part. The
  command is bounded at 16 minutes and the test at 17, inside the lane's 20-minute cap. On a cold target that may be
  tight. This job built and ran nothing.
