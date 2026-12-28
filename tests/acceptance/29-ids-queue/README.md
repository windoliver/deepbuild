# #29: the slow lane's queue, latest snapshot wins

Blind acceptance tests for six of #29's criteria (AC23, AC27, AC28, AC29, AC30, AC31), written from the issue, the
design and the base commit only.

- **Base:** `c48d119468004d08eaaf6735a57409d79c4c85b2`.
- **Read:** issue #29 as saved for this job (Scope, the bullets "Slow runs start when the turn ends" and "Latest
  snapshot wins" above all); `AGENTS.md`; `docs/technical-design.md` (An agent says it's done, How runs become one of
  five verdicts, A drafted `done.yaml`); `tests/acceptance/1832/README.md` (twin format) and
  `tests/acceptance/28-ids-runs/` (folder shape); the harness files `tests/acceptance/29/h-a.ts`, `h-c.ts`, `h-d.ts`,
  `helpers.ts`, `fixtures/` (h-d and `fixtures/agent.mjs` are used). Product code at the base:
  `packages/hub/src/gate-runner.ts`, `gate-options.ts`, `slow-queue.ts`, `claim-types.ts`, `expected-ms.ts`,
  `stop-reply.ts`, `stop-judging.ts` (stop, slowStop, laneOf, sentBackFor, runClaim, judgeEnded, landedLine), `core.ts`
  (`wireGateServices`, `testClock`, `askingNow`, the prompt reply), `server.ts` (`holdFor`, the hook dispatch),
  `runs.ts`, `ask-tasks.ts`, `holds.ts` (the planted sorter), `late-failures.ts`, `answer-delivery.ts` (`offer`),
  `approved-spec.ts`, `box.ts`, `hub-control.ts` (`box.say`), `codex-settings.ts` (`stopTimeoutS`,
  `keepsCodexSettings`), `process-versions.ts`, `hookmap.ts` (`versionOf`), `spec-checks.ts`, `shared-runs.ts`,
  `carry-readings.ts`, `unsilenced.ts`; `packages/gate/src/checkouts.ts` and `claim.ts`;
  `packages/verdicts/src/runs.ts` and `engine.ts`; `packages/leases/src/index.ts` (`slowSlots`);
  `packages/checks-command/src/index.ts` and `shell.ts` (what a run's tracer sees); `crates/deep-hook/src/main.rs` (its
  arguments); `adapters/codex.facts.json` and `adapters/corpus/codex/0.160.0/tools/` (hook payloads and rollout); the
  round 2 notes the parent gave for this folder. No other suite's tests, no PR, branch, comment or log message.

## The surface

Two surfaces, both the hub's own:

1. **The hub's gate runner on a controlled clock** (`queue.test.ts`, through `bench.ts`), for AC23, AC27, AC29, AC30,
   AC31 and AC28's gate-runner half. `GateRunner` (`packages/hub/src/gate-runner.ts`) is built as `core.ts`
   `wireGateServices` builds it, with the options a controlled clock needs injected: `now` (the bench's clock),
   `start`/`ended` (a runner whose runs end when the clock reaches their time; each run's outcome is read, when it ends,
   from the files in the folder the gate runner started it in, and its record goes through `gate.recorded` and
   `gate.keyed` as `runs.ts` does), `slots` (the hub's own rule: a pool, here 2, less the runs going, and
   `slowSlots(pool)` for slow runs), `judged` (keeps the claim's verdict and standing as `stop-judging`'s verdict write
   reads them, since the runner lets a settled claim go), and the real base-commit service, `openCheckouts` from
   `@deepbuild/gate`'s public entry, on a real git repository. Nothing in the bench decides a lane, a queue, a carry or
   a verdict. **Production caller:** `core.ts` constructs it; `stop-judging.ts` `runClaim` calls `gate.stop`;
   `stop-reply.ts` `turnEnd` calls `gate.turnEnded`; `core.ts` calls `gate.prompted` at each prompt.
   *Deviation:* `GateRunner` is not exported from `@deepbuild/hub`'s public entry; the brief names this construction
   for criteria on a controlled clock, so it is imported by path. The hub's own stepped clock (`test.clock`,
   DEEP_HUB_TEST_CLOCK_STEPS) moves the clock but a run there takes its real time, so a 300 s journey can't be put on it
   with runs that end on the clock.
   *The one rule the bench plays:* StopReply's. `gate.turnEnded` is called after `gate.stop` resolves, and only for a
   reply that ends the turn (`stop-reply.ts`: `if (!block && !proceeded) await turnEnds()`); a "proceed" or a
   send-back calls only `gate.stop`. That rule itself is proven through the running hub below.
