# Dispute under #460: `twins.test.ts` (#459.fe53bb18)

This file belongs to the work, not the blind job.

## What the test asserts

`twins.test.ts` runs the oracle lane once, on a fresh world, against a stub that matches ours. It asserts that each of the seven shipped scene fixtures reads PASS on that run. It also asserts that every planted twin has a `path` and a `value`.

## Why it conflicts with #460

Four of #460's criteria make that first run something other than PASS:

- **AC5 (`#460.18317793`):** "Only your decision moves a FLIP or guard baseline".
- **AC9 (`#460.0c979c83`):** a first baseline is asked for once each pass before the final frame passes and the frame's FLIP is under the fixture's ceiling.
- **Invariant 2:** nothing missing passes.
- **AC3 (`#460.3601ec2d`):** asks for five planted twins on white-room that edit the frame: crushed blacks, a color cast, a moved subject, the mean color, and a blur. They have no document `path`.

## What the work does

The work gives the seven fixtures a `perceptual` block, as #460 asks. The first run against a matching stub reads `BLOCKED` with the reason `no_baseline`, and raises one ask, `oracle:baseline:<fixture hash>`. A later run reads PASS only after you decide a baseline.

On a world of white-room against a matching stub, the implementer's reading on 2026-12-11 was:

- Run 1: `BLOCKED no_baseline`, with its one ask.
- After `baseline --via you`: PASS.
- Each of the five frame twins: FAIL on its own guards.

## Run status

On this branch the test was not run: no test grant came within 45 minutes.

## What #460's PR asks

#460's PR asks you to rule on retiring this file's PASS-on-first-run assertion for perceptual fixtures, or to amend #459's fifth criterion so that the run passes once a baseline is decided. This file and its folder stay as written until you rule.
