# Blind redraft of #1018's budget criterion for #4609: carrying a result across sessions, judged on idle cores

Written blind at base `af1cb047c` for one criterion of issue #1018 ("Results shared across sessions"). The
implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job.

The criterion, `#1018.e558130f`:

> Budgets, on the reference Mac in the local preflight, compared with the merge base: with 10,000 keys kept, carrying
> a result across sessions adds under 5 ms at p95 to a claim's verdict.

## What was read

The bodies of #1018 and #4609, and the criterion text. In the export: `AGENTS.md`, `GLOSSARY.md`,
`docs/technical-design.md` (How we know version 0 works, Wrong programs, Dogfooding), `scripts/benchmark.mjs`
(`judgeLimit`, `idleMark`, `idleSince`, `fingerprint`, `references`), `scripts/loads-lint.mjs` and
`scripts/wait-ratchet.mjs` (their headers), "The line form" in `../1832/README.md`; for how to drive the gate runner and
for shape, `../2699/bench.ts`, `../2078/`, `../31/helpers.ts` (`openWorld`), `../1015-redraft-4609/`,
`../1116-redraft-4688/`; and the code under test, `packages/hub/src/gate-runner.ts` (`stop`, `carry`, `keyed`,
`verdictOf`), `packages/hub/src/shared-runs.ts`, `packages/hub/src/runs.ts` (what `run.finished` keeps of a key),
`packages/record` (the `events_run_key` and `events_run_stem` indexes, `run.finished@4`).

## The surface

The hub's own `GateRunner` (`packages/hub/src/gate-runner.ts`, through `stop`, `keyed`, `recorded` and `verdictOf`),
given what `core.ts` gives it, on a bench in `world.ts`:

- **Real**: the gate runner and its shared runs; the record (`openRecord`), which keeps every key in `run.finished`;
  the base-commit service (`openCheckouts` over a supervisor and lease table), so each claim's snapshot and checkout is
  real git; `programReadings` from `@deepbuild/checks-command`, as the hub reads programs into a key's stem; a real git
  repo with two worktrees, `session-a` and `session-b`; the check's program, a node script run in the checkout.
- **Standing in**: the hub's run service at `start` and `ended`, as in `../2699/bench.ts`: a run is the check's node
  program in the folder the gate named; it is recorded, keyed and written to the record as `run.finished` with its key,
  in the order `runs.ts` does. Its read files are the program's three files. `judged` reads `verdictOf`, as the core's
  judging does, and the bench notes when it first returns a verdict.
- Audits are off (`audit` not given) and the store is not consulted (`kept` not given): neither is this criterion's.

## The scenario

1. Session A, in the repo's main worktree, makes 120 claims, each with `data/rate.json` holding another rate. Each runs
   the `rate` check once (it passes) and keeps one key.
2. 9,880 more keys are kept in the record as `run.finished` rows of earlier runs: one in ten of the `rate` check under
   its own stem and files with other contents, the rest of nine other checks under stems of their own. The test reads
   back that the record holds exactly 10,000 distinct keys before session B claims anything.
3. **Carried** (first test): claims in other sessions (`session-b1`, `session-b2`, ...), each its first claim, in the
   `session-b` worktree, on the same 120 rates in order. Each must read session A's result as carried, its verdict
   naming A's run, claim and session (`rate carried run:… from claim:… in session:sessiona`), start no run, and have A's
   outcome. Most of A's keys have left the gate runner's memory by then (it keeps 64), so they are read from the record.
   The span timed for each claim is from its checkout being ready (the base-commit service's `checkout` resolving) to
   `verdictOf` returning its verdict.
4. **Looked up** (second test): claims in further sessions on rates no session has run. Each must miss every kept key,
   start its own run and read nothing as carried. The span timed is from its checkout being ready to its run's start.

## Readings where the issue leaves a choice

- **"Compared with the merge base."** The merge base this criterion was written against had no carry across sessions:
  a claim's check started its own run once its checkout was ready. So what carrying adds is what the gate does between
  that moment and the verdict (a carried result) or the run's start (a key no one has run). Both spans hold all of
  the carry's work (the key's stem, the lookup among the kept keys, reading them from the record, deciding, naming the
  run) and also work the merge base did too (`expectedMs`, admission, the verdict engine), so each is an upper bound on
  what carrying adds, never less. Neither builds or runs the merge base's code: it isn't needed for a bound, and a base
  without the feature has nothing in this span to subtract.
- **p95.** Each timed run is 20 claims; its value is the nearest-rank p95 of their 20 spans (the 19th slowest).
- **5 ms.** Each of the five runs' p95 is judged against 5 ms by `judgeLimit`.

## Timing (#4609)

- `judging.ts` imports `scripts/benchmark.mjs` (never copies it) and gives every `judgeLimit` call `limit`, `runs`,
  `fingerprint`, `loads` and `idle`. Five runs after one warm-up run of 20 claims.
- **Over 100 ms a run**: each run is 20 claims, each a real snapshot, checkout and claim (and in the second test a node
  run), seconds a run on any machine. `idle` is `idleSince(idleMark())` over the run.
- **The load is pinned**: before `scripts/benchmark.mjs` is first imported, `os.loadavg` is replaced by one reading four
  times the core count and `module.syncBuiltinESMExports()` is called, in the test's own process, where the judge runs.
  `os.cpus()` stays real, so the idle readings are the machine's. The `loads` given to the judge are those planted
  readings. The machine's own one-minute load is printed beside them.
- **Verdicts**: PASS passes; FAIL fails; BLOCKED fails starting `BLOCKED:`. INCONCLUSIVE on a fit reference Mac
  (`references` model, chip and memory, mains power, Low Power Mode off, thermal state nominal, a macOS build) with
  every run's `idle` at 1000 or more fails: there the judge could only have read the load. Any other INCONCLUSIVE
  skips with a message starting `INCONCLUSIVE:`.
- The functional checks (every timed claim carried, or ran its own, as above; 10,000 keys kept) are asserted on any
  machine, before the judge.

## Twin

`twins.json` names `decides-by-load` for `#1018.e558130f`. Its `lines.json` replaces the three lines of `judgeLimit`
that read `idle` with three that read `loads`: a run is loaded when its one-minute load at start or end is at or above
`cpus().length`, and `idle` is ignored. The `find` matches once in `scripts/benchmark.mjs` at the base, and the result
passes `node --check`. With the load planted above the cores, on a fit reference Mac with a core or more idle over every
run, both tests then read INCONCLUSIVE and fail at the `expect` on the verdict in `settle`.

## Run it

```sh
npm ci --no-audit --no-fund
NO_COLOR=1 npx vitest run tests/acceptance/1018-redraft-4688 --no-file-parallelism --disable-console-intercept
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/1018-redraft-4688/tsconfig.json
```

No cargo build and no hub process: everything runs in the test's own process from this checkout's TypeScript sources,
with git and node. `lane.json` runs the folder alone and marks `carry.test.ts` timed. Expected wall time on a reference
Mac: about 3 minutes (120 setup claims with runs, 9,880 kept keys written, 240 timed claims).

## What was not run

Nothing was run here but `node --check` on the twin's result and `tsc --noEmit` on this folder: the export's
`node_modules` lacks some workspace links (`@deepbuild/gate`, `@deepbuild/readings`), so the folder was also type-checked
with those mapped to their sources, clean. No timing was read on any machine.
