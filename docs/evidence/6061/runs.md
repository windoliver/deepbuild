# #6061 runs

Apple Silicon Mac, 2026-12-18 (PST). Every run was granted by `scripts/throttle.mjs test`. Base is main `2f549b7ecb`; the change is `f266654e03`. Temp folders are written `<tmp>`.

## The blind suite, `tests/acceptance/6061/`

| Run | When, load | `#6061.b21e3c49` (shows the command) | `#6061.3f0b45d6` (one attempt, at most one ask) |
| --- | --- | --- | --- |
| Base | 15:54, 292 to 449 | FAIL at the `deep work show` row: `"waits_on":"you","why":"3 attempts were replaced"` | FAIL at `the run starts one attempt on #100`: expected 3 to be 1 |
| Change | 17:41, 53 | PASS | FAIL at `the run raises at most one ask besides its approval`: expected 2 to be at most 1 |
| Twin `reason-names-no-command` over the change | 21:54, 18 | FAIL at the row: `waits_on` is the unblock ask, which says `build it first` | FAIL at the ask count (as on the change) |
| Twin `missing-owned-by-agent` over the change | 21:55, 17 | FAIL at the row: `"waits_on":"you","why":"3 attempts were replaced"` | FAIL at `the run starts one attempt on #100`: expected 3 to be 1 |

On the change, the second test passes its first two assertions: #101 lands, and #100 has one attempt. Its third assertion counts every `ask.created` besides the approval, and the record holds two:

1. The run's unblock ask: `PR #1 for #100 is held, and only you can clear it: .deepbuild/checks/i100.sh is missing no deep-js-list is built under <tmp>/dh1332-…/code/target; run cargo build -p deep-js-list first. Can you provide it?`
2. The hub doctor's task `DeepBuild can't check Codex's work: its entries there changed or can't run.` (`packages/hub/src/doctor.ts`, `codex.hooks`, `not_set_up`).

The doctor raises the second in any hub this world starts: #1332's world puts a played `codex` first on the login PATH and writes Codex's `hooks.json` itself, so setup never recorded Codex's entries in the hub's root (`installedCodex` is false). #1332's own tests count only the asks that name their issue. A probe on the base at 23:41 (load 10) opened #1332's world with one issue and started no run: within 3.3 s its record held one `ask.created`, this doctor task, and no other. The test is disputed and goes to blind redrafts (design: Dogfooding); see below.

## The two blind redrafts, `tests/acceptance/6061-redraft-a/` and `6061-redraft-b/`

Each is a fresh run of the blind job with the first draft's brief, its folders renamed, in an export of the base with no first draft in it; neither was told of the dispute. Both fail on the base at their criteria's assertions (each folder's `BASE-RUN.txt`).

| Run | When, load | `#6061.b21e3c49` | `#6061.3f0b45d6` |
| --- | --- | --- | --- |
| Redraft a on the change | 22:30, 26 | PASS | FAIL at `at most one ask besides the approval`: the doctor's Codex task and the run's unblock ask |
| Redraft b on the change | 22:55, 19 | PASS | FAIL at `at most one ask besides the run's approval`: the same two asks |
| Redraft a, twin `missing-helper-names-no-command` | 22:56, 18 | FAIL at `#100's newest work.state names the command` | FAIL at the ask count |
| Redraft a, twin `missing-run-owned-by-agent` | 22:56, 17 | FAIL at the newest `work.state` | FAIL at `the run starts one attempt on #100`: expected 3 to be 1 |
| Redraft b, twin `lister-message-names-no-command` | 22:56, 16 | FAIL at `deep work show's row for #100 names what to build` | FAIL at the ask count |
| Redraft b, twin `missing-lister-given-to-agent` | 22:57, 14 | FAIL at the row | FAIL at `one attempt on #100`: expected 3 to be 1 |

All three drafts agree. On the change, `#6061.b21e3c49` passes. `#6061.3f0b45d6` holds one attempt on #100 and one ask about it, naming `cargo build -p deep-js-list`; it fails only because each draft counts the doctor's Codex task, which the world raises. Under Dogfooding, redrafts that also fail on the work bring the test to the owner once, and it stands until the owner answers.

## The implementer's test, `tests/acceptance/6061-did-it/`

| Run | When, load | Result |
| --- | --- | --- |
| Change | 21:36, 49 | PASS in 44 s: after `deep inbox answer <ask> done`, #100's merge is judged again and lands, and #100 has one attempt |
| Mutant: the change with its "done" branch in `work.ts` taken out | 21:55, 17 to 30 | FAIL after 20 minutes: `#100 lands once you answer "I did it": its newest work.state is {"word":"needs you","waits_on":"you","why":"3 attempts were replaced"}` |

## Beside the change

- `tests/acceptance/1331/budget.test.ts` (a change held FAIL, INCONCLUSIVE or BLOCKED names its outcome): PASS on the change, 46 s.
- `tests/acceptance/4415/only-window.test.ts`: PASS on the change.
- `comment-ratchet`, `ask-sources-guard`, `public-text`, `wait-ratchet`, `size-ratchet`, `doc-ceilings`, `adr-paths`, `alone-lint`: PASS. `repo-rules`: every rule PASS but `physics-build`, BLOCKED because `target/debug/deep-physics` isn't built in this checkout; it names no file of this change.

## The owner's call, and the amended drafts

On Dec 18 the owner approved the proposed amendment: in each draft's ask count, the hub doctor's own tasks (`ask.created` whose `proves` starts with `doctor `, as every task `doctor-tasks.ts` raises does) are left out. It is one line in each of `6061/held.test.ts`, `6061-redraft-a/held-on-a-missing-lister.test.ts` and `6061-redraft-b/held-for-the-host.test.ts`; `node scripts/proof.mjs guard` passes each "for review at merge".

| Run | When, load | `#6061.b21e3c49` | `#6061.3f0b45d6` |
| --- | --- | --- | --- |
| First draft on the change | Dec 19 00:22, 15 | PASS | PASS |
| Redraft a on the change | 00:22, 18 | PASS | PASS |
| Redraft b on the change | 00:23, 22 | PASS | PASS |

The amendment reaches only the ask-count assertion. Every twin above fails at an earlier assertion (the command, or one attempt), so those runs stand.
