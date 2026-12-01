# Second blind redraft of #3519's first criterion: the text before the kinds listing

#3519's first acceptance criterion was edited twice after `tests/acceptance/3519/` was drafted. It capped the whole canvas skill, first at 16,700 tokens (ID `#3519.a718f309`, tested by `tests/acceptance/3519/words.test.ts`), then at 16,810 (ID `#3519.a4443760`, tested by the first redraft, `tests/acceptance/3519-redraft-ceiling/words.test.ts`). The kinds listing is out of this issue's scope ("Not in this task: the kinds listing", which #1105 counts) and grows on main, so a ceiling on the whole skill moves with work that isn't this issue's. The criterion now caps the skill's text before the line that starts `## Kinds`, and reads:

> The canvas skill holds no craft check's description, threshold or fix, and its text before the line that starts `## Kinds` is at most 3,118 tokens by the pinned tokenizer (the kinds listing is not counted; drafted from 4,851 on main at `4a488ee87`, less the craft section, plus its one line of 51: 3,028 as generated there). On the merge base that text is 4,851 tokens, and the test fails, naming the count

Its ID is `#3519.ccaaa2b0` (`criterionId` in `scripts/proof-change.mjs`: the first 8 hex digits of the SHA-256 of the text, trimmed, white space collapsed), computed from the live issue body. Both earlier drafts carry IDs that no criterion of the issue has, and both count the whole skill, so neither tests the criterion as written. A blind suite is never edited, so this folder redrafts that one test again.

This is the test's second redraft. The owner allowed it because the criterion's own text changed twice; the owner's words for this edit were "Exclude kinds listing". It is not a dispute's second draft: no draft was run on the work, and none was weighed against another. The design at this base (Dogfooding) reads "Each test is redrafted at most twice"; the job was told the limit is once and that this redraft is the owner's exception to it. Either way it is the last.

Written from the issue body alone (no comment, no pull request), `docs/technical-design.md` (Dogfooding, Repo guards), `tests/acceptance/3519/`, `tests/acceptance/3519-redraft-ceiling/` and the base `4a488ee87`, by the job that wrote both. It never saw an implementation of #3519. Neither earlier draft is edited or deleted; a person approves the swap.

## What the redraft replaces

| Original (path › test) | Criterion | Why the old test no longer holds | Replaced by |
|---|---|---|---|
| `3519/words.test.ts` › AC1 #3519.a718f309 the canvas skill holds no craft check's description, threshold or fix and is at most 16700 tokens by the pinned tokenizer, and the merge base's fails, naming its count | was `#3519.a718f309`, now `#3519.ccaaa2b0` | Its name carries an ID no criterion of the issue has, so the trace maps it to nothing. It counts the whole skill, kinds listing included, against 16,700: the base's skill with its craft section replaced by the one line is 16,927 tokens and fails it on a right program. Its merge base is the fixture of `f0a816405`, and it asks for the whole skill's count where the criterion says 4,851 for the text before Kinds | `words.test.ts` › AC1 #3519.ccaaa2b0 the canvas skill holds no craft check's description, threshold or fix and its text before the line that starts ## Kinds is at most 3118 tokens by the pinned tokenizer, and the merge base's, 4851 tokens, fails, naming its count |
| `3519-redraft-ceiling/words.test.ts` › AC1 #3519.a4443760 the canvas skill holds no craft check's description, threshold or fix and is at most 16810 tokens by the pinned tokenizer, and the merge base's, 18543 tokens, fails, naming its count | was `#3519.a4443760`, now `#3519.ccaaa2b0` | The same: an ID no criterion has, and the whole skill counted against 16,810, which the same right program (16,927) fails. Its merge base is the fixture of `af92a2df9`, and it asks the failure to name 18,543, a count the criterion no longer states | the same test |

What changed from the first redraft, and nothing else:

