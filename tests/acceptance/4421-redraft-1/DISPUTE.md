# Dispute: two waiver tests and one twin of the first draft (`tests/acceptance/4421/`)

This file is the work's, not the blind jobs'. `tests/acceptance/4421-redraft-1/` and `tests/acceptance/4421-redraft-2/` were each written by a fresh blind job from issue #4421, `docs/technical-design.md` and base `813bf1947` (its `packages/verdicts` equals `e78fd92d8`'s), for criteria `#4421.980904f9` and `#4421.41187580`. Neither job saw the work, the diff, the first draft or this dispute.

## What fails

| First-draft file | Test or twin | On the work (`1e37efe1f`, run i4421c) |
|---|---|---|
| `tests/acceptance/4421/waivers.test.ts` | a waiver approved_by codex on a claude-code claim leaves its timeout failure failing: FAIL | `expected 'INCONCLUSIVE' to be 'FAIL'` |
| `tests/acceptance/4421/waivers.test.ts` | a "timeout" failure in test_B of the same check is not waived by test_A's waiver: FAIL | `expected 'INCONCLUSIVE' to be 'FAIL'` |
| `tests/acceptance/4421/twins/carry-ignores-inputs` | the twin | does not compile: `src/engine.ts(148,11): error TS6133: 'carry' is declared but its value is never read` |

The two tests build a check with `runs: 2` and the runs `passed, failed, passed` on one commit. With the waiver rejected, the check passed and failed on real runs of one commit, which the engine has read as INCONCLUSIVE since #28 (`judge` in `packages/verdicts/src/engine.ts`, the `passed and failed on real runs of one commit` row; FAIL needs every real run to fail). The waiver is rejected in both, as the criterion asks; the claim is not PASS. The expected FAIL is the setup's, not the criterion's.

## The redrafts' `find` lines

Both redrafts' waiver twins, and redraft 2's `manifest-only-package-lock`, were written against the base lines the fix changes. As each redraft's README (and 4470's) says, the work replaced only their `find` text with the fixed lines; every `wrong` is as the blind job wrote it.

## Outcomes on the work

Recorded in the PR body and the queue's RESULT line for the run that reads them.
