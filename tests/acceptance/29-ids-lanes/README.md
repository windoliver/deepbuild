# #29: the fast lane inside the per-stop budget, and the slow lane

Blind acceptance tests for five of #29's criteria, written from the issue, the design and the base commit only.

- **Base:** `c48d119468004d08eaaf6735a57409d79c4c85b2`.
- **Read:** the issue's text as saved for this job; `AGENTS.md`; `docs/technical-design.md` (Fast and slow lanes, Slow
  runs start when the turn ends, start steps and expected time, Held time is counted, the verdict in the chat);
  `tests/acceptance/28-ids-runs/` for the folder shape and `tests/acceptance/1832/README.md` for the twin format. As
  harness only: `tests/acceptance/29/h-d.ts` (imported: the world's guards and settings, `Session`, the hub's socket,
  cleanup), `h-a.ts`, `h-c.ts`, `helpers.ts`, `fixtures/agent.mjs`. Product code, to find the surface and the lines a
  twin replaces: `packages/hub/src/gate-runner.ts`, `core.ts` (the gate runner's construction), `stop-judging.ts`,
  `stop-reply.ts`, `hook-replies.ts`, `verdict-chat.ts`, `expected-ms.ts`, `stacks.ts`, `runs.ts`, `ask-tasks.ts`,
  `late-failures.ts`, `hub-shared.ts`, `server.ts`, `packages/verdicts/src/line.ts` and `record.ts`,
  `packages/env-local/src/stack.ts` and `warm.ts`, `packages/checks-command/src/index.ts`. No test of another folder,
  no PR, branch, issue comment or git log message was read. No test was run on this machine (brief); `tsc --noEmit`
  on this folder (with the main checkout's `node_modules`, this worktree having none) reports no error in its files, and
  `scripts/comment-ratchet.mjs` and `scripts/wait-ratchet.mjs` pass (round 2: no comment lines in the `.ts` files; the
  one poll's pause and the hub-start timer carry `// deadline:`).

## The surface under test

A running hub, end to end. Each test makes a world (h-d's home, guards and ask settings; a repo with the sample cart,
the check programs under `.deepbuild/checks/` and, for journeys, an `environment:` in `.deepbuild/done.yaml`), starts
`deep hub run` with `DEEP_HUB_TEST_DRAFTS` (the definition the kernel locks for the prompt: one requirement per check,
with its `on_base`, depth and, where given, `expected_ms`, the time it took when drafted) and `DEEP_HUB_TEST_CORES=4`,
and plays Claude Code: a typed prompt, an Edit, and a Stop, each hook fired through the real deep-hook binary.

**The one test switch, `DEEP_HUB_TEST_SORTER={"rule":"answers-nothing","proceed":[]}` (round 2).** At the base,
`server.ts` `holdFor` holds a Claude Code stop only when its repo's `.deepbuild/done.yaml` is an approved revision
(`ApprovedRepos`: a core `decision.created` for the repo, made when you approve the spec), the session has an open ask,
the last message may break form, or `DEEP_HUB_TEST_SORTER` is set. A test repo has no approved spec, so without the
switch the hub replies to the stop at once, records no `stop.held` and never makes the gate's results a reply (round 1:
every test BLOCKED). The switch changes exactly two things: (1) `holdFor`'s last check (server.ts line 906) holds the
stop, as an approved repo's stop is held; (2) `Holds.planted` (holds.ts) is asked for a planted "proceed", and with
`answer` absent and `proceed` empty `sorted()` returns none for every message, so no stop is answered "proceed" and
the sorter's text reaches the core only through `Holds` (core.ts line 414). The held stop then takes
`coreReply` → `StopReply.stopReply`, the path an approved repo's stop takes in production; nothing in the gate runner
reads the switch. Approving the spec through its ask would avoid it, but needs an answered ask per repo, and the
journeys' `done.yaml` is the only spec these repos have.

The production caller is the hub's own: `Stop` → `StopReply.stopReply` → `StopJudging` → `GateRunner.stop`
(`packages/hub/src/gate-runner.ts`), which `core.ts` constructs with `budget_ms: 10_000`, `hold_ms: STOP_HOLD_MS` (60 s),
check slots of half the cores, and `stackStart` from the hub's `Stacks.expectedStart`. No `@deepbuild/gate` scheduler
entry (`simulate` and the like) is used. The clock is the hub's real one: these criteria give times in seconds, so the
check programs wait those seconds; no controlled clock is needed, and none is used.

What is read: deep-hook's reply to the Stop (its `systemMessage` line, a block's reason, any context), and the
hub's record through `events.read`: `run.started` (each run's `lane`, check, claim, commit), `run.finished`,
`stop.held` (the hold's total from deep-hook's stamp to the reply, its `snapshot_start` and `budget_cost`),
`verdict.made`, `stack.served`.

