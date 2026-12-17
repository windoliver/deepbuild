# Acceptance test for #237.5459ad56: a lease is granted in under 50 ms

A blind first draft of one criterion of issue #237, written from these sources only:

- issue #237's body, and #4609's body (how a timing run's load is judged)
- the criterion: "Budgets, on the reference Mac in the local preflight, compared with the merge base: a lease is
  granted in under 50 ms"
- the base export at main `98d8c9d0e`: `AGENTS.md`, `GLOSSARY.md`, `docs/technical-design.md` (How we know version 0
  works: Dogfooding, Wrong programs, Failing on an assertion, Criteria to tests), `docs/parallel-proof.md`,
  `scripts/benchmark.mjs` (`judgeLimit`, `fingerprint`, `references`, `idleMark`, `idleSince`, `measureOnce`),
  `packages/leases` (`openLeases`, `LeaseTable.lease`), `packages/record` (`openRecord`, `ulid`),
  `benchmarks/lease.mjs` and `benchmarks/tasks/0051-lease-grant.json`, and for conventions
  `tests/acceptance/1832/README.md` (the line form of a twin), `tests/acceptance/4609/`, `tests/acceptance/3218/` and
  `tests/acceptance/262-redraft-1830/`.

## Files

- `budget.test.ts`: the test, under Vitest
- `twins.json`, `twins/judges-by-load/lines.json`: the planted wrong program, in the line form
- `lane.json`: runs alone, timed
- `tsconfig.json`: type-checks the folder

## Run

```sh
npm ci
npx vitest run tests/acceptance/237-redraft-4688/
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/237-redraft-4688/tsconfig.json
```

Vitest resolves `@deepbuild/leases` and `@deepbuild/record` to their sources through the `development` condition, so
no build is needed. A missing package or a lease that isn't granted fails the test; nothing missing passes.

## The test

`#237.5459ad56 on the reference Mac a lease is granted in under 50 ms, judged by idle cores with the one-minute load
planted above the cores`

1. Opens the real record on SQLite in a temp folder and the lease table on it through `@deepbuild/leases`, on the real
   clock, and declares an exact kind `port` from a test plug-in.
2. Plants the one-minute load at twice the core count plus one: `os.loadavg` is replaced in this process and
   `module.syncBuiltinESMExports()` is called, so the load every reader in the process can see is above the cores.
   `os.cpus()`, and so the per-core counters, stay real. The real `loadavg` is put back when the test ends.
3. One warm-up run, then five runs. A run grants exclusive leases on new port keys, each to a new holder, one after
   another, for at least 250 ms and at least 20 grants; every grant must be `granted`. A run's figure is the median
   time of its grants, in ms. Its load is the one-minute load at its start and end; its `idle` is
   `idleSince(idleMark())` over the run.
4. `judgeLimit({ limit: 50, runs, fingerprint: fingerprint(), loads, idle })`, imported from `scripts/benchmark.mjs`.

Expected values and outcomes:

- PASS passes.
- FAIL fails at an assertion whose message starts `FAIL`.
- INCONCLUSIVE on a fit reference Mac (model, chip and memory one of `references`, mains power, Low Power Mode off,
  thermal state nominal, a macOS build read), with every run's `idle` at 1000 or more and the five runs deciding by
  the limit (all within 50 ms, or all over it by more than the margin), fails at an assertion starting `the judge read
  the load`.
- INCONCLUSIVE for any other reason (not a reference Mac, an unfit machine, a run under one core idle or unread, five
  runs that straddle the limit) is a skip whose message starts `INCONCLUSIVE`.
- BLOCKED fails at an assertion starting `BLOCKED`.

## The twin

`judges-by-load` replaces the three lines of `judgeLimit` that read each run's `idle` with lines that read each run's
`loads` instead: a run whose load at its start or end is at or above `cpus().length` is loaded, and a missing load is
unread; `idle` is ignored. Under it, with the planted load above the cores, the verdict is INCONCLUSIVE, and on a fit
reference Mac with every run's `idle` at 1000 or more the test fails at `the judge read the load`. Its `find` matches
one place in `scripts/benchmark.mjs` at the base, and the file with its wrong lines passes `node --check`.

## Readings where the issue leaves a choice

- "Compared with the merge base" is read as the perf lane's comparison: `benchmarks/tasks/0051-lease-grant.json`
  already times `benchmarks/lease.mjs` against the merge base. This test judges the issue's absolute number, 50 ms
  per grant.
- "A lease is granted": one `lease` call for an exclusive lease on a free key of an exact kind, through the table's
  public entry, on a record holding the leases earlier grants in the test made (several thousand by the last run).
- The per-run figure is the median grant time over the run, as the perf lane judges p50; a run lasts at least 250 ms
  so its idle cores are read over more than the 100 ms floor.
- An INCONCLUSIVE whose five runs straddle the limit is a real budget outcome, not the judge reading the load, so it
  skips; the margin is `judgeLimit`'s, the larger of 5% and the runs' spread over the limit.
- The planted load is `2 * cpus().length + 1`, above every core count a judge could compare it with.

## Run time

About 2 s: six runs of about 250 ms plus opening the record. The test's own bound is two minutes.

## Commands run while drafting

- `tsc --noEmit -p tests/acceptance/237-redraft-4688/tsconfig.json`: exit 0
- the twin's edit applied to a copy of `scripts/benchmark.mjs` (its `find` matched once) and `node --check` on the
  result: passed
- the test itself was not run (no machine slot for this job)
