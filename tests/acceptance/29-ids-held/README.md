# Acceptance tests for #29, group `held`: each stop's held time and its split

Written blind at base `c48d119468004d08eaaf6735a57409d79c4c85b2` (main). Not run here (no tests, no `tsc`: this
worktree has no `node_modules`); the parent runs them.

## What I read

- Issue #29 as saved for this job: acceptance criterion 35 and the Scope bullet "Each stop's held time recorded".
- `AGENTS.md`; the brief.
- Product code: `packages/hub/src/gate-runner.ts` (`stop`, `turnEnded`/`queueSlow`, `pump`, `slowEnded`, `held`),
  `gate-options.ts`, `stop-reply.ts`, `stop-judging.ts` (`questionHolds`, `countStop`, `slowStop`, `stopHold`),
  `runs.ts` (`launch`: the cpu.slot lease is taken before `run.started`), `core.ts` (`wireGateServices`, `test.clock`),
  `claim-types.ts`, `expected-ms.ts`, `packages/gate/src/checkouts.ts` (the `Checkouts` port), `packages/adapters/src/shipped.ts`
  (Codex's `wakeIdle: false`).
- Harness only: `tests/acceptance/29/h-a.ts`, `h-c.ts`, `h-d.ts`, `helpers.ts`; `tests/acceptance/1832/README.md`
  (twin format) and `tests/acceptance/28-ids-runs/` (folder shape). No test of `29/` or any other suite.

## The surface and its production caller

`stop.held` is appended only by `GateRunner.held()` (gate-runner.ts), whose one production caller is
`StopReply.stopReply()` (stop-reply.ts), built by the hub's core over the hub's `GateRunner` (core.ts
`wireGateServices`). Its inputs come from `GateRunner.stop()` (`readyAt`, the moment the snapshot and checkout are
ready) and from StopReply's own branches (`questionMs`, the reply's moment, Codex's wait for slow checks).

`hold.ts` builds both, in process, on the hub's clock:

- **GateRunner**, constructed with the options core.ts injects: `now` (a controlled clock), `start`/`ended` (scripted
  runs: `start` resolves when the run has its slot and has started, as `Runs.launch` does after its cpu.slot lease;
  `ended` moves the clock to the run's end and hands the run's record to `GateRunner.recorded`, as `Runs` does),
  `slots`, `checkouts` (the base-commit service: the checkout is ready at the scenario's moment), `append` (captured),
  `raw` (an empty record). The worktree is a real git repository.
- **StopReply**, constructed with core's ports. The StopJudging ports are thin stand-ins that call the same
  GateRunner entries StopJudging calls: `judging` starts `GateRunner.stop`, `laneOf` returns its lane (sent back on a
  failing fast check), `questionHolds`/`stallGate` say whether a question holds the send-back (as `countStop` does),
  and `slowStop` ends the turn (`GateRunner.turnEnded`) and waits on `GateRunner.slowEnded`, as StopJudging's does.

Why not a running hub: the criterion's values (ready at 1 s, 7 s of checks, 1 s of slot wait, 30 s past the fast
lane) need the hub's clock and the checkout's and slot's moments under control. A hub process has only a real-time
clock (`DEEP_HUB_TEST_CLOCK` moves with real time; `test.clock` steps it but nothing makes a checkout take 1 s or a
lease wait 1 s), and the suite's session driver (`h-d.ts`) drives Claude Code only: an observed Codex stop can't be
driven through the hub's process surfaces I can reach, so the Codex case runs through StopReply's Codex branch
(`noWake('codex')`) in process. Raising a question that holds the send-back in a running hub needs an agent's
`deep_ask` over MCP, which the harness has no client for; the question case uses `questionHolds: true` at the port.

## Criteria

| id | tests (held.test.ts) | twins | what each twin breaks |
|---|---|---|---|
| `#29.c67d6b72` (AC35) | 1. stop held 8 s: 1 s snapshot and start, 7 s fast-lane checks · 2. 1 s queue wait for slots another session holds · 3. observed Codex stop: 30 s slow hold · 4. question-held send-back: whole hold as question hold. Each also asserts the parts sum to the hold | `held-length-only` | records the hold's length alone, every part 0 (the criterion's "records only the hold's length") |
| | | `fast-from-stop` | counts fast-lane checks from the stop, so the snapshot's second is under two reasons (the criterion's "one moment under two reasons") |

Both twins edit the split line of `GateRunner.held()`; each keeps every local it touches in use (noUnusedLocals).
Each test asserts the stop's name in its failure messages, as the criterion asks.

## Expected at the base (product gaps, not test faults)

- Test 1 should pass at the base and fail on both twins.
- Tests 2, 3 and 4 should **fail at the base at an assertion**: `held()` writes `queue_wait: 0` and `slow: 0`
  always ("No stop here is held for its slow checks"), so a slot wait and Codex's slow wait land under `fast`; and
  StopReply measures `questionMs` only in its `stopHold` branch, while a question-held stop whose fast lane ran takes
  the `questionHeld && lane.fast.length` branch, so its question part is 0 and its hold goes to snapshot and fast.
  I kept the issue's values (1 s queue wait, 30 s slow hold, whole hold as question hold).

## Readings where the criterion leaves a choice

- Queue wait (test 2): one fast check, waiting for a slot from 1 s to 2 s, running 3 s. With one check, no fast-lane
  check runs during the wait, so the first reason that applies is queue wait: 1 s snapshot and start, 1 s queue wait,
  3 s fast, total 5 s.
- Codex (test 3): unit 2 s ends at 3 s; the 30 s journey starts when the reply would end the turn and lands at 33 s:
  1 s snapshot and start, 2 s fast, 30 s slow, total 33 s.
- Question (test 4): "the whole hold": question = total (4 s), every other part 0.
- A run's slot wait is read as inside the hub's `start` (it resolves after `Runs.launch` takes the lease).

## Not proven

- Nothing drives a real hub process, deep-hook or a real Codex session; StopJudging's own decisions (claim, lane,
  question, Codex hold) are stand-ins calling GateRunner. The criterion's split logic under test (StopReply's branches,
  `GateRunner.stop`'s ready moment, `GateRunner.held`) is the product's.
- The Scope bullet's other readings on the same record (whether the stop changed a check's inputs, the budget's cost)
  are outside AC35 and not asserted.
- The twins' `find` was checked to occur once at the base; nothing was run.
