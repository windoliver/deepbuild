# #29, slots: the concurrency limit, `cpu.slot` leases for agents' heavy commands, and reusing a verdict

Blind acceptance tests for five of #29's criteria, written from the issue, the design and the base commit only.

- **Base:** `c48d119468004d08eaaf6735a57409d79c4c85b2` (main).
- **Read:** the issue's text as saved for this job; `AGENTS.md`; `docs/technical-design.md` (Concurrent runs in the
  numbers table, Lease and its `cpu.slot` pool, the slot slow runs and heavy commands leave free, Evidence and its
  retention: "a verdict whose evidence retention removed is never reused"); `tests/acceptance/1832/README.md` for the
  twin form and `tests/acceptance/28-ids-runs/` for the folder shape. As harness only, `tests/acceptance/29/h-d.ts`,
  `helpers.ts`, `h-a.ts`, `h-c.ts` and `fixtures/agent.mjs`. Product code at the base, to find the surface a running
  hub executes and the lines each twin replaces: `packages/hub/src/{core,gate-runner,runs,heavy,hook-replies,
  hub-shared,retention,evidence-access,hub-control,server,stop-judging,ask-tasks,claim-types,spec-checks}.ts`,
  `packages/leases/src/index.ts`, `packages/gate/src/exec.ts` (`admit`), `packages/evidence/src/index.ts` (retain),
  `packages/verdicts/src/record.ts`, `crates/deep-hook/src/heavy.rs` and `heavy.json`, `scripts/lease`. No test under
  `tests/acceptance/29/` or `29-*/` other than the harness files, no PR, branch, issue comment or git log message.
