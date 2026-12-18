# #194 blind redraft under #4609: the catalog budgets

A blind redraft of #194's budget criterion, `#194.60b4ab87`, written from the issue's body, #4609's body (the rule a
timing judge follows now), the design ("How we know version 0 works": Dogfooding, Wrong programs, Failing on an
assertion, Criteria to tests), `docs/parallel-proof.md`, `AGENTS.md`, `GLOSSARY.md` and the repository's own sources
(`scripts/benchmark.mjs`, `scripts/budget-tasks.mjs`, `benchmarks/canvas.mjs`, `benchmarks/catalog.mjs`,
`benchmarks/tasks/0176-catalog-budgets.json`, `tests/acceptance/1832/README.md` for the twin's line form, and other
suites' `tsconfig.json`, `lane.json` and `twins.json`). The issue's own test folders weren't read.

## Run

```sh
npx vitest run tests/acceptance/194-redraft-4688
```

The one test builds release `deep-catalog` and `deep-logic` itself (through the bench, as the local preflight does),
so a fresh checkout needs `npm ci` first and a Rust toolchain. It runs alone (`lane.json`).

## What it proves, and the expected values

`budgets.test.ts`, one test, `#194.60b4ab87 the catalog budgets in the local preflight: ...`:

1. `benchmarks/budgets.json` (with its `tasks/` files, through `budgetsText`) holds the task `catalog-budgets` with the
   issue's targets: `pack_10000_rows_ms` 1000, `reach_5000_recipes_ms` 200, `economy_5000_recipes_ms` 200,
   `idle_work` 0, and names `#194.60b4ab87`.
2. It runs that task's own command (`node benchmarks/canvas.mjs catalog`) six times, once to build and warm up and
   five times measured. Each run of the bench is a warm-up, then five runs, each packing
   one table of 10,000 rows and 20 columns, running catalog.reach over a chain of 5,000 recipes and catalog.economy
   over 5,000 recipes (2,500 recipe-and-uncraft pairs), and baking a 600-step piece with and without a catalog named.
   Each report names its task, comes from a release build, and has five runs.
3. `idle_work` is 0 in every run of every report: a piece that names a catalog spends the same fuel at every step as one naming none.
   A count, so it is judged on any machine.
4. Each time is judged by `judgeLimit` from `scripts/benchmark.mjs` (imported, never copied), giving `limit`, five
   `runs` (the slowest of each measured bench run's five), the warm-up report's `fingerprint`, `loads` (each bench
   run's first `loadStart` and last `loadEnd`) and `idle` (the test's own `idleMark` and `idleSince`, imported from
   `scripts/benchmark.mjs`, around each measured bench run). FAIL fails the test; PASS passes it.

## How each run lasts over 100 ms

`idleSince` reads nothing (null) over less than 100 ms, and one run inside the bench (three packs, two checks, two
600-step bakes) ends sooner than that on a reference Mac, so the bench's own `idle` per run is null there and
`judgeLimit` reads every budget INCONCLUSIVE. The test therefore takes its own reading over a whole run of the bench:
`idleMark()` before it starts the bench's process and `idleSince(mark)` after it ends, which covers the process's start,
its warm-up and its five runs, well over 100 ms. The value judged beside that reading is the slowest of the five runs
inside it, so a PASS says every one of the 25 runs is within its limit.

## How the load is pinned

`pin-load.mjs` is a `--import` preload: it sets `os.loadavg` to `cores + 7.25` (this machine's `os.cpus().length` plus
7.25) and calls `syncBuiltinESMExports()`, while `os.cpus()` stays real. The bench child runs under it, so every
run's `loadStart` and `loadEnd` reads the planted load, and the test checks that they do. The vitest process imports it
too before it imports `scripts/benchmark.mjs`, so the process whose `judgeLimit` decides reads the same load. A judge
that decides by the load reads every run as loaded; one that decides by `idle` doesn't.

## Verdicts

- FAIL in any budget: the test fails.
- PASS in all three: the test passes.
- INCONCLUSIVE: the test asks `judgeLimit` whether this machine can judge now, with five runs of 0 against a limit of 1,
  the same fingerprint, `loads` of 0 and `idle` of every core. If that reads PASS (a fit reference Mac) and every run's
  `idle` is 1000 or more, the INCONCLUSIVE is a failure: the judge read the load. Otherwise it skips with a message
  starting `INCONCLUSIVE`.

## The wrong program

`twins/decides-by-load/lines.json` (line form) replaces `judgeLimit`'s three `idle` lines in `scripts/benchmark.mjs`
with two that decide "loaded" by the load: a run whose load at its start or end is at or above `cpus().length` adds a
reason, so the verdict reads INCONCLUSIVE, and `idle` is ignored. With the load pinned above the cores, on a fit
reference Mac with a core or more idle over every run, the test fails at its `expect` on the open verdicts.

## Readings where the issue leaves a choice

- "Compared with the merge base": the targets are absolute ceilings, and the task's merge base has no catalog to time
  (the budget's `initialReason` says so). This test judges the change's own runs; it runs no merge-base side.
- "A piece that names a catalog gains no work per frame" is read as the bench's `idle_work`: the steps of a 600-step
  release bake at 120 Hz at which a logic item naming the clean kit catalog spends other fuel than the same item naming
  none, 0 in every run.
- "Under 1 s" and "under 200 ms" are read as `judgeLimit`'s within the limit (`<=`), as every budget is judged.
- Off a fit reference Mac, or with a run under one core idle, the timing half skips as INCONCLUSIVE; the `idle_work`
  half and the budget entry are still checked first.
