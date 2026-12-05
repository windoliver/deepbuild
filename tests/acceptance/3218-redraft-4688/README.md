# #3218's budget criterion, blind redraft for #4609's timing rule

Criterion `#3218.776b3d1a`: "Budgets, on the reference Mac in the local preflight, compared with the merge base: a
lease with units is granted in under 50 ms, and an ask for four resources is decided in under 1 ms with 1,000 leases
held (drafted)".

## What was read

Issue #3218's body, issue #4609's body (the rule a timing judge follows now), the criterion text, `AGENTS.md`,
`GLOSSARY.md`, the design's "How we know version 0 works" and `docs/parallel-proof.md` 12a, and in the export at
`8bb1ff2e8`: `scripts/benchmark.mjs` (`judgeLimit`, `idleMark`, `idleSince`, `fingerprint`, `references`,
`validateBudgets`, `approvedItems`), `scripts/budget-tasks.mjs`, `packages/leases/src/index.ts` (the table's API),
`benchmarks/lease.mjs`, `benchmarks/lease-ask.mjs`, `benchmarks/tasks/0051-lease-grant.json` and
`0052-lease-ask.json`, and for conventions `../237-redraft-2956/`, `../1015-redraft-4644a/`,
`../4291-redraft2-merge-base/`, `../4609/plants/counters.mjs` and `../1832/README.md` ("The line form"). Nothing is
imported from another suite.

## How to run

The table is reached through its built packages, as the perf lane's task reaches it, so build first:

```
npm run build --workspaces
npx vitest run tests/acceptance/3218-redraft-4688/
```

The folder runs alone (`lane.json`). Expected wall time on a reference Mac: under a minute (two children, each a
1,000-lease setup, a warm-up and five runs of at least 300 ms, plus one run of the perf lane's `lease-ask` task).

## Tests and expected values

| File | Test | Expected |
|---|---|---|
| `budgets.test.ts` | `#3218.776b3d1a a lease of 3 units on a pool is granted in under 50 ms …` | `judgeLimit` PASS at a limit of 50 ms on the mean grant of each of five runs |
| `budgets.test.ts` | `#3218.776b3d1a an ask for four resources is decided in under 1 ms with 1,000 leases held …` | `judgeLimit` PASS at a limit of 1 ms on the slower of the mean granted ask and the mean refused ask of each of five runs |
| `perf-lane.test.ts` | `#3218.776b3d1a benchmarks holds a task whose reason names issue 3218 …` | a task under `benchmarks/tasks/` whose reason names #3218 exists, runs to exit 0, and the budgets are valid against the merge base's |

### How a budget is measured

`budget.mjs` (a child, started as `node --import pin-load.mjs budget.mjs grant|ask`) opens a record and the lease table
in a temp folder, declares three pools and a port kind, and holds 1,000 leases from 250 asks of four (a `cpu.slot`, 10
units of each of two pools, a port), which fills the 2,500-unit pool. Then a warm-up run and five timed runs. A run
repeats batches of 50 calls until it has lasted at least 300 ms, so every run is well over the 100 ms under which
`idle` reads null. After each batch the batch's holders end (`session.end`) and the table's tick releases their leases,
so 1,000 leases are held again; the child fails, naming the count, if not.

- **grant:** each call is `lease(caller, pool, 'exclusive', 3)` on a pool with room, which must come back granted with
  its 3 units. The run's value is its mean grant time.
- **ask:** the calls alternate between an ask for four resources that is granted whole (`cpu.slot`, 5 units of one pool,
  a free port, 2 units of a third pool) and one refused on its fourth, the full pool, naming it. The run's value is the
  slower of the two means. Each ask is decided with 1,000 to 1,100 leases held.

Each run's `idle` comes from `idleMark()` before it and `idleSince(mark)` after it, its load from `os.loadavg()` at its
start and end, and `judgeLimit` gets `limit`, `runs`, `fingerprint()`, `loads` and `idle`.

### How the load is pinned

`pin-load.mjs` is loaded with `--import` into the child that calls `judgeLimit`. It replaces `os.loadavg` with a reading
of twice the cores plus one and calls `module.syncBuiltinESMExports()`, so `scripts/benchmark.mjs` and the child both
read that load. `os.cpus()` stays real, so `idle` is the machine's own. The test asserts that every load the judge was
given is above the cores.

### Verdicts

FAIL or BLOCKED fails the test. PASS passes. INCONCLUSIVE on a fit reference Mac (hardware one of `references`, mains
power, Low Power Mode off, thermal state nominal, a macOS build: the conditions the judge checks, read from
`fingerprint()` without calling the judge) with every run's `idle` at 1,000 or more fails the test: the judge read the
load. Any other INCONCLUSIVE skips with a message starting `INCONCLUSIVE`.

## Wrong programs

- `twins/decides-by-load`: `judgeLimit` reads a run loaded when its one-minute load at start or end is at or above the
  core count, and ignores `idle`. With the load pinned above the cores both budget tests read INCONCLUSIVE on a fit
  reference Mac with idle cores and fail at their `expect(...).toBe('PASS')`.
- `twins/ask-task-unnamed`: the `lease-ask` task's reason no longer names #3218, so `perf-lane.test.ts` finds no task
  and fails at its `expect`. `perf-lane.test.ts` doesn't call the judge, so `decides-by-load` can't fail it; this twin
  is its wrong program.

## Readings where the criterion leaves a choice

- **"Compared with the merge base".** Neither budget is a ratio: both are absolute limits. As `../237-redraft-2956/`
  reads the same phrase for #237's lease budget, the comparison with the merge base is the perf lane's: a task whose
  reason names #3218 (`lease-ask`), valid against the merge base's budgets (`git merge-base HEAD origin/main`), which
  `scripts/perf.mjs` times against the merge base at its 50% margin. No merge-base tree is built here: the merge base
  before #3218 has no ask for several resources and no units, so it has no reading of either operation to time.
- **"Granted in under 50 ms"** is judged on each run's mean grant, as is the ask's 1 ms. The slowest call of each run is
  printed beside it as a reading.
- **"Decided"** covers both outcomes, so both a granted and a refused ask are timed and the slower mean counts.
- **"With 1,000 leases held"**: 1,000 held before each batch, up to 1,100 while a batch's granted asks hold theirs.
- The grant budget runs on the same table with 1,000 leases held, which the criterion doesn't ask for and doesn't make
  it easier.
- The table is timed in one process, as the perf lane's task times it, not through the hub or `deep lease`.