## The checks are Node programs (round 3)

Each check is `.deepbuild/checks/<name>.mjs`, run by the requirement's `command`, `node .deepbuild/checks/<name>.mjs`:
it waits the criterion's seconds, then passes, or fails printing why. Round 2's `.sh` scripts ran `sleep` and `grep`,
programs the run tracer can't see into (`packages/checks-command/src/shell.ts`, `untraced`), so every run ended
`uncounted` within about 50 ms. In the round-3 reading (i29x at 80f0a841c0) all six failures were that fault, none a
product gap yet:

- `#29.15a8ada5`: no `stop.held` within 30 s (BLOCKED). The wait for a stop's record is now 90 s, past the 60 s hold,
  so a hold that runs long fails at the test's own hold assertion.
- `#29.4cf8cbdb`: held 877 ms, both runs `uncounted` at about 50 ms.
- `#29.56a1a6f6`: the line read "not verified: R1 · INVALID 0/2", from the uncounted runs.
- `#29.3d25250a` red: held 720 ms, the runs uncounted. Green twin: no slow run of unit, the fast runs uncounted.
- `#29.49f59aaa`: the warm-up journey ran on its stack for 91 s and ended `uncounted`, so the setup BLOCKED.

Whether the "1 check running · about N min" lines (AC25, AC34) hold is still unread: the product gaps named under
"What is not proven" are unconfirmed until a run with counted checks.

## Criteria

| Criterion | Tests | Twins and what each breaks |
|---|---|---|
| `#29.15a8ada5` (AC2) a slow check leaves the claim pending and delivers its verdict when done | `lanes.test.ts`: lint (1 s) and a 15 s failing check; the reply comes before 10 s, says "says done", sends nothing back, and the slow check has no fast run and hadn't ended; then the slow run fails, the claim's FAIL verdict is made after it ended, counting that requirement FAIL, and the session's next prompt carries it, naming the check | `slow-check-in-fast-lane`: a check is admitted when it would start within the budget, whatever its time, so the stop waits 15 s for it; `slow-never-queued`: a turn end never queues the slow lane, so the slow check never runs and no verdict lands |
| `#29.4cf8cbdb` (AC20) one hold reply after both fast checks end, with the verdict as it stands then | `lanes.test.ts`: a 2 s failing and an 8 s passing check, both in the fast lane; one `stop.held`; the hold replies at 8 s or later, after the 8 s run ended; the newest verdict by the reply counts both (FAIL and PASS); the reply sends back naming the failing check, with no check counted as running | `replies-at-first-verdict`: the hold replies when the first admitted check ends, at about 2 s |
| `#29.56a1a6f6` (AC25) a 70 s check in the slow lane from the start | `lanes.test.ts`: lint (1 s) and a 70 s check; no fast run of it, the reply before 10 s, its line holding "1 check running · about 1 min" | `slow-check-in-fast-lane`: the 70 s check runs in the fast lane and the stop holds to 60 s |
| `#29.3d25250a` (AC26) the five-check stop on #42 | `lanes.test.ts`, two tests on 2 check slots: the red stop's fast lane is exactly the `on_base: fails` check, lint and typecheck, unit and the journey run no fast run and are the stop's `budget_cost`, the hold replies between 7 s and 12 s with the FAIL naming the check; the green twin admits the same three, starts unit and the journey in the slow lane at or after the hold's reply, and ends PASS on every requirement | `own-time-hold`: each check admitted on its own time against the 60 s hold (all five fast, the stop held to about 17 s, unit named); `definition-order`: the definition's order, so lint, typecheck and unit fill the budget and the `on_base: fails` check is left out (no FAIL); `serial-sum`: the checks' times added as on one slot, so typecheck is left out |
| `#29.49f59aaa` (AC34) a journey's lane sized with its stack's start | `stack.test.ts`: a warm-up claim starts the stack (install, migrate and seed of 30 s each, an app that takes about 2 s to its health check) and runs the 4 s journey; then a claim changing only `src/cart.ts` runs the journey in the fast lane with its verdict made by the reply and no check left running, and a green claim also changing `package-lock.json` runs it in no fast run, replies before 10 s, its line holding "1 check running · about 2 min" | `lane-without-stack-start`: the journey sized by its own runs alone, so the lockfile claim runs it in the fast lane and holds to 60 s; `every-start-step`: every start step counted whatever the keys, so the `src/cart.ts` claim's journey goes to the slow lane |