2. **A running hub** (`hub.test.ts`, `codex.test.ts`, `stale.test.ts`, through `hub.ts`), for AC28 and AC29:
   `deep hub run` with the world laid out as `29/h-d.ts` lays it out, this suite's repository (`src/cart.ts` at $18.00
   and its check files), its definition handed by DEEP_HUB_TEST_DRAFTS, sessions fired through the real `deep-hook` as
   children of a long-lived agent process (`29/fixtures/agent.mjs`), and the runs, claims, send-backs and replies read
   from the record and the hooks' output. Needs `packages/cli/dist` and `target/debug/deep-hook` built.
   Every check file is `node -e …` reading `src/cart.ts`: a run's tracer sees into Node only (`checks-command/src/shell.ts`
   `untraced`), so round 1's `grep` and `sleep` left every run uncounted. A check that takes time waits in its own Node
   process, inside the check file; every wait in the tests is h-d's `settle` on an event, bounded.
   - **Claude Code stops** (`hub.test.ts`, `stale.test.ts`): h-d's `Session`. `server.ts` `holdFor` holds a Claude Code
     stop only when the repo has an approved spec and the turn did work, the session has an open ask, the last message
     may break form, or DEEP_HUB_TEST_SORTER is set; without one the stop is let through at once with no reply from the
     core, which is why round 1's send-backs never came. Here DEEP_HUB_TEST_SORTER is always set:
     `{"rule":"answers-nothing","proceed":[]}` where no stop is answered "proceed", and
     `{"rule":"R-go-on","proceed":["Shall I also update the receipt template?"]}` where one is. What the switch changes,
     read from the code: in `holdFor` (line 906) it is one of the four reasons a Claude Code stop is held, and nothing
     else there; `server.ts` hands it to the core as `sorter`, which only `holds.ts` reads; in `stop-reply.ts`
     `holds.planted(meta)` answers "proceed", by its rule, a stop whose last message its `proceed` list names, and any
     other stop goes through the production sort (`questions.atStop`) and the rest of `StopReply.stopReply` (the lane,
     the send-back, `turnEnds` only for a reply with no block and no proceed, the verdict line) as any held stop does.
     So the path taken is `coreReply` → `core.buildReply` → `StopJudging.stopReply` → `StopReply.stopReply`, the
     production stop reply.
   - **Codex stops** (`codex.test.ts`): `CodexSession` in `hub.ts` fires `deep-hook codex <event>` with payloads shaped
     as `adapters/corpus/codex/0.160.0/tools/events.jsonl` (SessionStart, UserPromptSubmit, an `apply_patch` PreToolUse
     and PostToolUse, Stop with `last_assistant_message`), and writes a rollout shaped as that set's `transcript.jsonl`
     (`session_meta` with `cli_version` 0.160.0, `task_started`, `turn_context`, the messages, the patch call,
     `task_complete`). `holdFor` holds a Codex stop only when the session did work in a repo with an approved spec, or
     has an open ask; the sorter is no reason there. So the repo is approved as you approve it: its base holds a
     `.deepbuild/done.yaml` with one check, `retired`; the test says "stop checking retired in repo" to the box
     (`box.say`, the app's and CLI's method), answers the box's ask "apply" with `deep inbox answer` (the OS confirming
     you, DEEP_HUB_TEST_CONFIRM), waits for the core's `decision.created` that keeps the approved revision, and commits
     the file as you would. The approved spec then lists no check, so the claim's checks are the definition's. The
     Codex hold runs `StopJudging.slowStop`: with no Codex setup recorded, `stopTimeoutS` is undefined, so the Stop
     timeout is read as 600 s and the hold as 60 s; the journey therefore has an expected time and a deadline of 20 s
     (the slow lane by the 10 s budget, inside the hold) and takes 3 s. The planted sorter answers the "proceed" stop.

## Criteria

