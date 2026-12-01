# Blind redraft of #237's budget criterion under #2956

## The criterion, word for word

`#237.5459ad56`: "Budgets, on the reference Mac in the local preflight, compared with the merge base: a lease is granted in under 50 ms"

## Why it was redrafted

The first draft keeps its own list of reference Macs with only the two M3s (Mac15,7 and Mac15,12). The design now names
four ("The reference Macs are four": Mac15,7 M3 Pro 36 GB, Mac15,12 M3 16 GB, Mac17,10 M5 Max 64 GB, Mac18,1 M6 32 GB),
and #2956 says a test that keeps its own copy of the list keeps it, and a criterion that needs the Mac18,1 to count goes
to that test's blind redraft. The only machine in reach is a Mac18,1. This folder writes the test afresh; the first
draft is not edited or deleted, and a person approves the swap.

## Inputs

Read: issue #237 (its text as handed to this job); `docs/technical-design.md`: "Every task carries its own budgets",
"The reference Macs", the budget table, the Load rule (Sessions that know about each other), Dogfooding and Repo guards
(the comment and wait ratchets); base commit `58c845f6b` (`origin/main`): `scripts/benchmark.mjs` (`references`,
`fingerprint`, `judgeLimit`, `validateBudgets`, `approvedItems`), `scripts/perf.mjs`, `benchmarks/budgets.json` (its
`lease-grant` task, whose reason names #237), `benchmarks/lease.mjs`, `packages/leases/src/index.ts` (its exports and
the `LeaseTable` interface), `scripts/wait-ratchet.mjs`, `scripts/lanes-lists.mjs` and `scripts/lanes.mjs`;
`tests/acceptance/237/README.md` (section headings) and the export lists of its `helpers.ts` and `world.ts`; for
conventions only, `tests/acceptance/262-redraft-1830/budgets.test.ts` and `tests/acceptance/1113-redraft-3296/`.

Not read: any `*.test.ts` in `tests/acceptance/237/` (the first draft's `budgets.test.ts` included), its
`BASE-FAILURE.txt`, the git history of those files, and GitHub issues, PRs and comments.

## The surface

- The lease table's public entry as built (`packages/leases/dist/index.js`) on a record (`packages/record/dist`),
  opened as the base's `benchmarks/lease.mjs` opens it: `openLeases`, `declare`, `lease(caller, resource, mode)`.
  #237's issue makes this "one table in the hub for every lease, through `deep.lease(resource, mode)`"; the table is
  what grants.
- The perf lane: `benchmarks/budgets.json`, `validateBudgets` and `approvedItems` from `scripts/benchmark.mjs`.

`grant.mjs` (this folder) is the timed program: one Node process opens a record and the table in a temp folder on a
fixed clock, declares an exact `port` kind (as env-local's), grants 10 untimed exclusive leases on free ports, then times
100 more, each to its own new holder on a free port, from the call to its answer, and requires each to be `granted`. It
prints the p50, p95 and maximum.

## What the tests assert

1. The perf lane has a task whose reason names #237, `benchmarks/budgets.json` passes `validateBudgets` against the
   merge base's, and the task's command runs to exit 0. The criterion's number is absolute, not an addition, so "compared
   with the merge base" is the perf lane's: the task's p50 against its merge base's.
2. A lease is granted in under 50 ms: one warm-up run of `grant.mjs`, then five; each run's p95 judged against 50 ms.
3. The wrong program (below) reads FAIL on the same rule.

## The timing rule, and why

The design's, through `judgeLimit`: five runs after warm-up; PASS when all five are within 50 ms; FAIL when all five are
over it by more than the margin (the larger of 5% and the runs' spread); otherwise INCONCLUSIVE with all five attached.
A run counts only on one of the design's four reference Macs, model, chip and memory all matching one row of this
test's own copy of the design's list, on mains power, Low Power Mode off and the thermal state nominal. Anywhere else
the runs are measured and printed and the test skips as `INCONCLUSIVE` with them, never passes.

**Load.** The design's Load rule makes a timing run under load past the core count count neither way, and the perf
lane's limits read INCONCLUSIVE under load. The one-minute load is read at each run's start and end; above the core
count, the result is INCONCLUSIVE. The test never waits for the load; `lane.json` runs the folder alone.

**p95.** "A lease is granted in under 50 ms" names no percentile. The design has each issue name p50 and p95, and a
single grant's maximum on a shared machine is one scheduler hiccup, so each run reads the p95 of its 100 grants, the
nearest the design's percentiles come to "each". The maximum is printed beside it.

## The wrong program

No selectable slow plant exists on the base (the table's `plant` option lists none that slows a grant). The wrong
program is a twin in `grant.mjs`, selected by its second argument `slow-grant`: each grant spins the CPU for 100 ms
inside its timed span before calling `lease`, as a table that took 100 ms per grant would. Expected on a reference Mac:
every run's p95 above 100 ms, all five over 50 ms by more than the margin: FAIL, and the third test passes. A PASS fails
the third test, naming the readings.

## Gaps and assumptions

- The grant is timed on the table, not through the hub's socket or an extension's `deep.lease`; the hub's own round trip
  is other budgets'.
- The twin slows the measured span from outside the table; it shows the test fails a slow grant, not a slow seam inside
  the table.
- Each grant is on a free key with no other holder; a refusal's time is not timed.
- Not run here (no test slot on this machine): vitest, the type-check
  (`node node_modules/typescript/bin/tsc -p tests/acceptance/237-redraft-2956/tsconfig.json`) and the lint lane's
  ratchets on these files.

## How to run

```sh
npm ci                                   # once, if node_modules is missing
npm run build --workspaces               # grant.mjs imports packages/*/dist
npx vitest run --root tests/acceptance/237-redraft-2956 --no-file-parallelism
```

## Files

- `budgets.test.ts`: the three tests.
- `grant.mjs`: the timed program and its twin.
- `lane.json`: runs the folder alone, as a timed file.
- `tsconfig.json`: the suite's own shape.