Every `find` in `twins/*/lines.json` occurs exactly once at the base (checked with `node -e`), and each twin keeps
the file type-correct under `noUnusedLocals`.

## Readings where the criterion leaves a choice

- **Expected time.** The design's expected time is "the median of its last clean runs or, before it has run, the time
  it took when drafted". A fresh hub has no runs, so for the checks of AC2, AC20, AC25 and AC26 the time is given as the
  drafted time, the requirement's `expected_ms`, which the hub carries to the gate runner. "A check whose last clean
  runs took 70 s" (AC25) is read so: its time is 70 s and its program waits 70 s. AC34's journey has no drafted time:
  its expected time is its own recorded run's, as the criterion says ("whose last clean runs took 4 s from its
  stack's health check to its end"). Note: `gate-runner.ts` prefers a check's `expected_ms` over its recorded runs
  (`c.expected_ms ?? expectedMs(...)`), the reverse of the design's order once a check has run; no test here depends
  on that, and it is reported, not tested.
- **"Checkout ready at 1 s".** The hub has no knob for the checkout's time. The scenarios hold for a snapshot and
  checkout ready anywhere in (0 s, 2 s]: each test reads `stop.held.snapshot_start` and skips as INCONCLUSIVE past 2 s,
  never passes.
- **"2 check slots"** is `DEEP_HUB_TEST_CORES=4`: the hub's slots are half the cores. AC20, AC25 and AC2 run with the
  same 2 slots, which their checks fit.
- **"At 8 s" / "holds to 17 s".** Real runs add the sandbox's overhead to each script's sleep, so AC26's red reply is
  held to [7 s, 12 s): after the 7 s check, and well short of the 17 s the `own-time-hold` twin takes.
- **"A stop on #42"** is a typed prompt naming #42 whose handed definition lists the five checks in the criterion's
  order; the definition is the same one #42's would be, without a work-item reading.
- **"Both checks counted in its line"** (AC20). A FAIL's line reads "sent back 1/3", with no count of checks. The test
  reads it as: the verdict the reply carries, the newest `verdict.made` by the reply, counts both checks' requirements
  (FAIL and PASS), the reply names the failing check, and no check is counted as still running.
