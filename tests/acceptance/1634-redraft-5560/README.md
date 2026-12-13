# #1634 AC4's Metal test, redrafted for #5560

## The dispute

`tests/acceptance/1634/no-pipeline.test.ts`'s test `AC4 #1634.919ee285 on the reference Mac's Metal device, the same
switches create no pipeline after frame 0` gates its count on `offReferenceMac` in `tests/acceptance/1634/helpers.ts`.
That helper asks `judgeLimit` in `scripts/benchmark.mjs` with no `idle` readings, and since #4609 the judge reads
INCONCLUSIVE ("the cores weren't read") whenever a run's idle cores are missing. So the test reads INCONCLUSIVE on every
machine, reference Macs included, and can never PASS or FAIL (#5560).

## The redraft

`no-pipeline.test.ts` here holds that one test, under the same ID and title. It measures the same criterion with
#1634's expected values: `envelope_counts` plays the 1,201 frames of 2,048 fill lamps switched on one at a time over
10 s and back, every frame after frame 0 must create 0 pipelines, and `view3d` of the document with every lamp on must
list all 2,048 in `light_cut.fill`. It reuses #1634's `helpers.ts` by import (the switches, the run, `requireMetal`,
`inconclusive`, `none`, `lane`) and does not use `offReferenceMac`.

The gate is the one #5560's Surface names: `judgeMachine()` in `scripts/benchmark.mjs`, run through #1634's `lane`
child process. `PASS` lets the count count; anything else is `INCONCLUSIVE` with the judge's reason. #1634's helper said
a count on the device is the reference Mac's whatever its power or heat; #5560's check also judges mains power, Low
Power Mode and the thermal state, and the redraft follows #5560.

#1634 plants no wrong program for AC4 (its README: Planted programs), so there is no planted twin to keep. The wrong
programs the criterion catches are the base, anything compiled per light count or at a count's threshold, and lamps
that are never shaded; the noop-lane test in `tests/acceptance/1634/no-pipeline.test.ts` stays as it is.

Run on a reference Mac on mains power:

```sh
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node node_modules/vitest/vitest.mjs run --root tests/acceptance/1634-redraft-5560 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/1634-redraft-5560/tsconfig.json
```

Off macOS the test is INCONCLUSIVE before it asks the judge. At the base commit `judgeMachine` does not exist, so on a
Mac the test fails with `b.judgeMachine is not a function` from the child process: never a pass (`BASE-FAILURE.txt`).

## What was read

Issues #1634 and #5560; `node scripts/design-section.mjs --issue 1634`, which printed `BLOCKED` (#1634 is closed, not
among the open issues it reads); `docs/technical-design.md` "Dogfooding" and "The reference Macs"; `AGENTS.md`; and at base commit 24996ee784 `tests/acceptance/1634/` (`no-pipeline.test.ts`,
`helpers.ts`, `README.md`), `scripts/benchmark.mjs` (`references`, `fingerprint`, `judgeLimit`), `scripts/lanes-lists.mjs`
and other redraft folders' `lane.json` and `tsconfig.json` for their shape.