| Criterion | Tests (`describe` / `it`) | Twins and what each breaks |
|---|---|---|
| `#29.c990cb51` (AC23) checks run on the snapshot; the next claim reruns the 30 s check and carries the rest | `queue.test.ts`: a 30 s journey on the first snapshot, the agent rewriting `src/cart.ts` to $18.01 at 10 s: the run is in the claim's checkout, PASS, the verdict names the snapshot; the next stop's claim runs the journey again (FAIL on $18.01); `docs`, which reads only `docs/guide.md`, runs no second time, PASS, its run named in the next claim's verdict | `runs-in-worktree`: a slow run's folder is the live worktree, so the first claim reports the rewrite's failure; `carries-across-change`: a claim carries the last claim's results whatever its tree, so the journey never runs again; `reruns-unchanged-inputs`: every stop changes every check's inputs, so docs runs again |
| `#29.f9217bc4` (AC27) the four-stop run | `queue.test.ts`: stops at 0 s (ends the turn), 60 s ("proceed"), 120 s (sent back, typecheck FAIL), 180 s (ends the turn); the first journey 10–310 s on its own snapshot, PASS, labelled with it; the 2nd and 3rd snapshots never queued (no `check.held`) and never run; the 4th queued at 190 s, started at 310 s | `stops-run-for-newer`: a newer stop drops the older claim's runs, so the first reports nothing; `queues-every-green-stop`: the fast lane's green end queues the slow checks whatever the reply, so the 2nd snapshot is queued at 70 s; `starts-beside-fast-lane`: slow checks take their places at the stop, so the first journey starts at 0 s and the 2nd and 3rd are queued |
| `#29.922912ad` (AC28) which stops start slow runs | `queue.test.ts`: "proceed", sent back on the typecheck, sent back on the reproduction check: no journey; green ending the turn: the journey starts at 3 s, when the typecheck ends. `hub.test.ts`: the same four Claude Code stops through the hub: `deny` with the proceed or the failing check, and no journey `run.started` in the 10 s after; `allow` for the green one, whose one journey `run.started`, slow lane, follows the typecheck's passed `run.finished`. `codex.test.ts`: an observed Codex stop answered "proceed": `deny` with the proceed, and by its reply the record holds the typecheck's passed `run.finished` and no journey `run.started`, nor in the 10 s after; its twin whose reply ends the turn: `allow`, and by its reply the record holds the journey's `run.started` (slow) and its passed `run.finished` | `queues-every-green-stop` and `starts-beside-fast-lane` as above; `proceed-ends-turn` (`stop-reply.ts`): a "proceed" lets the turn end for the gate, so the hub starts the journey after it; `codex-not-held` (`stop-reply.ts`): the slow hold is taken for agents that can be woken instead of Codex, so the Codex stop is replied before its journey lands |
| `#29.652fc1f7` (AC29) a stale result is never delivered as current | `queue.test.ts`: the four-stop run with the first journey failing at 310 s: FAIL on the first claim, labelled with its snapshot, which reads stale; the fourth claim is the newest on the ask, its journey still pending, its verdict not FAIL, nothing failed for a send-back. `stale.test.ts`, through the hub: the four stops (green ending the turn; green answered "proceed"; sent back on the typecheck; green ending the turn), the first journey (45 s, failing unless `src/cart.ts` holds the fourth version) still running at the fourth: its FAIL is the first claim's `run.finished` and no other claim's, its `run.stale` names the first claim, no `claim.sent_back` follows, and the next prompt's reply sends nothing back and carries the fourth claim's line, which must contain "FAIL on <the first snapshot's 7-character commit>, 3 stops back". Then a unit check (20 s expected, slow, 15 s a run) running on claim A while the agent's next turn changes `src/cart.ts`, its FAIL landing before any further tool call: the agent's next stop is `allow`, does not name the unit check, and no `claim.sent_back` follows | `stops-run-for-newer` (no FAIL recorded on the first claim); `stale-not-read`: a check's standing never reads stale; `stale-result-to-newest`: a stale run's end hands its run to the session's newest claim, which reads FAIL; `stale-fail-sent-back` (`stop-judging.ts` `laneOf`): an older claim's slow FAIL is sent back whether or not a newer claim outdated it, so the new stop's hold sends the stale unit FAIL back |
| `#29.6c04964a` (AC30) a check whose inputs didn't change is carried, not queued | `queue.test.ts`: a 90 s `docs` check running 3–93 s; the stop at 30 s changes only `src/cart.ts`: no `check.held` for docs on the new snapshot, one docs run in all, the new claim's docs PASS, its verdict naming it carried with the earlier run | `queues-carried`: the turn's end queues a check whose result its key carries; `reruns-unchanged-inputs` as above |
| `#29.27dd7706` (AC31) a 3-run check stops starting runs on the older snapshot | `queue.test.ts`: `e2e:checkout`, 20 s a run, 3 clean runs needed (a spec check, whose count the claim fills); its first run 3–23 s; a stop at 10 s changes `src/cart.ts` and ends its turn at 13 s: one run on the older snapshot, three on the newer, the first at 23 s, none before 13 s | `older-runs-finish`: a spec check's runs go on after a newer claim outdates it, so the older snapshot gets three |

