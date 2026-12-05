# Blind redraft of #1018's audit budgets for #4609: judged with each run's cores idle

Criterion `#1018.abe22ccf`: "Budgets on the reference Mac in the local preflight, compared with the merge base: deciding
whether a read is audited adds under 50 µs at p95, and at rate 0.05 the slot time audits take in the five-session sample
stays under 6% of the slot time carrying saved (a target, to be measured)". `budgets.test.ts` and `helpers.ts` here
replace `../1018-audit-budgets/budgets.test.ts` and its gate in `../1018-audit-budgets/helpers.ts`. The original is not
edited; a person approves the swap (listing this folder in its place in `scripts/lanes-lists.mjs`), which is outside this
folder and not done here.

Why: under #4609, `judgeLimit` decides whether a run is loaded by its `idle`, the cores the machine left idle over it in
thousandths of a core, and reads INCONCLUSIVE ("cores weren't read") when a call gives no `idle`; the loads lint fails
such a call. The original gives `loads` only, at `budgets.test.ts:75` and `helpers.ts:40`, so it reads INCONCLUSIVE on
every machine. This draft reads each core's ticks from `os.cpus()` and gives `idle` beside `loads` in both calls. The two
tests' titles, the measurement, the sample, the rates, the limits and the outcomes are the original's; its README says
how each part is measured and judged, and holds for this draft with the changes below.

## What was read

`AGENTS.md`; issues #1018 and #4609 (bodies); `node scripts/design-section.mjs --issue 1018`; the original folder
`../1018-audit-budgets/` (all of it; its helpers are imported, not copied); `../311-redraft-4609/` (test, README,
`lane.json`, `tsconfig.json`), whose counter reading is followed; `../1830-redraft-4609/` (`ac2-timing.test.ts`,
`helpers.ts`, `lane.json`) for its fit gate; `../1555-redraft-4609/README.md`; `../4609/README.md`'s SURFACE;
`scripts/benchmark.mjs` (`judgeLimit`, `fingerprint`), `scripts/throttle.mjs` (`ticks()`), `scripts/loads-lint.mjs` and
`scripts/wait-ratchet.mjs` for their rules.

## What changed from the original

| | Original | Here |
|---|---|---|
| A run's idle (the 50 µs test) | not read | each core's ticks from `os.cpus()` just before a run's 100 pairs and just after them; per core, (idle ticks at the end − at the start) / (all ticks at the end − at the start), summed over the cores, × 1000, rounded; all ticks are user + nice + sys + irq + idle. `null` when `os.cpus()` gives no core, a different count at the end, a reading that isn't a finite number of at least 0, or a span under 100 ms |
| The judge | `judgeLimit({ limit: 50, runs, fingerprint, loads })` | `judgeLimit({ limit: 50, runs, fingerprint, loads, idle })`, `idle` the five runs' readings in the runs' order; the idle is printed beside the loads |
| The fit gate (both tests) | `fingerprint()`, then `judgeLimit` on five runs of 0 against 1 with the load read now | the counters are read, `fingerprint()` is read, the counters are read again: the cores idle over the fingerprint's own read is the gate's `idle`, given five times beside the load read now. If that span is under 100 ms the fingerprint is read again, for at most 10 s; counters that still can't be read go to `judgeLimit` as `null` and skip as INCONCLUSIVE ("cores weren't read") |

Nothing waits for time to pass: the gate's span is the fingerprint's own reads (seven or so child processes), not a sleep.
The gate's idle covers a short span just before the work; in the 50 µs test each run's own idle then decides. The 6% test
has no `judgeLimit` call but the gate, as in the original: its share is a ratio of slot times in the record, not a timing
`judgeLimit` judges.

## The 6% test's setup, after its first run

Returned once for a BLOCKED at its own setup: at `audit.rate: 1` the sample read `slot time saved by carrying across
sessions 0 ms; slot time audits took 246458 ms over 4 readings; audits run 4`, and the original's control threw BLOCKED
for no slot time saved. The issue says an audited read doesn't carry: "A seeded share of the reads that would carry a
result run the check again on the reader's own claim". At rate 1 every such read runs again, so no slot time is saved
there by design. The control now asks only what it is for, audit readings above 0 ms at rate 1, and no longer asks for
slot time saved. At rate 0.05 the sample is BLOCKED only when it recorded neither slot time saved nor audit slot time
(nothing carried, nothing audited); audit slot time beside no slot time saved is a share over 6% and fails.

## How to run

On a fit reference Mac (mains, Low Power Mode off, thermal state nominal, a core or more idle), Node 24 first on `PATH`,
`origin/main` fetched so the merge base resolves:

```sh
npm ci
npm run build --workspaces
cargo build --locked -p deep-hook
NO_COLOR=1 node node_modules/vitest/vitest.mjs run --root tests/acceptance/1018-audit-budgets-redraft-4609 --no-file-parallelism --disable-console-intercept
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/1018-audit-budgets-redraft-4609/tsconfig.json
```

It runs alone (`lane.json`, timed). Times are the original's: the share test 5 to 10 minutes, the decision test one to
two hours with the merge base built on its first run.

## Outcomes

As the original's: off a fit reference Mac, or with under one core idle at the gate, both tests skip with a note starting
`INCONCLUSIVE` before anything is built; in the 50 µs test FAIL fails, INCONCLUSIVE or BLOCKED from `judgeLimit` (a run
that left under one core idle, or whose cores weren't read, included) skips as `INCONCLUSIVE` with its reason, and PASS
passes only at a resolution of at most 50/3 µs a read.

## Wrong programs

None planted, as in the original, whose table of wrong programs holds: a hub with no `slot time audits took` reading at
rate 1 and one that audits every carried read fail the 6% test; a decision that reads or re-hashes a read set on each
read reads FAIL at 50 µs, and one that runs an audit at rate 1e-9 fails the pair check. No twin is added: this draft
changes only what the judge is given.

## Not run

This job had no machine slot and ran neither test. It ran `tsc` on this folder and the loads, comment, wait, alone and
twins lints.