- **Not run here** (the brief's machine rules): no test, cargo or tsc run on this machine. `node_modules` is missing in
  this worktree, so the folder was not type-checked; every twin's `find` was checked with `node` to match exactly one
  place at the base.

## The surface under test, and its production caller

Every test drives a real hub, `node packages/cli/dist/main.js hub run` (HOME a temp world), through Claude Code
sessions whose hooks run the real `target/debug/deep-hook` and whose Bash calls run in the session's own shell
(`fixtures/agent.mjs`, a child process per session, so a `deep lease` it starts finds the session above it in the
process table, as a real session's does). Nothing calls `@deepbuild/gate`'s `simulate`, `executeClaim`, `runHeavy`,
`verdictMemory`, `lockDefinition` or `recomputeHash`. The record is read back through the hub's socket
(`events.read`); the lease table as its `lease.acquired` / `lease.released` events, the table's source of truth.

- **Stops held through the production stop reply:** every hub here runs with
  `DEEP_HUB_TEST_SORTER={"rule":"answers-nothing","proceed":[]}` (`SORTER` in `h-slots.ts`). Read at the base, that
  switch does two things and no more. In `server.ts` `holdFor`, a Claude Code Stop is held (the hold the stop-hold
  relation allows) even though the world's repo has no approved `.deepbuild/done.yaml`; without it the hub answers such
  a stop at once and no `stop.held` is written. And `Holds.sorted`/`planted` (holds.ts) read it as the planted sorter:
  with `proceed` empty and no `answer: "proceed"`, it answers no question, so no stop and no tool call is answered
  "proceed" by it. A held stop then goes through `StopReply.stopReply` (stop-reply.ts): `judging(meta)` makes the claim,
  `laneOf` waits for the fast lane, the stall, completion and send-back rules run as in production.
- **Check runs and the limit:** a stop's claim (`StopJudging.runClaim` → `GateRunner.stop` → `Runs.launch`), where each
  run takes a `cpu.slot` from the kernel's table (`admit`), the pool `openLeases` declares as half the cores.
  `DEEP_HUB_TEST_CORES=4` (hub-shared.ts) makes the limit 2 on any machine; `DEEP_HUB_TEST_MEM_MB=64000` keeps the
  `mem` pool from deciding who waits.
- **Heavy commands:** the agent's `npm test` (a shipped `heavy.command@1` entry): deep-hook's PreToolUse, the hub's
  reply (`heavyReply`, which rewrites the call), and the rewritten command run in the session's shell, where `deep lease`
  waits in the hub's `HeavyQueue` (`lease.wait`) for its `cpu.slot` under the `slow` key.
- **Reuse:** a second claim of the same session on the first claim's tree (`GateRunner.stop`'s carry, #82).
- **Retention:** the hub's own retention pass (`hub.maintain`, the same pass the hub runs daily) after the hub's clock
  steps 31 days (`test.clock`, served only with `DEEP_HUB_TEST_CLOCK_STEPS=1`). This is the hub's clock, not a model.

The repo every world holds: h-d's world, plus `package.json` (`npm test` runs `node .deepbuild/checks/suite.mjs`),
`.deepbuild/checks/suite.mjs` (logs its start
and end to `$SUITE_LOG`, outside the repo, only when the agent's shell sets it, so no check run writes it), the
drafted check `.deepbuild/checks/slot.mjs` (a Node program: reads `src/auth.ts`, waits, prints, passes), and in one test an executable
`scripts/lease` (notes its command in `$LEASE_LOG`, then `exec deep lease -- "$@"`). Each prompt typed is handed a
definition (DEEP_HUB_TEST_DRAFTS) with one requirement judged by that check, `on_base: passes`, its command
`node <the check>`. Every check is a Node program the run tracer sees into, so each run counts (a shell check's runs
are all `uncounted`, which never carry and always run again).

## Criteria

| Criterion | Tests | Twins and what each breaks |
|---|---|---|
| `#29.91fc3212` ten worktrees never exceed the limit | `slots.test.ts`: ten sessions in ten git worktrees, each editing `src/auth.ts` its own way, stop at once; every claim runs its 3 s check to its end; at most 2 runs (run.started → run.finished) and at most 2 `cpu.slot` leases overlap at any instant; each run's slot is held under its claim's session | `pool-all-cores`: the `cpu.slot` pool is all the cores, so 4 run at once; `checks-unleased`: check runs take no slot, so all ten run at once |
| `#29.ef5d347f` heavy commands wait for a `cpu.slot` in the hub's lease table, through the repo's lease script, load recorded | `slots.test.ts`, three tests: (1) B's `npm test` holds the one slot heavy commands may take (pool 2, one kept for held stops); A's, asked meanwhile, starts only after B's suite ended, and each suite's slot is in the table under its own session from before its start to after its end; (2) in a repo with `scripts/lease`, the agent's plain `npm test` runs through that script and holds a slot under its session; (3) a suite whose timing test fails ends non-zero and its session's record carries the machine's load (`load N on M cores`) beside the run | `runs-as-written`: the hub's reply leaves a matched call as written, so nothing waits or leases; `own-slot-queue`: `deep lease` takes no `cpu.slot` (a queue of its own), so A runs beside B and no slot is in the table; `no-load-reading`: the command's reading drops the load |
| `#29.45ec06eb` a heavy command on unchanged inputs gets the last verdict | `reuse.test.ts`: the agent runs `npm test`, which runs the suite the definition's check is (`node .deepbuild/checks/suite.mjs`), stops, gets a verdict; next turn, with nothing changed, its `npm test` must not run the suite again, and the call's answer names that verdict's outcome | `runs-as-written` |
| `#29.9eedab5e` no reuse once retention removed the runs | `reuse.test.ts`: claim A's run; the hub's clock steps 31 days and its retention pass removes A's run output (`evidence.removed`; BLOCKED if it removes none); a claim on A's tree must start its own run of the check and be judged after that run ended; A's verdict stays as it was | `carries-removed-evidence`: whether a run's output is still kept always reads yes |
| `#29.c1393f6a` unchanged sources reuse the last verdict | `reuse.test.ts`: claim A runs its check; next turn the agent edits `src/auth.ts` and puts it back, so the tree is A's; the claim starts no run of the check and its verdict's outcome is A's | `never-carries`: no result on the same tree ever carries |

Every tagged test is meant to fail at an assertion on at least one twin under its own id. Each twin is one line edit;
every `find` occurs once at the base.

## Readings where the criterion leaves a choice

- **"The concurrency limit"** is the design's "at most half the CPU cores run checks", the hub's `cpu.slot` pool,
  read on the record as overlapping check runs and overlapping slot leases.
- **"Through the repo's lease script where there is one"**: a repo whose own `scripts/lease` exists (the path deep-hook
  already treats as leased) has the agent's matched heavy command run through it, not around it. The alternative
  reading, that only a call the agent itself sends through the script is honored, is not what the issue's sentence
  says of "an agent's full build or e2e suite".
- **"Each timing failure records the machine's load"** is read for the agent's suite: the hub can't tell a timing test
  inside an agent's suite from another, so the run of a failed leased suite carries the load, as a session reading
  naming the command. A gate check marked `timing` failing under load is #28's and AC11's, not tested here.
- **"Shows in the hub's lease table under its session"**: a `lease.acquired` of kind `cpu.slot` whose holder is
  `session:<the session ID's letters>`, not released until the suite ended.
- **"Gets that verdict instead of running again"**: the suite never starts a second time (its own log says) and the
  call's answer (deep-hook's reply or what the call printed) holds the last verdict's outcome word.
- **"Unchanged sources"** is the claim's tree: edits made and undone leave it the first claim's.

## What these tests don't prove, and what the base is expected to lack

- Read at the base, two tests fail there as product gaps, not as faults of the tests: `#29.ef5d347f` (2), since the
  hub's reply always rewrites a heavy call to `deep lease -- …` and never through the repo's `scripts/lease`; and
  `#29.45ec06eb`, since no production code answers a heavy command with a verdict (the call is leased and runs). Round 1
  confirmed both. `#29.9eedab5e` passed at round 1; since the claim on the same tree also ran again in `#29.c1393f6a`
  (no retention there), that pass doesn't show retention was what made it run again. It is held against its twin.
- The cross-session carry by key (#1018) is not tested here; nor is "queued per worktree" beyond the limit holding.
- The ten-worktree test reads the limit with 4 cores declared; the machine's own core count is not used.
- `#29.9eedab5e` depends on the retention pass removing the run's output after 31 days on the hub's clock; if the
  product keeps it, the test says BLOCKED, naming what was removed.

## Round 2 (Spark reading i29u at the base)

- The helpers, fixture and tests carry no comment lines (the comment ratchet); their explanations are this README.
  Each wait is a poll paced by `sleep` inside a loop bounded by its own clock, or a timer that only bounds one, each
  marked `// deadline:` (the wait ratchet).
- The hubs now hold stops through the production stop reply (above); round 1's hubs let every stop through unheld.
- Failing at round 1, each at its own assertion: `#29.ef5d347f` (2), `#29.45ec06eb` (the product gaps named above);
  and `#29.c1393f6a`: the second claim, on the first claim's tree, ran `slot.sh` again. Read at the base, the
  same-session carry (`carriedFrom` in `GateRunner.stop`) should carry it, so the test is kept as the issue states it;
  if it still runs again with stops held, that is a product gap in the carry, not a test fault.

## Round 3 (Spark reading i29x at 80f0a841c0)

- Round 2's check was a shell script running `cat` and `sleep`, which the run tracer can't see into, so every run was
  `uncounted`: never carried, always run again. That made `#29.c1393f6a` fail for the test's own fault and
  `#29.9eedab5e`'s pass say nothing. Every check is now a Node program and every requirement's command is
  `node <the check>`; `#29.45ec06eb`'s check is the suite itself, the same file `npm test` runs.
- What each test is expected to do on main:

| Test | On main |
|---|---|
| `#29.91fc3212` ten worktrees | pass |
| `#29.ef5d347f` (1) a suite waits for the slot | pass |
| `#29.ef5d347f` (2) through the repo's lease script | fail, product gap: the hub's reply rewrites the call to `deep lease -- npm test`, never through `scripts/lease` (`LEASE_LOG` empty at rounds 1 and 3) |
| `#29.ef5d347f` (3) load on a timing failure | pass |
| `#29.45ec06eb` unchanged inputs get the verdict | fail, product gap: no production code answers a heavy command with a verdict; the leased suite runs again |
| `#29.c1393f6a` unchanged sources reuse | pass: with counted runs, the same-session carry (`carriedFrom` in `GateRunner.stop`) carries the first claim's result |
| `#29.9eedab5e` no reuse after retention | expected fail, product gap: the same-session carry asks only that a result ended on the same tree and commit, never whether its runs' output is still kept (`keptAll` guards only the cross-session key carry, #1018), so the second claim carries the removed run's result. Its twin `carries-removed-evidence` then reads the same as main; the test is kept as the issue states it |
