# #29: a loop's turn end isn't a hand-back (AC36 to AC40)

Blind acceptance tests for five of #29's criteria, written from the issue, the design and the base commit only.

- **Base:** `c48d119468004d08eaaf6735a57409d79c4c85b2`.
- **Read:** issue #29's text as handed (Scope bullets "Slow runs start when the turn ends", "Latest snapshot wins" and
  "A loop's turn end isn't a hand-back"; AC36 to AC40); `AGENTS.md`; `docs/technical-design.md`, the bullets "Slow runs
  start when the turn ends", "A loop's turn end isn't a hand-back", "Latest snapshot wins", "Stale results stay stale" and
  "Held time is counted", and What each agent gives us (the Claude Code and Codex rows: prompt origins, loop facts);
  `tests/acceptance/28-ids-runs/` and `tests/acceptance/1832/README.md` for the folder shape; as harness only
  `tests/acceptance/29/h-d.ts` (imported) and `fixtures/agent.mjs`. Product code read to find the surface and the twin
  lines: `packages/hub/src/gate-runner.ts` (turnEnded, queueSlow, hold/place/release, prompted, tick), `stop-reply.ts`,
  `stop-judging.ts` (slowStop, questionHolds, codexStop), `turn-loops.ts`, `codex-loops.ts`, `core.ts` (the gate
  runner's construction, test.clock, prompt origins), `answer-delivery.ts`, `mcp-operations.ts` (deep_claim, deep_ask),
  `hookmap.ts` (loopFact, gh pr create), `ask-tasks.ts` (a handed requirement's `expected_ms`), `adapters/loops.facts.json`,
  `adapters/codex.facts.json`, and the Codex corpus sets `0.160.0/goal` and `0.160.0/desktop-heartbeat` for payload and
  rollout shapes. No other suite's tests, no PR, branch, issue comment or git log message was read.

## The surface under test, and its production caller

A running hub (`deep hub run`) with the real deep-hook, as a session reaches it. The decisions under test are the hub's
gate runner (`GateRunner.turnEnded` → `queueSlow`, `packages/hub/src/gate-runner.ts`), whose production caller is the
stop reply (`StopReply.turnEnd` in `stop-reply.ts`, at every stop whose reply ends the turn) with the session's loop
reading (`live.turnFrom`, `live.due`, `live.claimedInTurn`, `live.words`), and the observed Codex stop's hold
(`StopJudging.slowStop`). Nothing calls `@deepbuild/gate`'s `simulate` or the scheduler directly.

- Codex sessions are played through `deep-hook codex <event>` (`loop-world.ts`, `CodexSession`), as a child of one
  long-lived process per session (`../29/fixtures/agent.mjs`), with a rollout under `<home>/.codex/sessions` shaped like the
  corpus: `session_meta` (cli 0.160.0), each turn's `task_started`/`turn_context`/user message, a goal continuation opened
  by `<codex_internal_context source="goal">` with no prompt hook, goal tools as `exec` calls with their
  `{"goal":{"threadId","status"}}` outputs, and heartbeats as `automations/<id>/automation.toml` in Codex's home.
  `deep_claim` and `deep_ask` go through `deep-hook mcp`, a child of the same process, after a PreToolUse named
  `mcp__deep__<tool>`.
- Claude Code sessions use `../29/h-d.ts`'s `Session` unchanged: `scheduled()` for a `/loop` wake-up, `peer()` for
  another session's message, `queue()` for words you type while a turn runs, and `ScheduleWakeup` calls (the loop fact
  `tool_input.delaySeconds`).
- The controlled clock is the hub's own: `DEEP_HUB_TEST_CLOCK_STEPS=1` and `test.clock` steps it, firing the gate
  runner's timers (the grace window). Two check slots: `DEEP_HUB_TEST_CORES=4` (the pool is half the cores).
- The repo has an approved spec, as in real use, approved through the hub the way
  `tests/acceptance/322-redraft-a/world.ts` (`openShop`, `approveSpec`, at the base commit) does it: the base commit holds
  `.deepbuild/done.yaml` whose done list names one check, `lint` (`run: "true"`; a base commit that doesn't hold the spec
  is BLOCKED); the repo is trusted by the core's decision (`openTrust(...).answer`, as `tests/acceptance/322/helpers.ts`
  `trustRepo`); once the hub is up, `box.say` "stop checking lint in repo" raises the proposed change's ask, `deep inbox
  answer <ask> apply` approves it, and setup waits until the approved spec is written with `lint` out of its done list,
  so the approved revision runs no spec check. Any step that doesn't land throws `BLOCKED:`. Each Codex test then checks
  that its session's first stop was held (`firstStopHeld`: a `stop.held` for that stop's claim) and throws `BLOCKED:` if
  not, so an approval that didn't take is never an assertion.
- `DEEP_HUB_TEST_SORTER={"rule":"answers-nothing","proceed":[]}` is set on the hub (`loop-world.ts`, `SORTER`). What it
  changes, read in the base: in `server.ts` `holdFor`, a Claude Code stop whose stop-hold relation holds is held even
  when the repo has no approved `.deepbuild/done.yaml` and the session no open ask (the `!process.env.DEEP_HUB_TEST_SORTER`
  clause); without it such a stop is let through at once with no reply, no `stop.held` and no send-back. In `holds.ts`
  `sorted()` this sorter answers no question "proceed" (its `proceed` list is empty and it has no `"answer": "proceed"`), so
  `planted(meta)` is undefined and `StopReply.stopReply` goes on as in production: the real sorter
  (`questions.atStop`), the fast lane, the send-back and `turnEnd` → `GateRunner.turnEnded`. At PreToolUse the same
  sorter proceeds nothing. It changes nothing for Codex: `holdFor`'s Codex branch returns before that clause (below).
- The hub's clock is stepped 1 s before each goal continuation (`test.clock`), so "1 s after the reply" is on the hub's
  clock, not a fixed wait. Polls of the record are an imported async `sleep` in a `while (Date.now() < deadline)` loop, marked `// deadline:`.
