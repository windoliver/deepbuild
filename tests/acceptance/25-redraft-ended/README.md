# Blind redraft of #25 AC7 (`#25.3010b97e`)

A fresh blind draft (design, Dogfooding) of the test for one criterion of issue #25. It stands in for
`../25/fallbacks/ended.test.ts`. It was written from the criterion and the design, not copied from that file.

> AC7 `#25.3010b97e`: "An answer to a session that has ended reaches only the same thread at SessionStart (a resume,
> or the thread joined across `/clear` and `/compact`); otherwise it waits on its task's line and in its decision, and
> the next session that works the task reads it, while a new session on other work in the same worktree gets nothing"

## What it read

- Issue #25's body only, no comments.
- `AGENTS.md`, and these parts of `docs/technical-design.md`: An ask, and your answer getting back (all of it); What
  each agent gives us (the Claude Code row and what follows); Hooks are evidence, not a state machine (Threads, not
  IDs, above all); How we know version 0 works; Dogfooding.
- At base `785be3a0f5`: `tests/acceptance/25/fallbacks/` (`helpers.ts`, `fixtures/claude.mjs`, `README.md`,
  `ended.test.ts` as part of the base) and `tests/acceptance/25-redraft-3289/` for the layout;
  `adapters/claude-code.facts.json` through the helpers; `packages/hub/src/plant.ts`, `scripts/lanes-lists.mjs`
  (`LANE_FILE`), `scripts/proof-runs.mjs` (`atAssertion`, `twinOverlay`, `wrongProgram`), `scripts/proof-guard.mjs`
  (`laneFileProblem`), `scripts/comment-ratchet.mjs` and `scripts/wait-ratchet.mjs`.
- To place the twins, the hub code they edit: `core.ts` (`startReply`, where the two `ended-answer-*` plants act),
  `answers.ts` (`waitingFor`, `waitsOnTask`), `mcp-operations.ts` (`deep_claim`'s delivery of a task's answers),
  `session-state.ts` (`threadOf`, the `session.gone` reading) and, in `packages/asks/src`, how an answer is saved as a
  decision (`decision.created`) and when an ask is closed unanswerable.

## The surface under test

All of it is the base's, reached through `../25/fallbacks/helpers.ts`:

- the hub as `deep hub run` with `HOME` a temporary home, its socket, and `events.read`;
- `deep setup`, which writes DeepBuild's entries into the stand-in's user settings, and deep-hook as they run it;
- `deep mcp` through the stand-in: `deep_ask` (a choice; it ends "still waiting" at once under `NO_ASK_WAIT`) and
  `deep_claim` with `task_ref`;
- `deep inbox answer <ask> <option>`: your answer;
- the Claude Code stand-in `../25/fallbacks/fixtures/claude.mjs`: one process is one Claude Code process; `/clear` is
  SessionEnd `reason: clear` then SessionStart `source: clear` with a new ID in the same process; `/compact` is
  SessionStart `source: compact` with a new ID in the same process; a resume is a new process run as
  `claude --resume <id>` whose SessionStart has `source: resume` and the same ID.

What the words of the criterion are read as:

- **Has ended**: the session asked, its `deep_ask` ended still waiting, you pressed Esc (no Stop, so no hold and no
  waiter), and it ended with SessionEnd. Your answer is given after that.
- **Reaches / reads / gets**: what DeepBuild's synchronous entries said back to a hook (stdout and stderr), a
  `deep_claim` result, and a waiter's wake, carrying the option you picked by its label or ID.
- **Your answer is taken**: `deep inbox answer` exits 0, and the record holds `ask.answered` for the ask with that
  option. A refusal or an error fails at an `expect` whose first line names the ask.
- **In its decision**: the record holds `decision.created` for the ask with the option you picked. The asks core
  saves a chosen option as a decision at the session's scope.
- **Waits**: no `delivery.outcome` with outcome `delivered` for the ask before the session that should read it.
- **Works the task**: claims it with `deep_claim`'s `task_ref`.

## The tests

`ended.test.ts`, describe `AC7 #25.3010b97e <the criterion>`:

1. `AC7 #25.3010b97e answers to ended sessions reach a resume, the thread joined across /clear and the thread joined
   across /compact at their SessionStart, each its own answer only and once, and a new session on other work in the
   same worktree gets none`. In one worktree, R asks and quits. C1 asks and is cleared. K1 asks, is compacted into K2,
   and K2 quits. You answer all three. Each answer must be taken and held in its decision. Then a new session D on other
   work in that worktree runs SessionStart, a prompt and a Stop (its waiter running). None of D's replies, and no wake,
   may carry any of the three answers. None may read delivered yet. Then C2's SessionStart (`clear`) must carry C1's
   answer and no other, R's resume must carry R's, and K2's resume must carry K1's. Each one's next prompt carries none
   again.
