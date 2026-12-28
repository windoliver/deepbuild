# #4236's budget criterion, drafted blind

Criterion `#4236.776c991d`: "Budgets, on the reference Mac in the local preflight: the reading at step 0 of the
800-body world of the step budget (#2011) takes under 5 ms, and the audit's time for a 10 s lab is within 2% of the
merge base's (both figures are drafted, with no run behind them)".

Drafted at base `9e0446088`, by a job that saw no implementation of #4236.

## What was read

Issue #4236's body (opening, Scope, the six criteria); `node scripts/design-section.mjs --issue 4236` (The physics
module, Check input: loop kinds, Geometry audit: scenes); AGENTS.md; `scripts/benchmark.mjs` (`fingerprint`,
`idleMark`, `idleSince`, `judgeLimit`); `scripts/physics-budget.mjs` (#2011's step budget); `benchmarks/drop.mjs`;
`../191/helpers.ts` (`prebuild`, `physicsBin`, `mergeBasePhysics`); `../1921/helpers.ts` (`dropScene`, `DROP_WORLD`);
`../2317/ac4-budget.test.ts` (the 800-body world of the step budget is #1921's drop); `../4291-redraft2-merge-base/`
(the same pair of budgets for #4291's step-0 reading); `crates/deep-physics-rapier/src/runner/audit.rs` and the
runner's `subject` (an `audit` call takes `scene` with a world ID).

## The tests

`ac6-budgets.test.ts`, one file, run alone (`lane.json`: timing). Both tests time the shipped release `deep-physics`
here against the merge base's, read at run time as `git merge-base HEAD origin/main` and built by `mergeBasePhysics`
in its own checkout and target folder. Each takes one warm-up and five runs, the two builds alternating which goes
first, with `idleMark()` before and `idleSince()` after each run, judged by `judgeLimit` with this machine's
`fingerprint()`. FAIL fails; INCONCLUSIVE (off the reference Macs, on battery, Low Power Mode, a thermal state not
nominal, under one core idle) or BLOCKED throws `INCONCLUSIVE:`, never passing.

- **The reading at step 0 takes under 5 ms**: 50 `audit` calls of 0 steps on the 800-body drop, one process each
  build; a run's reading is this build's wall time over the merge base's, per call, against 5 ms. The merge base
  takes no step-0 reading, so the difference is the reading.
- **The 10 s lab's audit is within 2% of the merge base's**: one `audit` of the same world over 1,200 steps at 120 Hz;
  a run's reading is this build's wall time divided by the merge base's, against 1.02.
