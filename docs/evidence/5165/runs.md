# #5165 runs

Apple Silicon Mac, 18 cores, 2026-12-22 (PST). `scripts/throttle.mjs test` granted every hub, suite and mutant run but one, listed at the end. Base is main `658b8cd641`. Home and temp folders are written `~` and `<tmp>`.

## The blind suite, `tests/acceptance/5165/`

| Run | Load | AC1 `a26fe9a5` | AC2 `b2a43c02` | AC3 `d9c475fe` | AC4 `7afda647` | AC5 `082ca8f0` | AC6 `7a80a76a` |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Base | - | not run | not run | not run | not run | not run | not run |
| Change, `88cc0fad3f` | 37 to 39 | PASS in 32 s | PASS in 99 s | PASS in 66 s | PASS in 31 s | PASS in 37 s | PASS in 75 s |

The suite ran once, and every file passed. `0c7bfe28e0` came after it and changes no behavior: a turn of the comparison now returns its promise, so a test can wait for it. `program.test.ts` passed again on that build, at a load of 28. Each PASS judges the real hub and then its planted wrong hub, which must fail naming the fault: `difference-keeps-unreproduced` (AC1), `difference-adds-unapproved` (AC2), `difference-proposed-again` (AC3), `difference-reads-transcript` (AC4), `difference-ask-each` (AC5), `difference-compares-by-model` (AC6).

A second run, on the merge with main `95bdb5fb4b` and after the fixes for main's two tests below, is INCONCLUSIVE. Three files ran side by side, though the suite's `lane.json` says it runs alone. The hub acknowledged one push of `kept.test.ts` later than `deep-hook`'s 20 ms, so the push was refused, and the played agent never retries. I stopped the run after 12 minutes, so it printed no result for any file. The results above are from before those fixes.

The suite wasn't run on the base: `deep work` has no words for a reference there, so every test would stop at its first command. The planted hubs are what these tests are seen to fail on.

## The Proof's record, `record.json`

The suite's own `proof:` lines, each under its test. A test's first entries are the real hub's and its last ones the planted hub's.

| The issue asks for | Where |
| --- | --- |
| The approval naming the reference | `the approval`: the reference's kind, its handle, and the question you answer, which names the command and the reference |
| The job's inputs | `inputs.test.ts`, `the recorded jobs`: `result` with the commit and `reference` with the handle, and nothing else. The planted hub's pass was refused: "a difference job reads only the result and the reference, not transcript session:05a6fde6…" |
| Each candidate's two runs | `the pass of …`: `result` and `reference` on each proposed or dropped row |
| The dropped candidate with its reason | `program.test.ts`: `Hello World`, "its check passes on both" |
| The proposal ask's rows | `ask` and `row` on each proposed row. `ten.test.ts` has rows 1 to 10 of one ask |
| The saved decision | `kept.test.ts`, `the saved decision`: `keep`, for the repo, and the ask you answered |

## The budget

| Reading | Load on 18 cores | 1,000 requests |
| --- | --- | --- |
| `thousand.test.ts`, the comparison's `run.started` to `run.finished` on the real hub | 37 | 19.3 s |
| `benchmarks/differences.mjs differences-1000`, one process | 62 | 16.2 s, 65 MB peak |

The limit is 60 s. The base compares no result with a reference, so it has no reading to set beside these. The comparison starts no job and calls no model; the planted hub that asks a model fails AC6.

## Tests beside the change

| Test | Result |
| --- | --- |
| `packages/hub/test/`: `differences`, `goal-evidence`, `goal-tasks`, `reference`, `push-before-first-hook`; `packages/asks/test/rows` (all new) | PASS |
| `packages/contracts/test`, `packages/asks/test/asks`, `packages/runner/test/runner`, `packages/hub/test/floor`, `packages/hub/test/inbox-pages` | PASS |
| `packages/hub/test/work-show-race` | failed on the push below, then PASS with its fix |
| `packages/hub/test/transcript-path`, `tests/acceptance/2120/restart-link` | failed here and on the base, then PASS with the fixes of the next section |

## Two tests that failed on main

Both failed on this Mac, on the base as here. Both pass now, unchanged.

| Test | Why it failed | The fix |
| --- | --- | --- |
| `packages/hub/test/transcript-path`, 2 of 3 | With `codex` on your PATH, the hub's start asked about Codex's hooks, even where setup had never run. The test reads the hub's first ask | Codex's items wait for setup, as Claude Code's have since #5230 |
| `tests/acceptance/2120/restart-link`, "BLOCKED: the first hook of session … in the new hub's record: timed out after 30000 ms" | The first hook after a hub's start waited 250 to 330 ms for the scrubber to start, and `deep-hook` waits 20. In an agent's sandbox the spool can't be written, so that hook was lost | That hook has no text to scrub, so it is answered first and the scrubber starts behind it. And the hub records a request it read from a `deep-hook` that hung up, where no spooled copy comes within a second |