2. `AC7 #25.3010b97e an answer to an ended session of no live thread waits on its task and in its decision: a new
   session on other work in the same worktree gets nothing, and the next session that works the task reads it,
   once`. A claims `task:T…`, asks and quits, and you answer. D, in the same worktree, claims `task:O…`. Nothing D gets
   carries the answer, and nothing has delivered it. C then starts, claims `task:T…` (attempt 2), prompts and stops.
   Exactly one of C's hook replies or its `deep_claim` result carries the answer.

Expected values: the picked option of each ask, the handles the hub gives them, and the session that must or must not
read each one. All of these come from the criterion's words. The only numbers are bounds on waits: 15 s for the
answer's events to reach the record, the helpers' own bounds, and 900 s per test.

## BLOCKED and INCONCLUSIVE, never a pass

- Each test body runs through `helpers.ts`'s `blockedUnlessAsserted`. A Vitest assertion failure or a skip passes
  through unchanged. Anything else (the hub won't start, setup or cargo fails, the stand-in fails, `deep_ask` never
  reaches the record, a claim is refused) is rethrown as an `Error` starting `BLOCKED`.
- `expectReads`: where a session must read an answer and its hook replies carry none, the test checks for load first.
  If deep-hook said it missed the hub's 50 ms, or the 1-minute load average is above the core count, the test is
  skipped as `INCONCLUSIVE …` with the reading. A reply that carries a wrong answer, or one that carries an answer it
  must not, always fails.

## Wrong programs (`twins.json`, `twins/<name>/lines.json`)

Each `find` occurs once in its file at the base (checked with a `node -e` read). Each laid twin leaves every name used.

| Twin | What it plants | Where it fails |
|---|---|---|
| `ended-answer-to-worktree` | `plantOf` defaults to the hub's planted program of that name: a session's start gets the waiting answers of every session that worked in its folder | both tests, at D's SessionStart: "AC7 session … a new session on other work in the same worktree, must get nothing of the answers to …, yet its SessionStart carried some" |
| `ended-answer-at-next-prompt` | `plantOf` defaults to the planted program of that name: a session's start carries no answers, so a thread hears its answer only at its next prompt | test 1, at C2's SessionStart: "AC7 session … joins …'s thread across /clear, so its SessionStart must carry the answer to …" (INCONCLUSIVE instead on a machine loaded past its cores) |
| `ended-answer-taken-at-end` | `answers.ts`'s `waitsOnTask` records every answer to an ended session as `delivered` (via `on_task`), so nothing waits | test 1 and test 2, after D: "AC7 the answer to … must wait until …, yet the record already says it was delivered" |
| `claim-skips-task-answers` | `deep_claim` delivers only the claiming session's own answers, so an ended session's answer never reaches the task's next session | test 2, at C: "AC7 session … is the next session that works task:T…, so DeepBuild must give it your answer to …, yet none of what it got carried it" (INCONCLUSIVE instead on a loaded machine) |

## How to run

From the repo root, with Node 24, `npm ci`, `npm run build --workspaces` and `target/debug/deep-hook` built (setup
builds it with cargo if it's missing):

```sh
node node_modules/vitest/vitest.mjs run --no-file-parallelism tests/acceptance/25-redraft-ended/ended.test.ts
node node_modules/typescript/bin/tsc -p tests/acceptance/25-redraft-ended/tsconfig.json
```

To run a twin, lay its `lines.json` as `twinOverlay` does (replace each `find` with its `wrong`), run
`npm run build -w packages/hub`, run the file, then restore the file and rebuild.

`lane.json` runs the folder alone. It lists nothing `timed`: there is no p95 here. It lists nothing `slow`: both tests
use `NO_ASK_WAIT` and end no hold, so the file should run in a few minutes, well under the before lane's 20.

## What was not run

Nothing was run on this machine: no Vitest, no `tsc`, no build, no cargo, no twin. There is no `node_modules` in this
checkout. Unknown until the queue runs it: whether the base passes both tests; whether a `deep_ask` choice's answer is
saved as `decision.created` there (it is in `packages/asks/src/index.ts`'s answer path, read only); whether each
twin fails where the table says; and whether the files typecheck.

## Ambiguities, and how they were read

- **"Its task's line"** names no surface a test can read at the base (no line or transit-map read on the socket).
  It is read through its effect: the answer is not delivered before the task's next session, which reads it.
- **"In its decision"** is read as `decision.created` for the ask holding the picked option.
- **/compact** has no SessionEnd for K1. When the process exits, the hub may read K1 as gone, and an open ask of a
  thread with nothing live can close unanswerable (design: One table for an ask's life). So each answer here is
  given after its session's SessionEnd but before its Claude Code process exits. A program that refuses it then
  still fails at the answer's `expect`.
- **"Gets nothing"** counts the answer itself (its option's label or ID), not the ask's handle or question, which a
  briefing of sibling sessions may name.
- **Before C claims the task** (test 2), C's earlier replies are counted toward "reads it once", not ruled out. The
  criterion rules out delivery to a session on other work, which D covers.
