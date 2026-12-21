# #5167 runs

Apple Silicon Mac, 18 cores, 2026-12-20 and 21 (PST). Every run was granted by `scripts/throttle.mjs test`. Base is main `ee0024e7c9`; main was merged at `d729ce96b4`. Home and temp folders are written `~` and `<tmp>`.

## The blind suite, `tests/acceptance/5167/`

| Run | Load | AC1 `9a4f858e` | AC2 `5a57c22f` | AC3 `c98bad8a` | AC4 `be7b7e57` | AC5 `aca5b6d3` |
| --- | --- | --- | --- | --- | --- | --- |
| Base | 54 | not run | not run | not run | not run | not run |
| Change, first draft of the suite | 35 to 40 | the real hub passed; the planted world stalled on a refused push | BLOCKED: the precondition took `run.kept` and `run.cleaned` for check results | PASS | BLOCKED: `deep-js-list` wasn't built, and attempt 2 ended on attempt 1's verdict | INCONCLUSIVE |
| Change with the settle fix, redrafted suite | 36 to 38 | PASS | PASS | PASS | PASS | real hub under 20 ms; planted hub 59 ms, INCONCLUSIVE for load |
| On merged main | 22 to 36 | PASS | PASS | PASS | PASS | real hub under 20 ms; planted hub 55 ms, INCONCLUSIVE for load |

Each PASS judges the real hub and then its planted wrong hub, which must fail naming the approach: `dead-end-drops-evidence-handles` (AC1), `dead-end-note-to-wiki` (AC2), `dead-end-approach-as-fact` (AC3), `dead-end-kept-after-pass` (AC4). The base run reached no assertion (`BASE-FAILURE.txt`), so the plants are what these tests are seen to fail on.

AC5's own reading, taken beside the suite on merged main: one entry with 20 verdict lines written 5 ms after the attempt ended, at a load of 33 on 18 cores. `budgetStatus` scores a slow reading as INCONCLUSIVE at a load of 18 or more, so the planted hub can't read FAIL there.

After the heading's wording was corrected (below), `entry.test.ts` and `corrected.test.ts` ran again at a load of 13: AC1, AC3 and AC4 PASS.

## The Proof's run, `record.json`

One world, three attempts on issue #100 with R1 and R2. `dead-ends.png` (on `refs/evidence/5167`) is drawn from it.

1. Attempt 1 tries an approach and R1 is FAIL: one entry, with R1's line and its evidence handle. Attempt 2's brief holds it.
2. Attempt 2 tries the same approach: R1 is PASS and R2 is FAIL. The first entry is marked wrong, citing that verdict, and its wiki claim is superseded; a second entry names R2. Attempt 3's brief lists the second and not the first.
3. Attempt 3 only says it renamed a file: its entry names no check result, stays a note and is on no wiki page.

The same run before the settle fix ended attempt 2 two seconds after it started on attempt 1's verdict, wrote its entry with no verdict line, and marked nothing wrong.

## A landing your Send back reverts, `reverted.json`

No criterion covers it, and the issue's scope names it. In #1345's world a change lands with your call open and you answer Send back: main reads as before the change, attempt 1 leaves one entry naming R2 FAIL (your answer, with no check run, so a note), and attempt 2 starts with it in its brief.

| Run | Load | Result |
| --- | --- | --- |
| 1, beside the Proof's world | 30 | INCONCLUSIVE: hung until its 60-minute limit and left no output |
| 2, alone, with a progress log | 24 | PASS in 54 s |
| 3 to 6, four rounds, started beside the Proof's world | 13 | PASS, 53 to 54 s each |

The hang wasn't reproduced and its cause isn't known. The logged runs show no loop in the hub's writes. The world's `deep()` helper waits for its child's pipes to close with no limit of its own, so the harness can hang there; that is a possibility, not a finding.

These runs also showed the brief's heading saying "ended without landing" for an attempt that landed and was reverted; it now names both.

## Beside the change

- `packages/contracts/test`: 93 of 93 on merged main. Its first run, at a load of 35 to 42, hit two time limits (5 s and 10 s).
- `tests/acceptance/1332`: `replaced.test.ts` and `breaker.test.ts` PASS with the settle fix, before main was merged; main changed nothing in the hub.
- `comment-ratchet`, `public-text`, `glossary-lint`, `bounded-wait-lint`, `alone-lint`: PASS. `repo-rules`: every rule PASS but `physics-build`, BLOCKED because `target/debug/deep-physics` isn't built in this checkout; it names no file of this change.
- Not run: the rest of the suites that drive `Work.settle` (#1331, #1335, #1345, #1347).