- **"Delivers its verdict when done"** (AC2) is read as both the record (the claim's FAIL made after the slow run
  ended) and the session (its next prompt's reply carries the FAIL, naming the check), since Claude Code gets a late
  verdict at its next prompt.
- **The green twin's "every order gives the same verdict"** (AC26) is asserted as its fixed value: once every check has
  ended, PASS on all five requirements.
- **AC34's sessions.** The warm-up and the two claims are three sessions in the same worktree, one stop each, so each
  claim is the only one on its ask and the warm stack is the worktree's.

## Round 4: i29y's failures, read per test

i29y ran round 3 at 18c44c970b (main d42bedcf10): AC20 and AC26's red twin passed, four failed.

- **AC2 (#29.15a8ada5), BLOCKED: test fault.** The log holds only the throw, so it can't say what the stop was
  replied. What it does show: the test took 92.9 s, the 90 s wait for `stop.held` plus under 3 s for the hub, the
  session, the edit and the stop, so the stop was answered quickly. `stop-reply.ts` writes `stop.held` only for a stop
  judged as a claim, and a stop is judged against a locked definition. The test stopped as soon as the prompt was
  typed, without waiting for `definition.locked`, as the queue group's `lockedAfter` does. AC2 and AC34 were each
  the first test of their file, started together on a cold hub, where the lock comes last; AC20, AC25 and AC26,
  later in the file, found it locked. The test now waits for the definition to lock (`lockedAt`, BLOCKED after
  120 s) before the edit and stop.
- **AC34 (#29.49f59aaa), BLOCKED: test fault.** It's the same fault at the warm-up stop, the first in `stack.test.ts`,
  95.9 s in all. Each of the three sessions now waits for its own definition to lock (the first, second and third
  `definition.locked`).
- **AC25 (#29.56a1a6f6), at its assertion: product gap.** The reply came when lint ended, with the 70 s check never in
  the fast lane. Its line reads "says done 1/1 · 1 check running · 1 test · next: DeepBuild": the slow check is
  counted, but with no expected time, as "Readings" above foresaw. The issue's value stands.
- **AC26 (#29.3d25250a) green twin: test fault in its setup.** The reply wasn't sent back, and the fast lane ran as
  expected: lint, typecheck and the receipt check, and the receipt check's proof on the base. After that, no slow run
  started in 150 s. `stop-reply.ts` ends the turn, which is what queues the slow lane, only when the reply has no
  block. A stop's size and scope reading (`sizedAt`) is such a block. The green twin edits `src/receipt.ts`, but the
  draft named only `src/cart.ts` as the deliverable, so its stop changed a file outside the ask's scope. Both twins'
  #42 definition now names `src/receipt.ts` and `src/cart.ts`. The failure message now carries the reply, so if the
  slow lane still doesn't start, the next run tells a product gap from this.
- Every `stop.held` BLOCKED now names the stop hook's exit code and reply, the count of each kind of event in the
  record, and the tail of the hub's stderr. The next run can then tell a stop that was never held from a hold the hub
  didn't record.

## Redraft: the green #42 twin's base failure names its assertion

A dispute from the Spark run (i29p6): the green twin's reply read "not verified: R5 · INVALID 2/5". I agree with it, on
the design's Fail before, pass after: a fix's check proves the fix "only when the test IDs the claim's run passed
were collected on the base and at least one of them failed there on an assertion its check names". Under Failing on
an assertion, a check with no `asserts` list names "any expect or assert line in its own test files". The round-4
receipt check was a bare program that exited 1. It had no test IDs and no assertion, so its base run proved nothing,
the check was INVALID, and a fast lane that isn't green queues no slow run (#29's Scope).

Only the green twin changes. Its receipt check (same path, `.deepbuild/checks/receipt.mjs`, same 7 s, same text) is
now a node:test file, run as `node --test`. Its one test asserts with `assert.ok` that `src/receipt.ts` shows
`$18.01`. So on the base (`$18.00`) it fails at that `AssertionError`, a line in its own file, and on the claim's
commit it passes. The red twin and every other test are as they were.

## What is not proven

- No test was run here. They need the built CLI (`packages/cli/dist/main.js`) and `target/debug/deep-hook`; the
  parent's run decides. Each twin is a source edit of `packages/hub/src` (or `stacks.ts`), so the hub's build must be
  remade with it laid.
- AC34 depends on env-local starting the sample app in the platform sandbox (an app run by `node` from its absolute
  path, a file database for the seed) and takes about two and a half minutes for the warm-up's 90 s of start steps.
  AC26's journey runs on the same environment with no start steps.
- Product readings, unverified until the run: the reply's line for a slow check is read from the record at the reply
  (`verdict-chat.ts`), where a check still to start may count as running with no expected time, or as queued; and
  the slow lane's expected time for the line (`runs.ts` `needs.expected_ms`, from the pump) carries no stack start.
  If either holds, AC25's or AC34's "1 check running · about N min" fails on the base: that is a product gap to
  report, and the tests keep the issue's values.
- The median-of-runs path for a check that also has a drafted time, and the Scope's clause "when check slots run
  short, `on_base: fails` checks take slots first" beyond the fast lane's admission order, are not tested here.
