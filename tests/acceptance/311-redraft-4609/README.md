# Blind redraft of #311 AC12's timing half for #4609: validating an event takes under 20 µs at p95, judged with each run's cores idle

AC12 `#311.5a2a5cc9`: "Budgets, on the reference Mac in the local preflight, compared with the merge base: validating an
event against its schema takes under 20 µs at p95, and the generated types add nothing at runtime." `budgets.test.ts` here
replaces `../311-redraft-1830/budgets.test.ts` (which replaced `../311/redraft-ac12/budgets.test.ts`). The original is not
edited; a person approves the swap. "The generated types add nothing at runtime" stays with `../311/codegen.test.ts`.

Why: under #4609, `judgeLimit` decides whether a run is loaded by its `idle`, the cores the machine left idle over it, and
reads INCONCLUSIVE ("cores weren't read") when a call gives no `idle`. The #1830 draft gives `loads` only, so it would read
INCONCLUSIVE everywhere. This draft also reads each core's ticks from `os.cpus()` just before a run's first timed call and
just after its last, and passes the five runs' `idle` to `judgeLimit` beside `loads`, in the runs' order. The test's name,
criterion, events, number of runs, measure and limit are unchanged; a run's rounds go from 600 to 6,000 (the delegated
ruling below).

## What was read

AGENTS.md, GLOSSARY.md; issues #311 (AC12) and #4609 (bodies only); `node scripts/design-section.mjs --issue 4609` (its
outline); `../311-redraft-1830/` (README, test, tsconfig); `../311/helpers.ts` (`REPO`) and `../311/README.md`;
`scripts/benchmark.mjs` for its surface (`judgeLimit`, `fingerprint`, called, not copied); `../4609/README.md`'s SURFACE
(`judgeLimit({ limit, runs, fingerprint, loads, idle })`, `idle` five numbers in thousandths of a core); and
`../1830/twins/judge-plant/` (register.mjs, hooks.mjs, judge.mjs, vitest.config.mjs), to check the import goes through the
planted judge.

## How to run

On a reference Mac, on mains power, Low Power Mode off, thermal state nominal, the machine otherwise idle:

```sh
npm ci   # once, if node_modules is missing
NO_COLOR=1 node node_modules/vitest/vitest.mjs run --root tests/acceptance/311-redraft-4609 --testTimeout=600000 --no-file-parallelism --disable-console-intercept --reporter=verbose
node node_modules/typescript/bin/tsc -p tests/acceptance/311-redraft-4609/tsconfig.json
```

One test, about four seconds. No build, network, model or sign-in. `lane.json` runs the folder alone and marks the file timed.
Keep the console output: each run's p95, its time in ms, its cores idle and its loads are the criterion's proof. With
`--root`, Vitest writes `node_modules/.vite/` in this folder; delete it after a run.

## Expected values

As `../311-redraft-1830/README.md` has them (limit 20 µs at p95; the 17 kinds' fixtures; each call on a fresh
`structuredClone`, timed alone and accepted; nearest-rank p95; judged under the fingerprint read before the runs and the
one read after), with two rows changed and one added:

| | Value |
|---|---|
| Runs | one warm-up run, then five runs of 6,000 rounds; a round validates the next fixture of each kind, so a run is 102,000 calls and each kind weighs the same |
| A run's idle | per core, (idle ticks at the end − at the start) / (all ticks at the end − at the start), summed over the cores, × 1000, rounded; all ticks are user + nice + sys + irq + idle from `os.cpus()`. `null` when `os.cpus()` gives no core (or a different count at the end) or the run took under 100 ms by `process.hrtime.bigint()` |
| Judge | `judgeLimit({ limit: 20, runs, fingerprint, loads, idle })`; PASS, FAIL and INCONCLUSIVE as `judgeLimit` reads them |

Outcomes, unchanged: PASS under both fingerprints passes; FAIL is a failed assertion starting `FAIL`; INCONCLUSIVE under
either is a skip starting `INCONCLUSIVE` with `judgeLimit`'s reason; BLOCKED is thrown; a missing kind, a schema without a
fixture or a refused call fails with `FAIL`.

## Under the planted judge

The test imports `join(REPO, 'scripts/benchmark.mjs')` as the original does, so `../1830/twins/judge-plant/` puts
`judge.mjs` in its place. Run with that folder's `register.mjs` in `NODE_OPTIONS`, its `vitest.config.mjs`,
`JUDGE_PLANT_OVER=1` and `JUDGE_PLANT_LOG`: at 6,000 rounds, on a fit Mac17,10 (thermal nominal), the log held both
calls, each with numeric `idle` (`[3705, 3568, 3239, 2974, 3954]`) beside `loads`; the planted runs, moved over the limit,
read FAIL under both fingerprints and the test failed with `FAIL all five p95s [8.25, 8.17, 8.21, 8.25, 8.17] µs are over
20 µs by more than the 5.0% margin`. It reads FAIL on a slow program.

## Delegated ruling: 6,000 rounds a run

At 600 rounds a run's 10,200 calls took 22 to 24 ms on this Mac (Mac17,10), under the 100 ms #4609 sets for the counters
to resolve, so every run's `idle` was `null` and under #4609 the test would read INCONCLUSIVE ("cores weren't read") on
every machine. The owner's delegate ruled: raise the rounds a run so each run's timed span lasts well over 100 ms here, at
least 200 ms, keeping the events, the five runs, the p95 per validation and the 20 µs limit, with the ticks still read
just before each run's first timed call and just after its last. 3,000 rounds would give about 115 ms here, so a run is
6,000 rounds: 102,000 calls, 233 to 290 ms on this Mac. The p95 is still of single validations, so the limit means what it
meant; only the sample per run is larger.

## Base run

See `BASE-FAILURE.txt`: at 73acb6798, PASS under both fingerprints (thermal state nominal on that run); p95 per run 6.29 to
7.67 µs, runs of 233 to 290 ms, `idle` per run `[6627, 5164, 7354, 6510, 4739]`. The base `judgeLimit` doesn't read `idle`
yet; it judged on `loads` (11.5 to 11.7, under the 18 cores).