Each twin is one line edit (`twins/<name>/lines.json`); every `find` was checked to occur exactly once at the base,
and every name an edit touches stays in use. A setup step that doesn't happen (a stop not replied as the scenario
needs, a definition that never locks, an approval not kept) throws `BLOCKED: …`; only the criterion's values are
assertions.

**A run's claim** is read from its `run.started` (`data.claim`): `run.finished` (`runs.ts` `finish`) names the run and
its check, never the claim, so a finished run is joined to its claim through its `run.started` by `data.run`. Round 2
filtered `run.finished` by a claim field it doesn't carry, so both `stale.test.ts` tests found no end (round 3's two
non-gap failures, test faults).

## Readings where the issue leaves a choice

- **A check's inputs** are the files its runs read, as its runner records them (`read`), which is what the hub keys a
  check's results by (#1018); the hub's checks declare no input globs. "A 90 s check declaring `docs/**`" is a check
  whose runs read `docs/guide.md`.
- **The four-stop run's fast-lane checks** are one 10 s typecheck. With two check slots, a second 10 s check could not
  start beside the running journey within the 10 s budget and would join the slow lane, which the issue's timeline
  (the fourth journey starting at 310 s) has no room for.
- **"Queued"** is read as the record shows it: a place the queue holds while no slot is free is recorded as
  `check.held` (#3562); one started at once has no such record, only its run. "Never queued" is no `check.held` and no
  run on that snapshot.
- **The journey** is a check of depth `journey` on the bench (no stack: the bench's runner starts none) and of depth
  `integration` in the hub tests, so no environment is needed; it is the slow-lane check by its expected time.
- **A 3-run check** is a spec check (`source: 'spec'`, `runs: 3`), the kind whose count the claim fills itself (#2218);
  a definition's check gets one run a claim.
- **"The next stop's claim is stale"** (AC23) is read as the first claim being outdated: asserted by the journey
  running again on the next snapshot.
- **"The fourth claim's line"** is read where the hub shows a line that changed after a stop's reply: the next prompt's
  reply (`core.ts`: "A verdict that landed after the stop's reply goes with the next prompt"). The issue's example
  ("journey:checkout running · FAIL on 3f2a1c0, 3 stops back") fixes the words "FAIL on <snapshot>, 3 stops back"; the
  snapshot is the first claim's journey run's commit, shortened to the example's 7 characters.
- **"Neither woken nor sent back"**: no waiter runs in these sessions, so nothing can wake one; it is read as no
  `claim.sent_back` after the FAIL, the next prompt's reply sending nothing back ("DeepBuild sent this claim back").
- **"Queued for delivery at the next tool call"** is a late FAIL that lands while the session's turn runs, after its
  last tool call (`late-failures.ts` offers it); "stops again first with that check's inputs changed" is a stop whose
  tree changed `src/cart.ts`, which the unit check reads, with no tool call after the FAIL lands.
- **Real time in the hub tests**: the four stops come seconds apart, not at 0, 60, 120 and 180 s; the timeline's values
  are AC27's and are proven on the bench, and the hub test proves what AC29 says of delivery in that run.

## Lints

`node scripts/comment-ratchet.mjs` and `node scripts/wait-ratchet.mjs` pass for this folder: no comment lines (what
the files would say is here), the bench's two polls are paced, bounded at 30 s and marked `// deadline:`, and the hub
start's one timer only bounds the wait for its ready line, marked the same way.

## Expected on the base

Read from the code, not run (the parent runs the suite):

- AC23's third test and AC30: the within-session carry is likely missing. `gate-runner.ts` carries a result to a later
  claim of the same session only when the whole tree is unchanged (`carries`, line 753), and `knownOn` skips a key's
  runs from the claim's own session. So a stop that changes only `src/cart.ts` queues and reruns `docs`.
- AC28's Codex "proceed": `stop-reply.ts` runs `slowStop` (which calls `turnEnds`, starting slow checks) for a Codex
  stop with slow checks and no send-back before the "proceed" is read, so the journey likely starts after it.
- AC29's line: no product code at the base writes "stops back", so the fourth claim's line likely lacks it.

These are product gaps, left failing at their own assertions, not tests to soften.
