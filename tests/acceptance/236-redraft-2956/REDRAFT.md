# Blind redraft of #236's budget criterion under #2956

## The criterion, word for word

`#236.d19f1cac`: "Budgets, on the reference Mac in the local preflight, compared with the merge base: sandbox setup adds under 300 ms per check"

## Why it was redrafted

The first draft keeps its own list of reference Macs with only the two M3s (Mac15,7 and Mac15,12). The design now names
four ("The reference Macs are four": Mac15,7 M3 Pro 36 GB, Mac15,12 M3 16 GB, Mac17,10 M5 Max 64 GB, Mac18,1 M6 32 GB),
and #2956 says a test that keeps its own copy of the list keeps it, and a criterion that needs the Mac18,1 to count goes
to that test's blind redraft. The only machine in reach is a Mac18,1, so this criterion can't be counted under the first
draft. This folder writes its test afresh. The first draft is not edited or deleted; a person approves the swap.

## Inputs

Read: issue #236 (its text as handed to this job); `docs/technical-design.md`: "Every task carries its own budgets",
"The reference Macs", the budget table, the Load rule (Sessions that know about each other), Dogfooding (disputes go to
a blind redraft) and Repo guards (the comment and wait ratchets); base commit `58c845f6b` (`origin/main`):
`scripts/benchmark.mjs` (`references`, `fingerprint`, `judgeLimit`, `validateBudgets`, `approvedItems`),
`scripts/perf.mjs`, `benchmarks/budgets.json` (its `sandbox-setup` task, whose reason names #236),
`benchmarks/sandbox.mjs`, `packages/supervisor/src/index.ts` (its exports), `scripts/wait-ratchet.mjs`,
`scripts/lanes-lists.mjs` (the `lane.json` shape) and `scripts/lanes.mjs` (how a skip note reads);
`tests/acceptance/236/README.md` ("How to run" and "The surface under test") and the export lists of its `helpers.ts`
and `world.ts`; for conventions only, `tests/acceptance/262-redraft-1830/budgets.test.ts` and
`tests/acceptance/1113-redraft-3296/` (`lane.json`, the head of `REDRAFT.md`).

Not read: any `*.test.ts` in `tests/acceptance/236/` (the first draft's `budgets.test.ts` included), its
`BASE-FAILURE.txt`, the git history of those files, and GitHub issues, PRs and comments.

## The surface

- `@deepbuild/supervisor`'s public entry as built (`packages/supervisor/dist/index.js`), with the record and the asks
  core, opened exactly as the base's `benchmarks/sandbox.mjs` opens them: `openSupervisor`, `start`, `wait`,
  `cleanup`, `close`. #236's suite names this the surface (`host@1`, the supervisor in the hub's ring).
- The perf lane: `benchmarks/budgets.json`, `validateBudgets` and `approvedItems` from `scripts/benchmark.mjs`.

`setup.mjs` (this folder) is the timed program: one Node process opens a record, the asks core and the supervisor in a
temp folder; first proves its starts are sandboxed (a supervised `/usr/bin/touch` of a file outside the run's folder
must fail and leave no file, or the time read is not sandbox setup's); then three untimed rounds; then 20 rounds, each a
supervised `/usr/bin/true` from `start` to its exit (`wait`), then a bare `spawn` of `/usr/bin/true` to its exit. It
prints `addedMs`: the p95 of the supervised starts less the p95 of the bare ones.

## What the tests assert

1. The perf lane has a task whose reason names #236, `benchmarks/budgets.json` passes `validateBudgets` against the
   merge base's (with the approvals on the change's commits, as `perf.mjs` reads them), and the task's command runs to
   exit 0. This is "compared with the merge base": the perf lane holds the task's p50 to its merge base's.
2. Sandbox setup per check: one warm-up run of `setup.mjs`, then five; each run's `addedMs` judged against 300 ms.
3. The wrong program (below) reads FAIL on the same rule.

## The timing rule, and why

The design's, through `judgeLimit` of `scripts/benchmark.mjs`, the perf lane's own judge: five runs after warm-up; PASS
when all five are within 300 ms; FAIL when all five are over it by more than the margin, the larger of 5% and the five
runs' spread; otherwise INCONCLUSIVE with all five attached.

A run counts only when its fingerprint (`fingerprint()`: model, chip, memory, power, Low Power Mode, thermal state,
macOS build) is one of the design's four reference Macs, model, chip and memory all matching one row of this test's own
copy of the design's list, on mains power, Low Power Mode off and the thermal state nominal (`judgeLimit` reads the
conditions). Anywhere else every run is still measured and printed, and the test skips as `INCONCLUSIVE` with the
readings, never passes. The list is this test's own so a later change to `benchmark.mjs`'s list can't widen what counts;
`judgeLimit` also checks its own list, so a narrower one there only makes a run INCONCLUSIVE.

**Load.** The design's Load rule: "A timing check that fails while other sessions load the machine past its core count
is rerun alone once, and the rerun decides. The run under load ... counts as neither a pass nor a failure", and the perf
lane's "under load, where its time limits read INCONCLUSIVE". So the one-minute load is read at each run's start and end,
and a run with either above the core count makes the result INCONCLUSIVE (`judgeLimit` does this). The test never waits
for the load to fall; `lane.json` runs the folder alone, which is the "rerun alone".

**p95, and the merge base.** "Adds under 300 ms per check" is read as each check, so the reading is a p95 over 20 checks
(the design's hook overhead reads "p95 on top of process start" the same way: p95 less p95). The addition is over a bare
start of the same program, which is what a check costs without sandbox setup. That baseline is the same program on any
build, so this test builds no merge base for it: a merge base build would time the same `/usr/bin/true`. The comparison
with the merge base is the perf lane's, through the task (assertion 1).

## The wrong program

No selectable slow plant exists on the base: the supervisor's `plant` option lists none that slows setup. So the wrong
program is a twin in `setup.mjs`, selected by its second argument `slow-setup`: each supervised check spins the CPU for
450 ms inside its timed span before `start`, as a supervisor whose sandbox setup took 450 ms more would. Expected on a
reference Mac: every run's `addedMs` above 450 ms, so all five over 300 ms by more than the margin: FAIL, and the third
test passes. If it read PASS, the third test fails, naming the readings. Off a reference Mac it skips as INCONCLUSIVE.

## Gaps and assumptions

- The twin slows the measured span from the outside; it shows the test fails a slow program, not that a slow seam
  inside the supervisor exists to plant. A slow `confine` in a real backend is timed the same way, since the span is
  `start` to exit.
- The check timed is a supervised `/usr/bin/true` with no grant, as the base's bench times it; a check with a larger
  grant may cost more to set up.
- Not run here: there is no test slot on this machine. Unrun: vitest, the type-check
  (`node node_modules/typescript/bin/tsc -p tests/acceptance/236-redraft-2956/tsconfig.json`), and the lint lane's
  ratchets on these new files.

## How to run

```sh
npm ci                                   # once, if node_modules is missing
npm run build --workspaces               # setup.mjs imports packages/*/dist
npx vitest run --root tests/acceptance/236-redraft-2956 --no-file-parallelism
```

## Files

- `budgets.test.ts`: the three tests.
- `setup.mjs`: the timed program and its twin.
- `lane.json`: runs the folder alone, as a timed file.
- `tsconfig.json`: the suite's own shape.
