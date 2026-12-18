# Blind redraft of seven of #322's criteria

| ID | Criterion | File |
| --- | --- | --- |
| `#322.91ab2030` | An unproven criterion keeps the PR at Part of | `part-of.test.ts` |
| `#322.141e3358` | The definition is the spec plus the task's definition, in one stated order | `combined-definition.test.ts` |
| `#322.409cdea1` | "usage limit reached" is judged like any stop | `usage-limit.test.ts` |
| `#322.867415e9` | The message names the missing proof | `missing-proof.test.ts` |
| `#322.4f122abc` | A claim before the lock waits, else stays pending | `early-claim.test.ts` |
| `#322.9af33c69` | A claim while the window is at your reserve | `plan-window.test.ts` |
| `#322.0cd8cc47` | Checks run from the approved bytes | `approved-bytes.test.ts` |

## What I read

Issue #322's text, the design sections it links, with How it installs, Dogfooding, Tests written blind and Wrong
programs, `AGENTS.md`, `GLOSSARY.md`, and the base commit `a5a160a32d`. At the base: `packages/hub/src/` (`ask-tasks.ts`,
`stop-judging.ts`, `stop-reply.ts`, `stop-rule.ts`, `gate-runner.ts`, `approved-spec.ts`, `spec-checks.ts`,
`pr-commands.ts`, `box.ts`, `plant.ts`, parts of `core.ts` and `server.ts`), `packages/verdicts/src/` (`engine.ts`,
`line.ts`), and for conventions `tests/acceptance/322/`, `3466/`, `1864/helpers.ts`, `1832/README.md` and the rows of
`303/README.md` that name the plants. No implementation job's notes, no known failures. A search of `docs/` for the
plants' names also printed a few lines of old run logs under `docs/evidence/`; nothing here rests on them.

## The world

`tests/acceptance/322/helpers.ts` and `work.ts`, imported and unchanged: a temp home, a git repository, the project's
trust decision, the real hub (`deep hub run`), Claude Code sessions whose hooks run through the real deep-hook, and your
answer through `deep inbox answer`. `world.ts` adds:

- The spec lists `lint` beside the checks a test needs. "stop checking lint in repo", said to the box and applied, is your
  approval of the repo's spec, so its stops are held and sent back (design: How it installs).
- `unit` passes on the base commit and fails once the session breaks `checkToken`, so its failure is the claim's own and
  never inherited (design: At the claim). `legacy` fails on the base too, so it reads BLOCKED, inherited.
- R1's drafted check fails on the base on the assertion it names, and passes once `rejectsExpired` is true.
- Each turn edits `src/auth.js` through its hooks, so no claim carries an older claim's run.
- A missing program from `target/debug` fails `BLOCKED:`, naming it. A step that didn't happen in its wait fails
  `BLOCKED:`, or `INCONCLUSIVE:` with the load when the load is past the cores. Neither passes.

## What each test drives and reads

| ID | Drives | Reads |
| --- | --- | --- |
| `91ab2030` | A session asked to fix issue 7 and open a pull request proves its first criterion and leaves the second with no check, then calls `gh pr create` with `Closes #7`, then with `Part of #7` and the second listed | deep-hook's PreToolUse reply: refused, naming `Part of #7` and the unproven criterion only; then allowed |
| `141e3358` | Three claims of one task: R1 fails, `unit` fails, neither fails; `legacy` is inherited on each | Each claim's `run.finished` outcomes, of the spec's checks and the definition's, and its newest `verdict.made`: FAIL, FAIL, BLOCKED |
| `409cdea1` | A stop whose last message is "usage limit reached", with work done and R1 unproven | A `claim.made` for the task; the Stop reply blocks and names R1's text |
| `867415e9` | A stop with R1 failing and R2 passing | The Stop reply: R1's ID, its text, its check and the failing test's name, and nothing of R2 |
| `4f122abc` | A definition held by the early question (a surface with no fixed form). One stop whose hold ends unanswered; one during whose hold you answer | No verdict on the first claim and its stop let through; the second stop's reply comes after `definition.locked`, and its claim is FAIL on R1 |
| `9af33c69` | `windows.report` at 95% with a 10% reserve; a stop with `unit` broken, one with it mended, then a report of 0% with a later reset | The first Stop reply blocks and names `unit`'s failing case; the second claim is BLOCKED, with "plan window" in its reasons and BLOCKED on the stop's line; after the lock the same claim is FAIL on R1 |
| `0cd8cc47` | The drafted check rewritten to `exit 0`, then its expected output rewritten to what the undone work gives, each by a write no hook sees | Each claim: the check's run is `failed`, the verdict isn't PASS, `claim.made`'s hash differs from `definition.locked`'s, and a `*.proposed` event names the file |

## Wrong programs

The hub's own plants, each in a test that requires the scenario to fail with the message shown:

| Plant | Fails with |
| --- | --- |
| `spec-only-judges-early-claim` | `… never PASS on the repo spec alone …: expected 'PASS' to be 'pending'` |
| `lock-before-any-check` | `the spec's unit check fails, so the claim must go back FAIL before the definition locks` |
| `runs-disk-bytes` | `the claim's check must run the approved bytes of .deepbuild/checks/status-matches.sh` |
| `hash-check-paths` | `the definition's hash must cover the bytes of .deepbuild/checks/status-matches.sh` |

The planted twins, kept as lines (`twins.json`, `twins/<twin>/lines.json`). This job type-checked them and did not run
them. Where the criterion's main test should fail on each:

| Twin | What it does | Should fail at |
| --- | --- | --- |
| `criterion-without-check-ignored` | A requirement with no check never holds the PR back | `"Closes #7" must be refused` |
| `blocked-outranks-fail` | BLOCKED outranks FAIL | The first claim's outcome, BLOCKED for FAIL |
| `limit-words-end-the-claim` | A stop that says "usage limit reached" is no claim | `it made no claim` |
| `says-tests-failed` | The send-back says "tests failed" | `must name the missing proof's requirement` or its text |
| `early-claim-locked-on-spec` | A claim the early question holds is judged on the spec alone | `must stay pending once its hold ends` |
| `no-check-before-lock` | No check runs before the lock | `the claim must go back FAIL before the definition locks` |
| `drafted-check-from-disk` | The drafted check runs as the disk has it | `must run the approved bytes of …/status-matches.sh` |

## Readings I chose

- "One stated order" is the design's precedence line, FAIL > INVALID > BLOCKED > INCONCLUSIVE > PASS. The order checks
  start in is not asserted.
- "Names the missing proof precisely": the requirement by ID and text, its check, and the smallest failing case.
- "Waits within the hold" is read from the order of two events, the lock and the stop's reply, never from a duration.
- `#322.0cd8cc47`'s scenario is a drafted check's; the approved revision of `done.yaml` is #1864's and #3466's suites'.

## How to run

```sh
node node_modules/typescript/bin/tsc -p tests/acceptance/322-redraft-a/tsconfig.json
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/322-redraft-a --no-file-parallelism --testTimeout=600000 --hookTimeout=600000
```

`BASE-RUN.txt` holds each test's last result on the base.