| | In the first redraft | In this redraft |
|---|---|---|
| The ID in the test's name | `AC1 #3519.a4443760` | `AC1 #3519.ccaaa2b0` |
| What is counted | the whole canvas skill | the canvas skill from its first byte up to and including the newline before the one line that starts `## Kinds` |
| A skill with no line that starts `## Kinds`, or more than one | not asked | a failure of the check, naming how many such lines it has; nothing is counted in its place |
| The ceiling | 16,810 | 3,118 |
| The merge base's canvas skill | `skills/deepbuild-canvas/SKILL.md` at `af92a2df9` | `fixtures/base-canvas-SKILL.md`, `skills/deepbuild-canvas/SKILL.md` at `4a488ee87`, byte for byte: 4,851 tokens before Kinds, 18,749 in all |
| The count the merge base's failure must name | `18543` | the criterion's: `4851`, as digits. A fixture whose text before Kinds counted anything else would fail the test |
| `wordsFailures` (`helpers.ts`) | the original's, with the ceiling of 16,810 | the original's first half, line for line (each check's description, threshold and fix against the whole skill); its token half counts the text before Kinds against 3,118. It can't be imported: the original closes over its own ceiling and counts the whole skill |

The scene and the assertions are the original's: the checkout's canvas skill holds none of the sixteen checks' description, threshold or fix as `crates/deep-canvas/src/craft.json` words them, anywhere in the skill, and the counted text is at most the ceiling; the same check on the merge base's canvas skill fails with a failure that names the count. Imported unchanged: `CANVAS`, `read`, `none`, `failsNaming` and `craftChecks` from `tests/acceptance/3519/helpers.ts`, `tokens` and `normalize` from `tests/acceptance/2697/helpers.ts`. Nothing is imported from `tests/acceptance/3519-redraft-ceiling/` or from `tests/acceptance/3519/words.test.ts`. Reading 4 of `tests/acceptance/3519/README.md` stands; its reading 5 is replaced by the readings below.

## Readings where the issue leaves a choice

1. **"The line that starts `## Kinds`".** A line whose first eight bytes are `## Kinds`, whatever follows (on the base: `## Kinds (module set 7a0e…)`). The text before it runs from the file's first byte, front matter included, through the newline that ends the line before it. The criterion says "the line", so the check asks for exactly one; none or several is a failure that says so, never a count of the whole skill or of the text before the first.
2. **"Holds no craft check's description, threshold or fix"** still reads the whole skill, the kinds listing included: only the ceiling's clause names the text before Kinds.
3. **"On the merge base that text is 4,851 tokens".** The criterion drafts from main at `4a488ee87`, which is this job's base; the fixture is the base checkout's file, and the test asks the failure to name the criterion's 4,851, not whatever the fixture counts.
4. **"3,028 as generated there"** is the criterion's account of how the ceiling was drafted, not a value the test holds. The test holds the ceiling, 3,118. This job's hand-made right program counts 3,029: it keeps the section's heading and puts the line between two blank lines, which need not be how the generator writes it.

## Kept as they are

`tests/acceptance/3519/guide.test.ts`, `line.test.ts` and `drift.test.ts`, with their IDs (`#3519.a0dcc475`, `#3519.0b8cfc3f`, `#3519.f27efbd8`: the three other criteria read today as they did, their IDs recomputed from the live body), `tests/acceptance/3519/helpers.ts` and its fixture, are untouched and not redrafted. `tests/acceptance/3519-redraft-ceiling/` is untouched. No lane file here: the test builds nothing. No twin here: the wrong program the criterion names is the merge base, which the fixture holds.

## Run

```sh
source ~/.nvm/nvm.sh && nvm use 24          # Node 24
npm ci                                      # once
node node_modules/vitest/vitest.mjs run --root tests/acceptance/3519-redraft-before-kinds --no-file-parallelism \
  --cache=false --reporter=verbose
node node_modules/typescript/bin/tsc -p tests/acceptance/3519-redraft-before-kinds/tsconfig.json --noEmit
```

No `cargo`: the test reads the canvas skill, the fixture and `craft.json`.

## Runs

On macOS, Node v24.22.0, vitest 5.0.5, gpt-tokenizer 4.0.0, in the checkout at `4a488ee87`, on November 30, 2026 (load averages 26.72 / 32.91 / 32.44 after the run). The output is in `BASE-FAILURE.txt`.

| Run | Program | Expected | Result |
|---|---|---|---|
| the Vitest command above | the base `4a488ee87` | the test fails at its own assertion | fails, exit 1, at `none(wordsFailures(skill, CANVAS), …)`, 49 failures: the canvas skill holds all 48 texts, and its "text before the line that starts "## Kinds" is 4851 tokens by o200k_base (gpt-tokenizer 4.0.0), over the ceiling of 3118". No import error, no TypeError, no missing file |
| the `tsc` command above | the base | clean | exit 0 |
| by hand, in a throwaway test file deleted after: `failsNaming(wordsFailures(base, …), ['4851'], …)` on the fixture | the merge base | passes: a failure names 4851 | passes; 49 failures, the last naming 4851 |
| by hand, the same file: `wordsFailures` on the fixture with the body of its section "Craft checks (craft@1)" (lines 62 to 81) replaced by the craft line of `skills/deepbuild/SKILL.md` (51 tokens) | a right program made in memory | no failure | none: 3,029 tokens before Kinds (16,927 in all), no check's words |
| by hand, the same file: `wordsFailures` on the fixture with its Kinds heading renamed, and with a second line that starts `## Kinds` appended | a skill with no such line, and with two | each fails, saying how many | "has 0 lines that start "## Kinds", not one, so its text before that line can't be counted", and the same with 2 |

Not run by this job: the test on the change (the job never sees it), the rest of `tests/acceptance/3519/`, `tests/acceptance/3519-redraft-ceiling/`, any lane.
