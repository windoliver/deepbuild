# #37 AC16, second blind redraft for #4373: the budget gate names the design's four reference Macs, and a loaded run is a reading

Written on December 3, 2026, at the base commit `b5dae8039` (the merge of #4497, origin/main's merge base), by a
blind drafting job in a detached worktree that never saw an implementation of #4373, a branch, a pull request or any
checkout but this one. It is for #37's criterion `#37.2f7f3193`:

> Budgets, on the reference Mac in the local preflight, compared with the merge base: a journey run's evidence stays
> under 20 MB (video at 720p and 15 fps); the runner adds under 10% to Playwright's own time

It edits no file. It is `redraft-ac16-4373/budgets.test.ts` copied, with only its gate changed. `redraft-ac16-4373/`'s
REDRAFT.md and DISPUTE.md still hold for everything else: the video read against the run's own step times, the seven
wrong videos, the evidence sum and the perf-lane test.

## What it read

The same as `tests/acceptance/4373-redraft-ac3/README.md` ("What it read"), and `redraft-ac16-4373/`'s
`budgets.test.ts`, `REDRAFT.md`, `DISPUTE.md` and `lane.json`.

## The dispute

`redraft-ac16-4373/budgets.test.ts` (lines 16 to 47) carries its own copy of #69's gate, with the same two faults
`4373-redraft-ac3/README.md` names:

1. Its `REFERENCE_MACS` lists Mac15,7 and Mac15,12. The design's "The reference Macs" names four, adding Mac17,10
   (M5 Max, 64 GB) and Mac18,1 (M6, 32 GB), and `scripts/benchmark.mjs`'s `references` lists the same four. On this
   Mac17,10 the measuring test read `BLOCKED … not a reference Mac: Mac17,10 / Apple M5 Max / 64 GiB` (its REDRAFT.md,
   result 1).
2. It reads Low Power Mode only from a `lowpowermode` line, which this Mac's `pmset -g` doesn't print (it prints
   `powermode 0`), and the thermal state from `pmset -g therm`'s text.

Its gate did not block for load. That gap was the other way: the timing rule's PASS or FAIL counted at any load, where
the design says a loaded run "counts as neither a pass nor a failure".

## The change, and why

The diff against `redraft-ac16-4373/budgets.test.ts`, all in the gate and the measuring test's last lines:

- **Which machines count.** `scripts/benchmark.mjs`'s `references` (model, chip and memory bytes equal), read through
  its `fingerprint()`. Off those four the test fails `BLOCKED` before running anything, naming the machine.
- **Mains power, Low Power Mode, thermal state.** From the same `fingerprint()` (its `NSProcessInfo` fallback reads Low
  Power Mode where `pmset` prints none), read before the warm-up and after the last run. They no longer block. Not as
  the design says (mains, off, nominal), the result is a reading.
- **Load.** The one-minute load at each timed run's start and end, as `judgeLimit` takes it. Above the core count, the
  result is a reading.
- **A reading.** The six runs and every check up to the timing rule run as before, the evidence under 20 MB and the
  video checks included. Those are counts and frame times, not timings, so they still fail the test wherever they
  fail. Only the 10% timing rule is then judged: with the machine fit and every load at or below the cores, by the
  timing rule as before (PASS, FAIL, INCONCLUSIVE); otherwise the test fails `INCONCLUSIVE`, naming why, with what the
  timing rule would have said.

Why INCONCLUSIVE, not a PASS or FAIL whose margin the load can't explain: the design's Sessions section says a run
under load "counts as neither a pass nor a failure", "The reference Macs" says anywhere else "the result is a reading,
and the budget check is INCONCLUSIVE", and invariant 2 names "a budget at a load above the cores" as INCONCLUSIVE or
BLOCKED, never PASS. AGENTS.md's "take one reading … and record it with the load" is met: the test never waits for a
quiet machine, takes the reading, prints it with the machine's state and every load, and leaves the box unticked.

The gate's helpers are written out in this file, not imported from `4373-redraft-ac3/reference-mac.ts`: a #37 suite
reaching into a #4373 folder would tie #37's frozen criterion to another issue's suite. Criterion ID, titles, the other
two tests and every other check are as `redraft-ac16-4373` has them.

## Result at the base

On this Mac17,10, once, where the runner is the base's Playwright one:

```
$ uptime
 2:48  up 5 days,  3:44, 12 users, load averages: 30.01 83.42 123.52
$ scripts/lease node node_modules/vitest/vitest.mjs run --root tests/acceptance/37 redraft-ac16-4373-2/budgets.test.ts --silent=false
The hub isn't answering; set this home up with deep setup. `node node_modules/vitest/vitest.mjs run --root tests/acceptance/37 redraft-ac16-4373-2/budgets.test.ts --silent=false` runs with no lease.
warm-up: evidence 104477 bytes in 7 files; video 1280×720, 23 frames at 14.93 fps; Playwright 919 ms, run 1104 ms, call 7172 ms; the runner adds 20.13%
run 1: evidence 107149 bytes in 7 files; video 1280×720, 38 frames at 14.93 fps; Playwright 1406 ms, run 1597 ms, call 7639 ms; the runner adds 13.58%
run 2: evidence 107360 bytes in 7 files; video 1280×720, 38 frames at 14.93 fps; Playwright 1635 ms, run 1802 ms, call 7945 ms; the runner adds 10.21%
run 3: evidence 107293 bytes in 7 files; video 1280×720, 38 frames at 14.93 fps; Playwright 1519 ms, run 1664 ms, call 7721 ms; the runner adds 9.55%
run 4: evidence 106833 bytes in 7 files; video 1280×720, 37 frames at 14.93 fps; Playwright 1322 ms, run 1468 ms, call 7836 ms; the runner adds 11.04%
run 5: evidence 107295 bytes in 7 files; video 1280×720, 38 frames at 14.93 fps; Playwright 1487 ms, run 1627 ms, call 7703 ms; the runner adds 9.41%
AC16 at the start Mac17,10 / Apple M5 Max / 64 GiB, macOS 26B8119, power ac, Low Power Mode false, thermal state nominal; at the end Mac17,10 / Apple M5 Max / 64 GiB, macOS 26B8119, power ac, Low Power Mode false, thermal state fair; one-minute load at each timed run's start→end: 22.2→27.9, 27.9→30.7, 30.7→28.5, 28.5→27.0, 27.0→24.8
AC16 the runner's addition (% of Playwright's own time): 13.58, 10.21, 9.55, 11.04, 9.41 against 10 (margin 41.7% of the limit)
 × AC16 on the reference Mac, every checkout journey run's evidence is under 20 MB with its video at 720p and 15 fps from the run's first step to its last, and the runner adds under 10% to Playwright's own time (five runs after a warm-up, by the timing rule) 46954ms
Error: INCONCLUSIVE: a reading, not a budget result, because thermal state is fair, not nominal; the one-minute load reached 30.7 at a run's start or end, above the 18 cores; the reading would not pass: INCONCLUSIVE AC16 the runner's addition (% of Playwright's own time): 13.58, 10.21, 9.55, 11.04, 9.41 against 10 (margin 41.7% of the limit)
      Tests  1 failed | 2 passed (3)
   Duration  87.13s (tests 100%)
exit 1
$ uptime
 2:49  up 5 days,  3:45, 12 users, load averages: 24.80 67.64 113.39
```

It names the Mac17,10 and measures, where `redraft-ac16-4373` read BLOCKED here. Every check but the timing rule passes
on all six base runs. The 10% reads INCONCLUSIVE twice over: by the timing rule (9.41 to 13.58 against 10) and because
the load was 22 to 31 on 18 cores and the thermal state read fair by the end. The perf-lane test and the
wrong-program test pass.

`tsc -p tests/acceptance/37/tsconfig.json` shows only main's
`redraft-ac16/budgets.test.ts(44,35): error TS6133: 'readFileSync' is declared but its value is never read`. The wait
ratchet names nothing in this folder, and `scripts/lanes-lists.mjs` reads its `lane.json`.

## How to run

```sh
scripts/lease node node_modules/vitest/vitest.mjs run --root tests/acceptance/37 redraft-ac16-4373-2/budgets.test.ts --silent=false
rm -rf tests/acceptance/37/node_modules
```

`lane.json` runs the folder alone, `budgets.test.ts` timed and slow.

## Your call, once

Swap `redraft-ac16-4373/` for this folder in `scripts/lanes-lists.mjs` (moving the earlier one to `byHand`), with
the signed approval tag that change needs, or name a reading for a third draft. No earlier draft was edited.
