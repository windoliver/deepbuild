# Blind redraft of #3519's first criterion: the ceiling and the merge base's count

#3519's first acceptance criterion was edited after `tests/acceptance/3519/` was drafted. It read "…at most 16,700 tokens by the pinned tokenizer (drafted from 18,440 less the section's 1,881, plus its one line). On the merge base it is 18,440, and the test fails, naming the count", ID `#3519.a718f309`. It now reads:

> The canvas skill holds no craft check's description, threshold or fix, and is at most 16,810 tokens by the pinned tokenizer (drafted from 18,543 on main at `fcb95e39e`, less the craft section, plus its one line of 51: 16,720 as generated there). On the merge base it is 18,543, and the test fails, naming the count

Its ID is `#3519.a4443760` (`criterionId` in `scripts/proof-change.mjs`: the first 8 hex digits of the SHA-256 of the text, trimmed, white space collapsed). `tests/acceptance/3519/words.test.ts` and `helpers.ts` pin the old ID, the old ceiling of 16,700 and a fixture of the canvas skill at `f0a816405` (18,452 tokens), so they no longer test the criterion as written. A blind suite is never edited, so this folder redrafts that one test.

Written from the issue body alone (no comment, no pull request), `docs/technical-design.md` (Dogfooding, Repo guards), `tests/acceptance/3519/` and the base `af92a2df9`, by the job that wrote `tests/acceptance/3519/`. It never saw an implementation of #3519. The original is not edited or deleted; a person approves the swap.

## What the redraft replaces

| Original (path › test) | Criterion | Why the old test no longer holds | Replaced by |
|---|---|---|---|
| `3519/words.test.ts` › AC1 #3519.a718f309 the canvas skill holds no craft check's description, threshold or fix and is at most 16700 tokens by the pinned tokenizer, and the merge base's fails, naming its count | was `#3519.a718f309`, now `#3519.a4443760` | Its name carries an ID no criterion of the issue has, so the trace maps it to nothing and the live criterion has no test. Its ceiling is 16,700 where the criterion says 16,810: the skill the criterion describes, 16,720 tokens as generated, fails it on a right program. Its merge base is the fixture of `f0a816405`, 18,452 tokens, where the criterion says 18,543 | `words.test.ts` › AC1 #3519.a4443760 the canvas skill holds no craft check's description, threshold or fix and is at most 16810 tokens by the pinned tokenizer, and the merge base's, 18543 tokens, fails, naming its count |

What changed, and nothing else:

| | In #3519's suite | In the redraft |
|---|---|---|
| The ID in the test's name | `AC1 #3519.a718f309` | `AC1 #3519.a4443760` |
| The ceiling | 16,700 | 16,810 |
| The merge base's canvas skill | `3519/fixtures/base-canvas-SKILL.md`, `skills/deepbuild-canvas/SKILL.md` at `f0a816405`, 18,452 tokens | `fixtures/base-canvas-SKILL.md`, `skills/deepbuild-canvas/SKILL.md` at `af92a2df9`, byte for byte, 18,543 tokens |
| The count the merge base's failure must name | the fixture's own count, whatever it is | the criterion's: `18543`, as digits. A fixture that counted anything else would fail the test |
| `wordsFailures` (`helpers.ts`) | holds the ceiling of 16,700 | the same function, line for line, with the ceiling of 16,810; it can't be imported, because the original closes over its own ceiling |

The scene and the assertions are the original's: the checkout's canvas skill holds none of the sixteen checks' description, threshold or fix as `crates/deep-canvas/src/craft.json` words them and is at most the ceiling, and the same check on the merge base's canvas skill fails with a failure that names the count. Imported unchanged: `CANVAS`, `read`, `none`, `failsNaming` and `craftChecks` from `tests/acceptance/3519/helpers.ts`, `tokens` and `normalize` from `tests/acceptance/2697/helpers.ts`. The readings of `tests/acceptance/3519/README.md` (4, and 5 but for its numbers) stand.

## Readings where the issue leaves a choice

1. **"On the merge base it is 18,543".** The criterion drafts from main at `fcb95e39e`; this job's base is `af92a2df9`, and its canvas skill counts 18,543 too. The fixture is the base checkout's file, and the test asks the failure to name the criterion's 18,543, not whatever the fixture counts.
2. **"16,720 as generated there"** is the criterion's account of how the ceiling was drafted, not a value the test holds. The test holds the ceiling, 16,810.

## Kept as they are

`tests/acceptance/3519/guide.test.ts`, `line.test.ts` and `drift.test.ts`, with their IDs (`#3519.a0dcc475`, `#3519.0b8cfc3f`, `#3519.f27efbd8`: the three other criteria read today as they did), `tests/acceptance/3519/helpers.ts`, its fixture and its `twins.json`, are untouched and not redrafted. No lane file here: the test builds nothing. No twin here: the wrong program the criterion names is the merge base, which the fixture holds.

## Run

```sh
source ~/.nvm/nvm.sh && nvm use 24          # Node 24
npm ci                                      # once
node node_modules/vitest/vitest.mjs run --root tests/acceptance/3519-redraft-ceiling --no-file-parallelism \
  --cache=false --reporter=verbose
node node_modules/typescript/bin/tsc -p tests/acceptance/3519-redraft-ceiling/tsconfig.json --noEmit
```

No `cargo`: the test reads the canvas skill, the fixture and `craft.json`.

## Runs

On macOS, Node v24.22.0, vitest 5.0.5, gpt-tokenizer 4.0.0, in the checkout at `af92a2df9`, on November 30, 2026 (load averages 21.53 / 8.87 / 5.00 after the run). The output is in `BASE-FAILURE.txt`.

| Run | Program | Expected | Result |
|---|---|---|---|
| the Vitest command above | the base `af92a2df9` | the test fails at its own assertion | fails, exit 1, at `none(wordsFailures(skill, CANVAS), …)`: the canvas skill holds all 48 texts and "is 18543 tokens by o200k_base (gpt-tokenizer 4.0.0), over the ceiling of 16810". No import error, no TypeError, no missing file |
| the `tsc` command above | the base | clean | exit 0 |
| `tsc -p tests/acceptance/3519/tsconfig.json --noEmit` | the base | clean | exit 0 |
| by hand, in a throwaway test file deleted after: `wordsFailures` on the fixture with its section "Craft checks (craft@1)" replaced by the craft line of `skills/deepbuild/SKILL.md` (51 tokens) | a right program made in memory | no failure | none: 16,713 tokens, no check's words |
| by hand, the same file: `failsNaming(wordsFailures(base, …), ['18543'], …)` on the fixture | the merge base | passes: the failure names 18543 | passes |

Not run by this job: the test on the change (the job never sees it), the rest of `tests/acceptance/3519/`, any lane.