| Run | Load | Result |
| --- | --- | --- |
| `transcript-path` and `restart-link`, on the merge with main `95bdb5fb4b` | 23 to 66 | PASS, once each |
| The new tests in `doctor-left`, `parsers` and `replay`, and `push-before-first-hook`, on the same build | 23 to 66 | PASS |
| `claim-replay`, `late-stamp`, `prompt-start-replay`, `rules-told-again` | 29 | PASS |
| `agent-after-setup` | 69 to 80 | PASS |
| `scrub-stuck`, `scrub-prefix`, `scrub-rewind`, `evidence-unbuilt` | 133 to 139 | PASS |
| `tests/acceptance/2677/start-footprint` | 100 | PASS. A first version, which started the scrubber with the hub, failed it: 88 MB, and the limit is 82 |

Three tests beside these fixes didn't pass:

- `late-failures-hub` fails, on the base too and at the same line, at loads of 24 to 43: the ask that should follow a check's second failure doesn't come within the test's 60 s.
- `startup-memory`, 1 of 12, fails at loads of 80 to 139. The second `deep hub status` after a start gets no answer within its 2 seconds. It is the same with the scrubber fix switched off.
- `replay-sync` is INCONCLUSIVE. It ran out of its 240 s at a load of 100. Two traced runs, at loads of 84 and 105, then missed the moment it needs. The hub wrote its evidence within 0.1 s, and macOS told the test's folder watcher 40 and 44 s later. One of the two ran with the scrubber fix switched off.

## The push that waited for a person

A work run's session pushed before the hub had recorded `start.session`, so the gate found no request that names a push and raised an ask. It is main's defect. The times below are from one test hub, at a load of 42 to 57 on 18 cores. The same order came up in all five test hubs of that round, and in the record of one hub that another worktree had run on main's code the day before.

| Log position | Written | Event |
| --- | --- | --- |
| 22 | 11:28:02.075 | `work.state`: `working`, attempt 1 started |
| 23 | 11:28:02.589 | `ask.created`: Run `git …`? It pushes, and no request in this thread names that. |
| 26 | 11:28:02.619 | `start.session`: the run gets its session |
| 48 | 11:28:03.876 | `work.state`: `needs you`, its attempt gave up its slot |

`push-before-first-hook.test.ts` fails on a hub without the fix and passes with it. `work-show-race.test.ts` then passed. In between, one of its runs hung. The hub hadn't acknowledged the push's hook within the 20 ms that `deep-hook` gives it, at a load of 50 to 77, so the push was refused with "Retry it once the hub answers", and the played agent never retries. That is how main works. The rerun started its tests 25 s apart.

## Mutants

Each one breaks the change in one place, and its test must fail. All 28 did.

| Test | Broken on purpose, one at a time |
| --- | --- |
| `reference.test.ts` | a reference on another runtime is accepted |
| `goal-evidence.test.ts` | the bytes of the reference and of the approved checks are pruned; the bytes of the proposed checks are pruned |
| `rows.test.ts` | the rows you name are ignored |
| `differences.test.ts` | a cut leaves half a character; a check shows a secret; a run doesn't wait for another run's rows; two runs compare one program at once; a difference that is another run's open task is proposed; only the last pass counts after you undo a default; an answer waits for the job; a landed task is taken over; one approved check files two tasks; a main that couldn't be read counts as red; a stopped run compares; a failed comparison stays failed; a failed comparison is tried again at once; requests past the limit are forgotten; dropped requests are tried again |
| `push-before-first-hook.test.ts` | a session is named twice |
| `goal-tasks.test.ts` | a task whose check already passes on main never closes |
| `doctor-left.test.ts` | Codex's items don't wait for setup |
| `parsers.test.ts` | a hook with no text waits for the scrubber; the scrubber doesn't start behind the first hook; its helper process waits for the first text |
| `replay.test.ts` | a request whose `deep-hook` hung up is dropped; it isn't marked late; it is recorded again after its spooled copy |

"Tried again at once" first got through: the test waited 100 ms for nothing to happen, and a loaded Mac needs longer than that to start a comparison. The tests now wait for the hub's turn to end instead. The ten mutants those tests catch ran again after that, on `0c7bfe28e0`.

## Whole runs outside the suite

Throwaway tests on real hubs, one passing run each. They aren't in this change.

- A recording of 1,000 requests with 31 differences, at a load of 31: compared in 18.5 s, the first 20 asked as one ask. Rows answered `keep` and `deny` didn't come back, and the rows left out did, in the next ask.
- A second implementation on a branch, a `python3` reference refused with its reason, and two scopes that name no reference refused with the form.
- A workspace with no forge: two approved differences, one fixed by its task. The other's check then passed on main, so its task closed with no attempt, and the next comparison was clean.

## Not run, or run out of turn

- The blind suite on the base, for the reason above.
- The whole of `affected.mjs`, and the other suites that drive work runs (#1331, #1335, #1345, #1347).
- One bare `vitest` run of `reference.test.ts` had no grant: 01:35:56, 1.4 CPU-seconds. Some small in-process try-outs had none either. No result here rests on them.
- The checks took longer than the hour AGENTS.md allows. Most of it was the wait for a test slot.