- The checks are a handed definition's requirements (`DEEP_HUB_TEST_DRAFTS`) with the issue's expected times: two
  fast-lane checks of 2 s, the journey of 300 s and (AC39) a 20-minute check. Each is a `.mjs` file run as `node <file>`
  (the requirement's `command`), so the run tracer sees into it and counts the run: a shell script of `grep` and `sleep`
  reads "uncounted" and can end a hold early. Their scripts really take about a second
  (the AC38 journey 25 s, so it is still running when the next one queues); the lanes and the loop's arithmetic read the
  declared times. `on_base: passes`, so no base run takes a slot. The AC36 journey fails only on the fifth snapshot.
- Readings come from the record through the hub's socket: `user.ask` (`from`), `claim.made` (each stop's snapshot),
  `run.started`/`run.finished` (by `claim` and `check`), `check.held` (`replaced_by`, `started_at`, `started_by`) and
  `stop.held` (`slow`); each stop's reply from deep-hook's stdout.

## Criteria

| Criterion | Tests (`it`) | Twins and what each breaks |
|---|---|---|
| `#29.4289e570` five goal turns; the fifth completes the goal | `loops.test.ts`: per stop 1–4 no journey run on its claim, a `check.held` for it, the place before it ending `replaced_by` its own `check.held` snapshot, no send-back, `stop.held.slow` 0, fast runs ended, Stop hook under 60 s; stop 5 a journey run on its claim that ended before the Stop hook returned, and the reply a send-back naming `journey-checkout` | `ignores-loops`: no origin makes a loop, so stop 1 starts the journey (the issue's "runner that ignores loops") |
| `#29.80e5ab83` deep_claim / gh pr create in goal turn 3 | two `it`s: stop 3 starts the journey on a claim of its turn and is held until it lands; stop 4 starts none and holds its place; stops 1–2 start none | `holds-claim-stop-for-loop`: a claim never starts a loop's checks; `ignores-loops`: stop 1 starts it |
| `#29.e9a6e196` Claude Code /loop with your typed words | stop 1 (wake-up, no words) holds; stop 2 (you typed while it ran) starts the journey before the next wake-up; stop 3 holds and its reply reads "1 check waits for the loop"; stop 4 (no wake-up) queues it, starting after stop 2's run ends | `queued-words-ignored`: words typed mid-turn don't count (the issue's runner that counts words only when they start a turn); `ignores-loops` |
| `#29.e00ab4d9` heartbeat schedule; another session's message and the 60 s grace | three `it`s: a heartbeat turn (next due in 15 min) starts the 300 s journey and holds the 20-minute check; a message turn's journey not started at 55 s, started after 65 s; a second message at 40 s that changes src/cart.ts leaves the first snapshot unrun and the second's started after its grace | `holds-every-loop-check`: no check ever fits before the next prompt; `grace-never-ends`: the grace window is never timed; `session-foreseen`: a message's prompt counts as foreseen, so nothing waits for it; `ignores-loops` |
| `#29.f791b16c` a goal turn's stop on a step only you can take | stop 1 (after a `deep_ask` choice) isn't sent back; stops 1–3 start no journey, stop 3 holds its place; after `deep inbox answer` and its delivery in goal turn 4, stop 4 starts the journey and is held until it lands | `ignores-loops`: the question's stop starts the journey (the issue's wrong runner) |

Every twin is one line edit; each `find` occurs once at the base (checked with `node`), and each keeps every name it
touches in use (`noUnusedLocals`).

## Readings where the criterion leaves a choice

- "Goal turns" are Codex continuations; the goal is set in a turn you typed first (as the corpus records it), whose stop
  is yours and starts its own journey on the base. The tests wait for that run to end before the goal's turns.
- "Held until it lands" is read as: the journey's `run.finished` is stamped before the Stop hook returned (the hub's
  clock is not stepped in the Codex tests). "Gets its reply when its fast-lane checks end" is: no slow hold in
  `stop.held`, the fast runs ended, and the Stop hook returned in under 60 s, far short of the 300 s journey.
