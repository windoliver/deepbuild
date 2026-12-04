# #4373 AC3, blind redraft: the budget gate names the design's four reference Macs, and a loaded run is a reading

Written on December 3, 2026, at the base commit `b5dae8039` (the merge of #4497, origin/main's merge base), by a
blind drafting job in a detached worktree. It never saw an implementation of #4373, a branch, a pull request or any
checkout but this one. It is for one criterion of #4373 (ID `#4373.1fe1dc3f`, the first 8 hex of the SHA-256 of its
text, checked with `shasum -a 256`):

> On the reference Mac, per-journey driver startup + overhead drops by at least 200 ms p50 and peak non-Chromium
> driver RSS drops under 15 MB (vs ~60–90 MB Node + Playwright driver)

It edits no file. It sits beside `tests/acceptance/4373/`, whose `budgets.test.ts` it is for.

## What it read

- `AGENTS.md` (Proof; Delivery: "A budget or timing criterion is best effort under load").
- Issue #4373 (`gh issue view 4373 --repo windoliver/deepbuild`, read-only): Runs on, Scope, the four criteria.
- `docs/technical-design.md`: "The reference Macs" (line 2712), "Every task carries its own budgets" (line 2710), the
  Sessions section's Load bullet (line 2523); `docs/parallel-proof.md`'s invariant 2 (line 326) and its budget rows.
- `scripts/benchmark.mjs`: `references` (line 365), `fingerprint()` and `judgeLimit()`.
- `tests/acceptance/4373/`: `README.md`, `budgets.test.ts`, `helpers.ts`, `lane.json`, `tsconfig.json`,
  `BASE-FAILURE.txt`.
- `tests/acceptance/69/timing.ts` (frozen), `tests/acceptance/37/helpers.ts`, `tests/acceptance/37/redraft-ac16-4373/`.
- `tests/acceptance/3424/lane.json`, `1812-redraft-1814/lane.json`, `scripts/lanes-lists.mjs` (`LANE_FILE`, `laneLists`).

## The dispute

`4373/budgets.test.ts` gates on `environmentProblem()` from the frozen `tests/acceptance/69/timing.ts`. That has two
faults on this criterion:

1. **Two reference Macs, where the design names four.** Its `REFERENCE_MACS` lists Mac15,7 (M3 Pro, 36 GB) and
   Mac15,12 (M3, 16 GB). The design names four: those two, Mac17,10 (M5 Max, 64 GB), added 2026-11-07 (#13), and
   Mac18,1 (M6, 32 GB), added 2026-11-20 (#2956). "Every budget holds on each, so a run on any of them counts."
   `scripts/benchmark.mjs`'s `references` lists the same four. This machine is a Mac17,10 / Apple M5 Max / 64 GiB, and
   the suite's test read `BLOCKED … not a reference Mac: Mac17,10 / Apple M5 Max / 64 GiB` here (`BASE-FAILURE.txt`).
2. **It blocks before measuring when the load is above the cores.** This shared machine sits at a one-minute load of
   50 to 300 on 18 cores, so the test never takes a reading. AGENTS.md asks for one reading, recorded with its load.

Two smaller gaps in the same gate, on this Mac: `pmset -g` here prints `powermode 0`, no `lowpowermode` line, so the
frozen gate reads Low Power Mode as unknown; and it reads the thermal state from `pmset -g therm`'s text, where the
design's "thermal state" is the system's (`NSProcessInfo.thermalState`), which `benchmark.mjs` reads.

## Reading, and why

- **Which machines count.** The design's four, taken from `scripts/benchmark.mjs`'s `references` (model, chip and
  memory bytes all equal), not a copy of the list. `benchmark.mjs` says "the agent harness and the canvas cost writer
  import this list", so a fifth Mac added there reaches this test too. Off those four the test fails `BLOCKED` before
  it runs anything, naming the machine, as the suite's README says.
- **Mains power, Low Power Mode, thermal state.** Read by `benchmark.mjs`'s `fingerprint()`, which falls back to
  `NSProcessInfo` where `pmset` prints no `lowpowermode`, and reads the thermal state from `NSProcessInfo`. They are
  read before the first run and after the last one. Any of them not as the design says (mains, off, nominal), or
  unread, makes the result a reading.
- **A load above the cores: take the reading, and it is INCONCLUSIVE.** The test no longer stops before measuring.
  It reads the one-minute load at each timed run's start and end, runs all twelve journeys, prints the readings with
  the machine's state and every load, and then:
  - with the machine fit and every load at or below the cores: PASS or FAIL by the criterion's two assertions,
    unchanged from `4373/budgets.test.ts`;
  - otherwise: it fails `INCONCLUSIVE`, naming why, and says whether the reading would pass, quoting the assertion
    it misses.

  Why not let a reading whose margin the load can't explain decide: the design says a run on a loaded machine "counts
  as neither a pass nor a failure" (Sessions, Load), "Anywhere else the result is a reading, and the budget check is
  INCONCLUSIVE" (The reference Macs), and invariant 2 lists "a budget at a load above the cores" among what is
  INCONCLUSIVE, never PASS (parallel-proof, line 326). `benchmark.mjs`'s `judgeLimit` does the same: "a loaded run
  counts neither way". A PASS under load would break invariant 2; a FAIL under load would be the "counts as a failure"
  the design rules out, and the margin a load leaves is not knowable from one run. AGENTS.md's rule is met by taking
  the one reading without waiting, recording it with the load, and reading INCONCLUSIVE, which leaves the box
  unticked. So the outcome is never BLOCKED for load, and never PASS or FAIL under it.
- **Everything else is the suite's, unchanged:** the criterion ID and title, the merge base's `packages/checks-journey`
  exported with `git archive`, one warm-up and five timed `cart-total` runs a side on one world, the p50 wall time per
  `runJourney` (base minus head ≥ 200 ms), and the peak summed RSS of the processes the head's runs started other than
  the browser, the stack and the supervisor's tooling (< 15 MB), through `../4373/helpers.ts`'s `watchWhileRunning`
  and `median`.

## Files

- `budgets.test.ts`: the test.
- `reference-mac.ts`: the gate (`thisMachine`, `referenceMacNamed`, `whyOnlyAReading`, `inconclusiveUnlessFit`).
- `lane.json`: alone, `budgets.test.ts` timed and slow. `tsconfig.json`: the 4373 suite's shape.

## The reading at the base

On this Mac17,10, once, at the base, where head and base are the same Playwright runner:

```
$ uptime
 2:44  up 5 days,  3:40, 12 users, load averages: 142.76 125.36 145.12
$ scripts/lease node node_modules/vitest/vitest.mjs run --root tests/acceptance/4373-redraft-ac3 budgets.test.ts --silent=false
The hub isn't answering; set this home up with deep setup. `node node_modules/vitest/vitest.mjs run --root tests/acceptance/4373-redraft-ac3 budgets.test.ts --silent=false` runs with no lease.
p50 run (ms): base 5892 [5804, 5892, 5780, 6545, 6289], head 6288 [6288, 6467, 6308, 5757, 5831], saved -396; peak driver RSS (MB): base 232.7, head 234.9
on Mac17,10 (M5 Max, 64 GB); at the start Mac17,10 / Apple M5 Max / 64 GiB, macOS 26B8119, power ac, Low Power Mode false, thermal state fair; at the end Mac17,10 / Apple M5 Max / 64 GiB, macOS 26B8119, power ac, Low Power Mode false, thermal state fair; one-minute load at each timed run's start→end: base 152.0→142.1, 142.1→134.9, 134.9→131.8, 131.8→125.4, 125.4→125.6; head 120.8→118.1, 118.1→113.5, 113.5→109.3, 109.3→103.1, 103.1→99.2
 × #4373.1fe1dc3f on the reference Mac, a cart journey run takes at least 200 ms less at p50 than on the merge base's Playwright runner, and the driver beside Chromium peaks under 15 MB 75761ms
Error: INCONCLUSIVE: a reading, not a budget result, because thermal state is fair, not nominal; the one-minute load reached 152.0 at a run's start or end, above the 18 cores; the reading would not pass: ms saved at p50 per journey run: expected -395.91587399999844 to be greater than or equal to 200
      Tests  1 failed (1)
   Duration  76.76s (tests 99%, transform 1%)
exit 1
$ uptime
 2:45  up 5 days,  3:41, 12 users, load averages: 99.21 117.43 140.55
```

It no longer reads BLOCKED "not a reference Mac" here: it names the Mac17,10 and measures. The base saves nothing
against itself (-396 ms, noise under load) and its Node + Playwright driver peaks near 233 MB, so the reading misses
both limits, and the run is INCONCLUSIVE because the load was 99 to 152 on 18 cores and the thermal state read fair.
On a fit reference Mac the same base fails at the 200 ms assertion.

Other checks at the base: `node scripts/wait-ratchet.mjs 2>&1 | grep -E "4373|redraft-ac16"` prints nothing;
`node scripts/comment-ratchet.mjs` passes; `tsc -p tests/acceptance/4373-redraft-ac3/tsconfig.json` shows no errors;
`scripts/lanes-lists.mjs` puts the folder in `fromLaneFiles.alone` with `budgets.test.ts` timed and slow.

## How to run

After `npm ci` and `npm run build --workspaces --if-present`:

```
scripts/lease node node_modules/vitest/vitest.mjs run --root tests/acceptance/4373-redraft-ac3 budgets.test.ts --silent=false
```

`lane.json` runs the folder alone, the test timed.

## Unrun, and risks

- Nothing here has run against an implementation of #4373, or on a fit, unloaded reference Mac.
- The thermal state, read by `NSProcessInfo`, read fair through this run while `pmset -g therm` recorded no warning.
  The design's word is "thermal state", which `benchmark.mjs` reads this way, so the redraft follows it.
