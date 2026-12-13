# Acceptance tests for #5560: the machine check for drawn readings judges the machine alone

Written blind from issue #5560 (read live on 2026-12-12), AGENTS.md and the base `24996ee784`, by a job that never
saw an implementation; none existed. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute
goes to a blind redraft of this job.

## What was read

- Issue #5560: its scope, Surface (`judgeMachine(fingerprint?)` in `scripts/benchmark.mjs` returns
  `{ status: 'PASS', machine }` when model, chip and memory match one of `references`, power is mains, Low Power Mode
  is off, the thermal state is nominal and the macOS build is read; otherwise `{ status: 'INCONCLUSIVE', machine,
  reason }`, the reason naming the machine's model, chip and memory and each condition that is off) and its two
  criteria. `node scripts/design-section.mjs --issue 5560` reports that the issue links no section.
- At the base: `scripts/benchmark.mjs` (`references`, `fingerprint`, `judgeLimit` and the `hardware` and `conditions`
  lists the twins edit), `scripts/benchmark.d.mts`, `scripts/proof-change.mjs` (`criterionId`),
  `scripts/proof-runs.mjs` and `scripts/twins-lint.mjs` (the shape of `twins.json` and `lines.json`),
  `scripts/lanes-lists.mjs` and `scripts/lanes.mjs` (lane files), and the suites `tests/acceptance/5528/` and
  `5179-redraft-timed/` for layout.

## Criterion

`#5560.e4e0f9f5`: "On a reference Mac on mains power, the machine check used to gate drawn readings passes. Off the
list, it fails INCONCLUSIVE, naming the machine."

## What each test proves

All three are in `machine.test.ts`, through `judgeMachine`, `references` and `fingerprint` of `scripts/benchmark.mjs`.

- *every reference Mac on mains power … passes with no idle readings*: a fingerprint built from each entry of
  `references`, on mains power with Low Power Mode off, the thermal state nominal and a macOS build, reads `PASS`.
  Nothing but the fingerprint is passed, so a check that, like #1634's use of `judgeLimit`, wants idle readings fails.
- *a machine off the reference list, or a reference Mac off mains power, is INCONCLUSIVE naming its model, chip and
  memory*: a reference's model and chip with twice its memory, its model with a chip no reference has, and a Mac14,2
  read `INCONCLUSIVE`, and so does every reference on battery; each reason names the fingerprint's model, chip and
  memory (in bytes, or as `<n> GB`).
- *judging this machine by default agrees with its fingerprint against the reference list and never passes off it*:
  `judgeMachine()` with no argument judges the real machine; when `fingerprint()` matches a reference on model, chip
  and memory and is ready to measure it must read `PASS`, otherwise `INCONCLUSIVE` naming whatever of the machine was
  read. Off macOS, as on this Linux base run, it must be `INCONCLUSIVE`.

## Planted twins

`twins.json` names two wrong programs for `#5560.e4e0f9f5`, each a `lines.json` edit of `scripts/benchmark.mjs` at
lines the base already holds:

- `ignores-memory`: `hardware` loses `memoryBytes`, so a reference's model and chip with other memory would pass.
- `ignores-power`: `conditions` loses the mains-power condition, so a reference Mac on battery would pass.

Both bite only if `judgeMachine` judges through `hardware` and `conditions`, as `judgeLimit` does; if it doesn't, the
twins still apply and the proof reports the criterion unproven, which goes to a blind redraft. As a check of the tests
only, a throwaway `judgeMachine` written into the base's `scripts/benchmark.mjs` (then reverted, never committed) made
all three pass, and each twin laid on it failed the second test.

## Not tested here

The second criterion (on a reference Mac each affected suite's gated test reads PASS or FAIL) is proven by those
suites' own runs on a reference Mac (#2054's suite and its redrafts, #294, #3257, #5179's timed redraft), not here.

## Lane

There is no `lane.json`: the suite is fast and node-only (it runs `sysctl`, `pmset`, `osascript` and `sw_vers` through
`fingerprint()`), and a lane file is read only for an `alone` suite with a reason of binary, timing or a shared
resource, none of which holds, so it runs in the parallel block.

## Run it

```sh
node scripts/throttle.mjs test --wait 15 -- npx vitest run --root tests/acceptance/5560
```

`--root` keeps the repo's `vitest.config.ts`, which needs built workspace packages, out of the run.
`BASE-FAILURE.txt` is that run at the base: all three tests fail because `scripts/benchmark.mjs` exports no
`judgeMachine`.
