# #28: run counts and how runs end

Blind acceptance tests for seven of #28's criteria, written from the issue, the design and the base commit only.

- **Base:** `cc45e8cc9a13dd7ad0fb2d1cb367614ca799fa81`.
- **Read:** `gh issue view 28` (body); `AGENTS.md`; `docs/technical-design.md`, How runs become one of five verdicts
  (the run endings, runs needed, retries after a fail, overruns, Run counts exactly);
  `tests/acceptance/28/helpers.ts` (imported for its builders), `tsconfig.json` and its README's "The surface under
  test" and "The rule table" sections; at the base `packages/verdicts/src/index.ts` and `types.ts`. For twins only,
  `packages/verdicts/src/runs.ts`, `conduct.ts` and `engine.ts`, to find the lines each twin replaces. No test of
  another folder, PR, branch or issue comment was read.
- **Surface:** `runsNeeded`, `moreRuns`, `conductRun` and `verdict` from the public entry.

## Criteria

| Criterion | Tests (`describe`) | Twins and what each breaks |
|---|---|---|
| `#28.5f1494e0` 10% needs 29, 45% needs 6 | `counts.test.ts`: fixed values, `0.55^5 > 5%` exactly, a 45% check pending at 5 clean runs and PASS at 6, a 10% check INCONCLUSIVE at 28; property tests over 3,000 seeded rates (0.01% to 99.99%, 0 to 2 decimals) that n is the least with `20·(den−num)^n ≤ den^n` in BigInt | `round-down-count`: `Math.round` of the log quotient, so 5.01 → 5 and 28.43 → 28 |
| `#28.4e2ede47` 1% needs 299, 95% exactly 1, bad rates BLOCKED | `counts.test.ts`: 299 and 1, a 95% check PASS on one run; `0%`, `100%`, `-5%`, `10` each refused by `runsNeeded` and BLOCKED in the verdict with the value named as written outside any fixed range phrase such as `between 0% and 100%`; no `runs`/`accept` needs 1 | `naive-log-ceil`: never settles a near-whole quotient exactly, so 95% gives `ceil(1.0000000000000002)` = 2; `bounds-need-none`: 0% and 100% need no runs, as the criterion's named engine does; `sign-and-unit-loose`: the rate's text may carry a sign and drop its `%`, so `-5%` reads as 5% and `10` as 10%; `default-rate`: a check with no `runs` or `accept` is counted as 10%; `bounds-unnamed`: the bounds refusal names only the fixed range, never the value given |
| `#28.31474de1` flaky is INCONCLUSIVE with its failing runs, all failed FAIL, a loaded run counts neither way | `runs.test.ts`: fail+pass in both orders INCONCLUSIVE, the failed run's handle in the check's reasons and counted runs and the requirement's `runs.counted`; three fails FAIL; a timing check's uncounted loaded run beside a pass is PASS with `counted` the pass alone, and beside three fails still FAIL | `flaky-is-fail`: a pass and a fail read as FAIL; `loaded-counts`: an uncounted run is counted; `all-failed-inconclusive`: every real run failing is INCONCLUSIVE |
| `#28.aca3f78f` 10% fail then pass: INCONCLUSIVE at once, no runs still needed, no third run | `runs.test.ts`: `moreRuns(10%, [failed, passed])` is 0; the verdict is INCONCLUSIVE (not pending) and every open item of the check has `runs_needed` 0 and names no 27/28 runs | `no-stop-on-flaky`: a pass and a fail don't end the runs (2 more start, the check stays pending); `flaky-needs-more`: the flaky check also gets the too-few row, so its open item needs 28 runs |
| `#28.e16d4dbb` up to two more runs after a fail | `runs.test.ts`: 2, 1, 0 more after 1, 2, 3 fails, 0 after a pass; property for declared runs 3..200; pending while retries are owed; FFF FAIL, FFP and FP INCONCLUSIVE | `no-retry`: no run after a fail; `retry-to-needed`: retries run on to the needed count |
| `#28.9f931773` an overrun is a failed run | `runs.test.ts`: `moreRuns` treats overran as failed; three overruns FAIL naming `90 s`; overrun + pass INCONCLUSIVE | `overrun-not-failure`: `moreRuns` ignores overruns; `deadline-unnamed`: the FAIL drops the deadline |
| `#28.72b14c3a` the closed set of run endings | `runs.test.ts`: each of the seven conforms; a verdict, a pending result, a verdict record, an unknown ending, nothing, null, a number or `{}` fails conformance with no outcome; a crashing stub runner leaves the run stopped; a test crashing under the runner is failed and FAIL; missing BLOCKED with its cause, stopped INCONCLUSIVE, ran nothing INVALID, three overruns FAIL | `crash-is-failed`: a crashed runner's run ends failed; `verdict-conforms`: any string outcome, a verdict included, conforms; `closed-set-short`: `uncounted` fails conformance; `stopped-ignored`: a stopped run leaves its check PASS; `all-failed-inconclusive` (shared with `#28.31474de1`): a failed run's check is INCONCLUSIVE |

Every tagged `it` is meant to fail at an assertion on at least one twin under its own tag (Spark round 1 found 23
that none did; they were merged, given twins, or, for a test-side-only property, deleted). Each twin is one line edit (`twins/<name>/lines.json`); every `find` occurs once at the base, and the folder
type-checks with each twin laid.

## Open points

- "A timing check's run under load" is tested as a run the runner already ended `uncounted`; the rerun-alone rule
  that produces it lives outside the engine's public entry.
- "A test that crashes under it is failed" is tested through a stub runner that catches the crash and returns
  `failed`; `conductRun` cannot tell a test's crash from a passing report by itself.
