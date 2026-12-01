# Acceptance tests for #1532: a spent plan window on Claude Code waits for its reset and resumes by itself

Written first, blind, by a job that never saw an implementation of #1532; none existed. The implementing agent doesn't
edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

## What was read

- Issue #1532 as GitHub held it on November 29, 2026 (last updated 2026-11-29T22:15:56Z): Scope, the eight acceptance
  criteria, Proof, Overlaps, Depends on. The criterion IDs below were computed from that body.
- `node scripts/design-section.mjs --issue 1532`: `docs/technical-design.md`, An ask, and your answer getting back
  (Tasks close themselves, A network you must reconnect is found by trying it, A spent window and an outage each wait
  as one task) and Plan usage, per account and per task. `AGENTS.md`, `CONTRIBUTING.md`, `GLOSSARY.md`,
  `docs/adr/0001-code-carries-no-comments.md`.
- The base commit `0f0029f3a` (origin/main), for where to enter and never for an expected value:
  `adapters/claude-code.facts.json` (`stop.cause`, `mapping`), `packages/hub/src/core.ts` (`stopRecords`, `test.clock`,
  the asks beat), `hub-control.ts` (`windows.report`, `session.page`, `inbox.read`), `session-state.ts`, `status.ts`
  (the row's flag), `answer-delivery.ts` (the waiter, the continue's routes), `hub-shared.ts`, `plant.ts`, `log-reads.ts`,
  `packages/runner/src/runner.ts` and `agents.ts` (an account's windows), `packages/asks/src/index.ts` and `stops.ts`,
  `crates/deep-hook/src/main.rs` (the status line's sender), `packages/conformance/src/fake-agent.ts` and `kit.ts`,
  `scripts/proof-runs.mjs`, `wait-ratchet.mjs`, `lanes.mjs`, and the suites `85`, `85/hub`, `1296`, `1340`, `1849`,
  `3229` and `1101` for conventions.

## Run

```sh
npm ci                              # once
npm run build --workspaces          # every test starts `deep hub run` from packages/cli/dist
cargo build --locked -p deep-hook   # a hub starts only with a built deep-hook under target/
NO_COLOR=1 node node_modules/vitest/vitest.mjs run tests/acceptance/1532 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/1532/tsconfig.json
```

Node 24.22, on macOS or Linux. No network, no model, no real `claude`, no sign-in. Each test starts a hub of its own on
a home under `/tmp/dh1532-*` (short, for the hub's socket), with `HOME` that folder, and removes it; the hub and the
stand-in agent processes are stopped by the PIDs they were started with. The whole suite ran in under a minute against
a throwaway right program (see Checked beyond the base), so no file is listed slow. `lane.json` runs the folder alone:
its files start hubs, which run deep-hook from this checkout's `target/`.

## Base result

At `0f0029f3a` the suite reads 13 failed, 3 passed, in about 30 s; `BASE-FAILURE.txt` holds the run. Every failure is
an assertion of this suite.

- **Nine tests of new behaviour** (AC1, AC2 twice, AC5 twice, AC6, AC7, AC8 twice) fail where the issue's Proof says:
  `one task opens, but there is no open task in your inbox`. The base reads the stop as `rate_limited` and continues it.
- **AC4** fails at `…'s page says the window is unknown`: the base's row says "a usage limit stopped it; the limit
  names no time it resets".
- **The three planted-hub tests** (AC1, AC3, AC5) fail at `the hub plants no wrong program <name>`: the base's
  `plant.ts` lists none of the three, so the hub refuses to start.
- **Three tests pass on the base**, because their criterion states behaviour that must not change ("as today"): AC3's
  `rate_limit` at 40%, `overloaded` at 100%, and `rate_limit` at 94%. Each fails on the planted hub `every-limit-spent`:
  the fourth AC3 test shows it inside the suite, and `twins.json` names that twin for the proof lane.

## What is real, and the fake agent

The hub (`deep hub run`), its socket, its record, the asks core inside it and the runner's window readings are real.
Nothing of ours is mocked.

- **The fake agent is a Claude Code stand-in** (`agent.ts`), as in `tests/acceptance/85/hub` and `3229`. The adapter
  kit's fake agent (`packages/conformance/src/fake-agent.ts`) is agent `fake` with facts of its own, and reaches no hub
  and no record, so it can't be "five Claude Code sessions": a Claude Code stop's cause comes from Claude Code's facts.
  The stand-in speaks what the hub sees of Claude Code: the hook lines deep-hook writes to the socket (`SessionStart`,
  `UserPromptSubmit`, `PreToolUse`, `PostToolUse`, `Stop`, and `StopFailure` with `error: rate_limit` or `overloaded`),
  the transcript entries Claude Code writes under `~/.claude/projects`, a process the hub binds the session to, the
  waiter (`session.wait`, as deep-hook's waiter calls it), and the status line.
- **A window reading goes the status line's route.** `Session.statusLineReports` writes the one line deep-hook's
  status line sender writes: `windows.report` with `agent: claude-code`, the account, Claude Code's `rate_limits`
  (`five_hour` and `seven_day`, each `used_percentage` and `resets_at` in Unix seconds) and the session the reading
  names, as the first line of a connection. The account is the one `~/.claude.json` names (`oauthAccount.accountUuid`),
  so every session of a world is on one account. Each session reports its own reading after its hooks have made it a
  session the hub verified, and before it stops. No test writes a window any other way.
- **Time is the hub's clock, moved.** The hub runs with `DEEP_HUB_TEST_CLOCK_STEPS=1` and `test.clock` steps it: 2 h,
  an hour early, 30 h. Every hook line and transcript entry is stamped on that clock, as deep-hook stamps them on the
  one clock a real machine has. No test waits for time to pass (`scripts/wait-ratchet.mjs`): `until` polls for an
  event, under a bound that only turns a hang into a failure.
- **Nothing happening is shown by a witness, not by a wait** (`hubReadEveryStop`). A fresh session stops on
  `overloaded` and its one automatic continue is awaited; then the inbox is read once. The continue shows the asks core
  read the stops at the hub's time now, and the inbox answers only once that pass is over, so what the record lacks
  then, the hub didn't do. This leans on what AC3 states: an `overloaded` stop is continued whatever the reading.
- **The FAIL** of AC6 lands by `test.verdict` (`DEEP_HUB_TEST_VERDICT=1`), as `tests/acceptance/85/hub` lands one: the
  `verdict.made` and `claim.sent_back` the gate would append, on a claim the session's earlier turn of work made.

## The surface

The suite reaches the hub only through what the base already has, and needs no new method, option, event kind or
field:

- `agent.stop`'s `cause` and `plan_resets` (ms), which the issue names; `session.continued` (`because`, `task`,
  `stop`); each event's `ts` and `verified`, read with `events.read`.
- `inbox.read`: the issue's "task" is the unblock ask the core raises for a stop's block (GLOSSARY: Unblock ask). Open
  means `kind: unblock` with `closed_at: null`.
- `session.page` and `rows.read {detail: true}`: **the session's page** is read as what the hub serves for it, the
  page's events and the session's row with its detail, every value with its key path (`pageLines`).
- `session.wait`, `windows.report`, `test.clock`, `test.verdict`.

What the implementation must add:

1. **The rule itself**, in the existing fields. A Claude Code stop whose payload error is `rate_limit`, on an account
   whose newest reading holds a window at or above 95% used with its reset still ahead, is recorded with
   `cause: plan_window_spent` and `plan_resets` that window's reset in ms (`resets_at` × 1000); with two such windows,
   the later reset. The suite sets no share in `config.json`, so 95 is the value with nothing set; it names no key.
2. **The page of a `rate_limit` stop with no reading says the window is unknown.** Some value on the page or the row
   holds the word `unknown` and names a plan window (`window`, `5 h`, `5-hour`, `five_hour`, `weekly`, `7 d`,
   `seven_day`, in the value or its key path), and none holds `plan_window_spent`, or says `spent` without `unknown`.
3. **Three planted wrong programs**, listed in `packages/hub/src/plant.ts` and selected with `DEEP_HUB_PLANT`, read
   through the hub's plant (`plantOf`'s value or `activePlant()`), never the environment directly. Unset, they change
   nothing.

   | Plant | The wrong program | Fails |
   |---|---|---|
   | `continues-before-reset` | the right hub in all but this: a stop it read as a spent window, whose task it opened, also gets the one automatic continue a rate limit gets | AC1, naming the session |
   | `resumes-at-five-hour-reset` | a spent window's stop takes the 5-hour reading's reset as its `plan_resets`, whichever window is spent | AC5, naming the 5-hour window |
   | `every-limit-spent` | a rule keyed on a reading being there: every stop Claude Code's facts read as `rate_limited` (`rate_limit` or `overloaded`), on an account with a window whose reset is ahead, is a spent window, whatever share it shows | AC3, at 40%, at 94% and on `overloaded` |

4. **The twin** `twins/every-limit-spent/lines.json`, for the proof lane: it makes `plantOf` and `activePlant` answer
   `every-limit-spent` when nothing is set. Its lines match `plant.ts` at the base; if the change rewrites those two
   lines, the twin is redrafted by this job, not edited.

## Criteria, tests and wrong programs

IDs are `criterionId` in `scripts/closed-sweep.mjs`, from the issue's body. Every title begins `AC<n> #1532.<id>`.

| AC | ID | File | Tests | Wrong program it fails on | On the base |
|---|---|---|---|---|---|
| AC1 | `#1532.c4b26fde` | `waits.test.ts` | five sessions wait for the reset; the planted hub | the base; `continues-before-reset` | FAIL: no open task; plant not listed |
| AC2 | `#1532.36eaa405` | `waits.test.ts` | the last reading at 97%; at 95% | the base | FAIL: no open task |
| AC3 | `#1532.c680810b` | `continues.test.ts` | `rate_limit` at 40%; `overloaded` at 100%; `rate_limit` at 94%; the planted hub | `every-limit-spent` (in the suite and as the twin) | PASS, three; plant not listed |
| AC4 | `#1532.f5312a0a` | `continues.test.ts` | no reading: stays `rate_limited`, page says unknown, never spent | the base | FAIL: the page doesn't say unknown |
| AC5 | `#1532.7fe3432c` | `weekly.test.ts` | weekly 100%, 5-hour 20%; the planted hub; both windows past the share | the base; `resumes-at-five-hour-reset` | FAIL: no open task; plant not listed |
| AC6 | `#1532.b318ffbe` | `held.test.ts` | the FAIL stays on the page and goes with the resume | the base | FAIL: no open task |
| AC7 | `#1532.ff762e0a` | `early.test.ts` | a reading at 30% an hour early closes the task | the base | FAIL: no open task |
| AC8 | `#1532.a68458db` | `again.test.ts` | a newer reading opens a new wait; no newer reading, no second resume | the base | FAIL: no open task |

## How each criterion is read

Every world's first reading resets 2 h on, on a whole second. "Within 60 s" is read on the record: the resume's
`session.continued` is stamped at or after the event and at most 60 s after it, on the hub's clock.

- **AC1.** Five sessions in five folders each report the 5-hour window at 100% and stop on `rate_limit`. One unblock
  ask is open; each stop is `plan_window_spent` with `plan_resets` the reading's reset. A minute before the reset, with
  the witness through, no session has a `session.continued` and the task is still open. At the reset each session has
  exactly one continue from its stop, `because: task_closed`, naming the task, and the task is closed. The planted hub
  must fail the same judgment with `session <id> was continued before the reset`, and that session must hold a continue.
- **AC2.** One session, the same judgment, with the reading at 97%. A second test puts it at 95%, the share the Scope
  drafts ("at or above 95%").
- **AC3.** A reading at 40%, and at 94%, with a `rate_limit` stop; a reading at 100% with an `overloaded` stop. Each
  stop stays `rate_limited`, gets exactly one `session.continued` with `because: transient` from that stop, and opens no
  task. The 94% test is the other side of the Scope's share.
- **AC4.** A world whose account never reported. The stop is `rate_limited` with no `plan_resets`, no task opens, and
  the page says the window is unknown and never spent (The surface, 2).
- **AC5.** Two sessions, the weekly window at 100% resetting 30 h on and the 5-hour window at 20% resetting 2 h on.
  One task. With the clock 60 s past the 5-hour reset and the witness through, no session was continued (the failure
  names the 5-hour window) and each stop's `plan_resets` is the weekly reset; at the weekly reset both resume within
  60 s. A third test has both windows past the share (5-hour 100%, weekly 96%): the Scope's "the later reset wins".
  The weekly reset is 30 h on so that it falls inside the 2-day deadline the world's drafted settings give an unblock ask.
- **AC6.** A session does a turn of work that makes a claim, then stops on `rate_limit` at 100%. Its waiter runs. A
  journey FAIL lands on the claim. Then, and again a minute before the reset, each time with the witness through: the
  waiter has not been woken, the session has no continue, the task is open, and the page holds the FAIL's
  `verdict.made`. At the reset the session resumes within 60 s, its waiter is woken at or after the reset, and the
  wake's text carries the FAIL: the verdict's or the claim's ID, the finding's opening words, or `FAIL` with `journey`.
- **AC7.** Two sessions stopped at 100%. An hour before the reset a third session, one you work in by hand, reports
  the 5-hour window at 30% with a reset 5 h later than the recorded one. Both stopped sessions resume within 60 s of
  that report, each from its stop because the task closed, and the task is closed.
- **AC8.** A session waits and resumes at the reset through its waiter, and starts the turn the wake starts. First
  test: its status line then reports the 5-hour window at 100% with a reset 5 h later, and it stops on `rate_limit`
  again. A new task opens, another than the first; the stop's `plan_resets` is the later reset; a minute before it the
  session's only continue is still the first resume; at the later reset it resumes once more. Second test: it stops
  again with no newer reading, so the newest still names the reset that has passed. Its only resume is the first, and
  the second stop doesn't carry that reset as `plan_resets`.

## Where the issue and the design leave a choice, and what these tests chose

1. **"Through the fake agent."** The kit's fake agent can't be a Claude Code session on a real record (What is real).
   The fake agent here is the suite's Claude Code stand-in.
2. **"Its page."** The design says a stopped session keeps "its cause on its row" and a held FAIL waits "on its row";
   the issue says "its page". The hub's `session.page` serves the page's events, and the row is `rows.read`'s. The
   tests read both as the page.
3. **"The window is unknown, never spent"** (AC4) is read as words and codes on that page (The surface, 2). The Scope
   line that a session stopped by a spent window "says on its page which window stopped it and when that window
   resets" has no criterion, so no test holds a wording to it; AC5's failure names the window from the reading.
4. **AC8's reading at the second stop.** The criterion says the session "opens a new wait", which under the Scope's
   rule needs a window past the share with its reset still ahead, yet "the same reset" has just passed. The first
   test supplies a newer reading (the 5-hour window at 100% again, resetting 5 h later). The second supplies none and
   holds only the criterion's second half, no second resume for the reset that has passed; what the second stop then
   gets (today's one automatic continue, or #1536's wait) is left open.
5. **AC3's `overloaded` at 100% and the reserve.** Plan usage's "Turns DeepBuild causes" says an automatic continue
   waits while the account's window is at your reserve, from R2; a window 100% used is at any reserve. The criterion
   says this stop gets its continue "as today", and the base gives it. The tests follow the criterion, and the witness
   leans on it.
6. **Tests beyond a criterion's own numbers.** 95% and 94% (the Scope's "at or above 95%"), two windows past the
   share (the Scope's "the later reset wins"), and AC8's second test (the Scope's "with its reset still ahead") are
   tagged with the criterion they sharpen. Each killed a mutant of the throwaway right program (below).
7. **"Task."** The issue and the design call the thing in your inbox a task; GLOSSARY.md names it an unblock ask. The
   titles and failure messages keep the issue's word; the helper that reads it is `openUnblockAsks`.
8. **AC6's "no turn starts before the reset".** On the base a FAIL landed by `test.verdict` starts no turn in an idle
   session whether or not its stop holds turns: it waits for the next prompt or the resume. So this half is held
   against a hub that continues the stop (the base) and one that wakes the session as the FAIL lands, and the half
   "goes with the resume" against one that resumes without it. A hub that drops only the hold on a promised wake-up
   or a sibling notice isn't caught here; the criterion names neither.

## Not covered

- The words of Claude Code's facts ("never plan_window_spent" replaced), their conformance case, and the recorded live
  limit stop for the corpus: the Proof gives them to the change, and none is a criterion.
- The drafted share as a setting: no test sets one, since the issue names no key.
- A hub restart during the wait, a second account or config home, Codex, and the per-model weekly windows the Agent
  SDK reports.
- #1536's wait, which the Overlaps note reconciles with whichever lands second.

## Checked beyond the base

Not kept in the suite: the base tree was copied outside the clone and its built hub patched in place with a throwaway
right program (about 30 lines: the rule in `stopRecords`, an early close in the asks core, one reading, the three
plants). Against it all 16 tests passed in under a minute, each file in about 15 s or less, and each planted hub
failed its own test. Six mutants of it each failed the test that should catch it: the earlier reset wins (the
two-window test), a share of 96 (the 95% test), a share of 94 (the 94% test), a passed reset still counts (AC8's second
test, by a real second resume), no early close (AC7), and the FAIL left out of the resume (AC6). One survived: a hub
whose spent-window stop holds no turns still passes AC6, for the reason point 8 above gives. The clone holds only this
folder's new files.

## Files

- `world.ts`: the hub on its temporary home, the bounded wait, the socket's lines, the control connection, the clock,
  the record, the inbox and the page.
- `agent.ts`: the Claude Code stand-in.
- `judge.ts`: the witness and the judgments the files share.
- `waits.test.ts` (AC1, AC2), `continues.test.ts` (AC3, AC4), `weekly.test.ts` (AC5), `held.test.ts` (AC6),
  `early.test.ts` (AC7), `again.test.ts` (AC8): 16 tests.
- `twins.json`, `twins/every-limit-spent/lines.json`: AC3's planted twin for the proof lane.
- `lane.json`, `tsconfig.json`, `BASE-FAILURE.txt`.
