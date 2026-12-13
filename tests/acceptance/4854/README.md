# Acceptance tests for #4854: loads-lint and judgeLimit calls that give idle and no loads

Written first, blind, by a job that saw only issue #4854's body (its three criteria), docs/technical-design.md
(Dogfooding, Built to be hard to get wrong, Criteria to tests) and the base commit `a3faf9d59` (main). No
implementation existed. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a
blind redraft of this job.

Read at the base for surfaces only: `scripts/loads-lint.mjs` (its output lines and `--root`), `scripts/lint-root.mjs`,
`scripts/known-failures.json`, `tests/acceptance/331-redraft-ac8-b/budgets.test.ts`,
`tests/acceptance/4372/helpers.mjs` (`verdictOf`) and `scripts/proof-change.mjs` (`criterionId`, tags).

## Run them

```sh
node --test --test-reporter=spec tests/acceptance/4854/*.test.mjs
```

Each lint test runs `node scripts/loads-lint.mjs` at the checkout's root and once with `--root` at a temp folder;
no build, no timed reading.

## Criteria to tests

Each ID is `#4854.` and the first 8 hex of the SHA-256 of the criterion's text, trimmed, white space collapsed
(`criterionId` in `scripts/proof-change.mjs`).

| ID | Criterion | File |
| --- | --- | --- |
| #4854.55fc5dac | `node scripts/loads-lint.mjs` prints no finding for `tests/acceptance/331-redraft-ac8-b/` | ac1-redraft-331.test.mjs |
| #4854.67fc5038 | `scripts/known-failures.json` lists nothing under `lint` for `tests/acceptance/331-redraft-ac8-b/` | ac2-known-failures.test.mjs |
| #4854.cf779fd1 | `node scripts/loads-lint.mjs` prints no finding for `tests/acceptance/4372/` | ac3-suite-4372.test.mjs |

## What each test rules out

- ac1 and ac3 pass only when the lint runs (exit 0 with `PASS loads`, or exit 1 with `FAIL loads:` lines), prints no
  `FAIL loads:` line naming the folder, the folder's file still calls the judge with `idle`, and the lint still fails
  a planted call in a folder of the same name, under a temp `--root`, that gives neither `loads` nor `idle` (the
  issue: "A planted call with neither still fails"). So a lint that prints nothing, skips the folder, or a suite
  edited or deleted to dodge the lint, fails them. Either remedy the issue names (the lint accepts `idle` alone, or a
  blind redraft of the 331 AC8 suite passing `loads`) can pass them.
- ac2 passes only when `scripts/known-failures.json` still parses with its `lint` list and its other lists, and no
  key of `lint` names the folder.

BASE-FAILURE.txt holds the base run: all three FAIL for the criterion's reason, each after its guards held.