- "Each taking the held place from the one before": the older claim's newest `check.held` reads `replaced_by` the newer
  snapshot and was never started.
- "A step only you can take" is a `deep_ask` of kind `choice` with no recommended option (non-provisional, so it holds
  the send-back); `unblock` needs a spec check the issue doesn't name. "Your answer delivered" is the hub's own delivery
  into the goal's next turn (Codex: PostToolUse context at its first tool call), not a `deep_wait` by the agent.
- "You type while turn 2 runs" is a question you queue, so it adds no task beside the loop's.
- The journey is declared `depth: journey`; this repo has no `environment` block, so no stack is started.

## The early reading i29x (80f0a841c0 on main d56098cc92), test by test

Every criterion's value is now a vitest assertion (`expectHolds` → `expect(...).toBe(true)`); only setup that didn't
happen throws `BLOCKED:`. Each test builds its own world, hub and approval: approval is per world.

- **AC36, test fault, fixed.** Stop 1's `check.held` read `replaced_by` the newer stop's snapshot (`check.held.snapshot`,
  the hub's own snapshot commit), and the test compared it with `claim.made` `data.commit`, a different commit. It now
  compares with stop n's own `check.held.snapshot`. Stop 5 is expected to fail as the product gap below.
- **AC37 deep_claim, likely test fault, fixed; else product gap.** Stop 3 started the journey but its Stop hook returned
  1.1 s before the run ended. The journey was a shell script (`sleep`), read "uncounted" by the tracer, which can end a
  hold early (round note 1). The checks are now Node files. If stop 3 still returns before the run ends, the observed
  Codex stop isn't held for a claim's journey: a product gap in `stop-judging.ts` `slowStop`.
- **AC37 gh pr create, test fault (setup race), fixed.** Its approval landed (`decision.created`, `ask.answered`), but
  its first stop came before the core's `asking` push held the new session: a Codex stop is held only when the session is
  in the hub's `approved` set and did work, and that set is refreshed asynchronously (`askingSoon`) on `session.start`
  and when the prompt opens a task. The deep_claim test won the same race. Each Codex test (and the heartbeat test) now
  waits for its prompt's `task.created` before going on; `firstStopHeld` stays the `BLOCKED:` check.
- **AC38, test fault, fixed.** The words you type during turn 2 are recorded as a `user.ask` of their own, so counting
  every `user.ask` as a turn shifted the windows and turn 2 held no claim. Turns are now the prompts other than those
  words (`openers`).
- **AC39 heartbeat, product gap.** The journey was held "no prompt foreseen": the heartbeat's due time never reaches the
  gate runner (below).
- **AC40, product gap.** Stop 4 started no journey: the hub's delivery of your answer sets no starter (below).

## The reading i29y (18c44c970b on main d42bedcf10), test by test

- **tsc, test fault, fixed.** `before` is checked for `undefined` before its fields are read (`loops.test.ts` AC36).
- **AC36, product gap.** Stop 5's journey was held "no prompt foreseen": the turn is a `continuation` with no due time,
  so it waits out the grace window. The goal record turning complete never reaches the gate runner (below).
- **AC37 deep_claim, test fault, fixed.** The world had no `deep setup` entries for Codex, so `stopTimeoutS` read
  undefined and the hub held the Codex stop only its 60 s default (`STOP_HOLD_MS`). `StopJudging.slowStop` then found
  the 300 s journey's deadline past that hold and let the stop through ("This stop isn't held"), as it does for any
  user without setup. The world now holds what setup writes for Codex, written by hand in setup's shape
  (`codex-settings.ts` `ourGroups`/`recordEntries`): `<root>/codex-hooks.json` and the Codex home's `hooks.json`, every
  event's entry running deep-hook, the Stop entry's timeout 45 minutes (`STOP_TIMEOUT_S`). `deep setup` itself isn't run:
  it also installs Claude Code's entries and starts a hub.
- **AC37 gh pr create, skipped as INCONCLUSIVE** (gh pr create held at PreToolUse); unchanged.
- **AC38, test fault, fixed.** The words typed during turn 2, "also show the tax line at checkout", ask for a change
  (`ask-tasks.ts` `asksForChange`), so they opened a task of their own with no handed definition. Stop 2's claim was on
  that task, which has no journey: no run and no `check.held` for it. The words are now a question ("does the checkout
  show the taxed total yet?"), which opens no task and still counts as your words (`core.ts`: `live.words` is set for
  every verified queued message of yours). The failure message now lists what the record holds for the claim.
- **AC39 heartbeat, product gap.** The journey was held "no prompt foreseen": the heartbeat's due time never reaches the
  gate runner (below).
- **AC40, undecided between a test fault and a product gap; the next reading decides.** Stop 4's claim had no journey
  run and no `check.held`. If the product gap below were the whole story, stop 4 would hold its place and leave a
  `check.held`. With none, either stop 4 was sent back (`StopReply` calls `turnEnd` only for a stop it lets end), or the
  claim is not the goal task's. The test now judges the first green goal turn after the answer: if stop 4 is sent back,
  it runs goal turn 5 and judges stop 5. The failure lists the record for that claim. Expected values are unchanged.

## What is not proven, and what the base may lack

- **The sorter switch.** With the spec approved, `holdFor` should hold every stop that did work (the repo is in
  `ApprovedRepos`), so `DEEP_HUB_TEST_SORTER` should change nothing for the Claude Code stops (AC38 and both AC39
  message tests). It is kept because I couldn't run them to see; it never touches Codex stops.

These tests were not run here (the brief forbids test runs on this machine), and `node_modules` is missing in this
worktree, so `tsc` was not run either; `node scripts/comment-ratchet.mjs` and `node scripts/wait-ratchet.mjs` pass. Readings of the base code suggest these fail on main, as product gaps:

- **AC36, AC40 (Codex goal), and the heartbeat half of AC39:** the hub reads the Codex loop facts (#39) at each stop
  (`codexReadings` → `agent.stop` `data.loop`: goal status, heartbeat due), but the gate runner never receives them:
  `StopReply.turnEnd` passes only `live.turnFrom` and `live.due`, and `live.due` is set only from Claude Code wake-ups
  and cron jobs (`turn-loops.ts`). So a goal turn that completes its goal reads as a `continuation` with no fact, held
  for the 60 s grace window (`UNFORESEEN`), and its stop is replied with no journey running: the issue's "runner that
  waits out the grace window instead of reading the goal", which is why no twin plants it. A heartbeat turn's origin is
  also `continuation`, so both its checks wait out the grace window and then both start.
- **AC40:** an answer delivered into the turn by the hub sets no starter; only a `deep_ask`/`deep_wait` call that reads the
  answered status sets `live.words = 'answer'` (`mcp-operations.ts`). If delivery alone never starts held checks, stop 4
  holds the journey.
- **AC38:** stop 4's journey must start only when stop 2's run ends. The queue keeps one place per session and check,
  but I found no rule that a check's queued snapshot waits for its own running one; with two slots it may start at once.
- **AC37 (gh pr create):** the call's PreToolUse may be held or denied by the default guards; the test reads that as
  INCONCLUSIVE, not a pass. The PR URL is read from the call's response (`hookmap.ts`), with no forge.
- The "runner that waits out the grace window" (AC36) and an answer that never starts held checks (AC40) have no twin:
  the base is that program as read above.
