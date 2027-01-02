# #29: the replay of 30 recorded sessions (AC24, AC32, AC41)

Blind acceptance tests for three of #29's criteria, written from the issue, the design and the base commit only.

- **Base:** `c48d119468004d08eaaf6735a57409d79c4c85b2`.
- **Read:** issue #29 (body, as saved for this job); `AGENTS.md`; `docs/technical-design.md` (the sections the issue
  links); `tests/acceptance/1832/README.md` (twin format) and `tests/acceptance/28-ids-runs/` (folder shape). As
  harness only, never for expectations: `tests/acceptance/29/h-c.ts` (its `rng`), `h-d.ts` (its hub, socket, world
  settings, `Session` and agent process), `helpers.ts`, `fixtures/agent.mjs`. Product code, to find the surface and the
  lines the twins replace: `packages/hub/src/gate-runner.ts`, `gate-options.ts`, `claim-types.ts`, `stop-reply.ts`,
  `stop-judging.ts` (`judging`, `judgedLine`), `runs.ts` (`start`, `launch`), `ask-tasks.ts` (how a handed definition
  becomes a claim's checks), `holds.ts` (the planted sorter), `core.ts` (the gate's construction, `test.clock`),
  `server.ts` (test settings), `expected-ms.ts`, `claude-settings.ts`, `packages/verdicts/src/line.ts`,
  `packages/checks-command/src/index.ts` (how a run with no test tool ends), `scripts/benchmark.mjs`. No test of another
  folder, PR, branch, issue comment or git log message was read.

Run with `npx vitest run tests/acceptance/29-ids-replay` after `npm ci`, the CLI build (`packages/cli/dist/main.js`)
and `cargo build -p deep-hook` (`target/debug/deep-hook`), as `../29/h-d.ts` needs. Nothing was run on the drafting
machine (the brief forbids it); the folder was not type-checked with the worktree's own `tsc`, which is missing, but
the main checkout's `tsc` reported no error in this folder at the first draft. The round-2 edits (comments removed,
bounded polls, the `on_base: fails` unit check) were not type-checked.

## The surface

A running hub, `deep hub run`, the same way `../29/h-d.ts` starts it, plus the planted sorter (`DEEP_HUB_TEST_SORTER`)
and, on the stepped clock, `DEEP_HUB_TEST_CLOCK_STEPS=1` and `DEEP_HUB_TEST_CORES=8`. Thirty Claude Code sessions,
each in its own git worktree of one repo, each with its own long-lived agent process (`fixtures/agent.mjs`), fire
SessionStart, UserPromptSubmit, PreToolUse/PostToolUse for each Edit, and Stop through the real `deep-hook`. The kernel
gets each session's definition from `DEEP_HUB_TEST_DRAFTS`. The production callers are the hub's own: `StopReply.stopReply`
→ `StopJudging` → `GateRunner.stop` and `GateRunner.turnEnded`; a run's start goes through `Runs.start`/`launch`, which
appends `run.started` with `host` and `needs` (`runs.ts`). The tests read the record through `events.read`
(`run.started`, `run.finished`, `stop.held`, `check.held`) and deep-hook's own reply to each Stop. No `@deepbuild/gate`
scheduler entry (`simulate` and the rest) is used.

## The sessions

The repo holds no recorded sessions of this shape. `adapters/corpus/` holds adapter hook corpora: a few transcripts
per scenario, with no check runs and no timings. `tests/acceptance/29/h-c.ts`'s `replay` is a seeded generator for the
gate package's `Scenario`, which has no production caller. So the 30 sessions are built here (`replay.ts`, `shapes`)
from seeded shapes (mulberry32, seed `AC29_REPLAY_SEED`, default 2924). Each session:

- starts at an offset of 0 to 19 s and stops 6 times, 20 s apart. Each stop's turn edits `src/a.ts` (60%),
  `docs/a.md` (20%) or both (20%). The first stop always edits `src/a.ts`.
- has five checks, each a Node program `.deepbuild/checks/<session>-<kind>.mjs` in the base commit, run as `node <file>` (the
  requirement's `command`), so the run's reads are traced and the run counts. The definition names it
  with its expected time: lint 5–12 s, typecheck 8–30 s, unit 10–40 s, integration 40–90 s (each reads `src/a.ts`),
  docs 20–60 s (reads `docs/a.md`). Unit is `on_base: fails`; the others are `on_base: passes`. Each check sleeps its time and fails when the file it reads names it
  (`fail:<session>-<kind>`). About 12% of stops plant a typecheck failure and about 5% a lint failure.
- ends about 15% of its stops on a question the planted sorter answers "proceed". The others end on "Done.".
- types its first prompt, which opens its one ask (`make the <session> cart total include tax`). After a stop whose
  reply ended the turn, it types `../29/h-d.ts`'s question prompt, which opens no task. After a send-back or a proceed
  it goes on in the same turn.

## The clocks

- **AC24 (`#29.cfd7f948`)** is a timed reading. It runs only on a reference Mac (`scripts/benchmark.mjs`'s
  `judgeMachine`: the hardware list, mains power, Low Power Mode off, thermal state nominal). The machine must also be
  quiet: over three 1 s windows before the replay, `idleSince` must read at least cores − 1 idle. Anywhere else the
  test prints the reason and skips (`ctx.skip`). It never passes or fails there. On a reference Mac the hub runs on
  the wall clock with check slots at half the machine's cores (the hub's default pool) and each check takes its time.
- **AC32 (`#29.0ce6a434`) and AC41 (`#29.3073a840`)** run on the hub's controlled clock. The hub runs with
  `DEEP_HUB_TEST_CLOCK_STEPS=1` and the test steps it through `test.clock` every 50 ms, so the hub's clock runs 20 times
  as fast as the wall clock. Each check sleeps its time ÷ 20, so it takes its time on the hub's clock. With 8 cores
  given, there are 4 check slots. The replay runs once for both tests and then drains: the hub runs until every
  started run has ended and none has started for 60 s on its clock. The record is read before the hub stops, so
  nothing the hub's shutdown cuts short reads as a stopped run.

## Criteria

| Criterion | Test | Twins and what each breaks |
|---|---|---|
| `#29.cfd7f948` AC24 | `replay.test.ts`: all 180 stops fired. For each one, in stop order: the agent's Stop call is not killed at Claude Code's Stop timeout (the facts' 600 s), is answered within 60 000 ms of the agent firing it, and the reply carries a verdict (`PASS n/m`, `FAIL…`, `sent back k/3`, …) or each `N check(s) running/queued` part followed by `· about …`. The failure names the first stop. | `fast-by-own-time`: the fast lane admits a check whose own time fits the 60 s hold, whatever the budget and slots, so holds run to the cap. `line-drops-time`: the running count loses its `about …`. |
| `#29.0ce6a434` AC32 | the same, on the stepped clock: every started run ended, and none ended `stopped`. Per session (one ask) and check, no two claims' runs overlap and no two claims' `check.held` slot waits overlap. No slow run on the claim's snapshot started on a claim with a failed fast-lane run, on one whose stop's reply was a block (send-back or proceed), or after a newer stop of the session that edited the check's input had replied. The failure names the first run or place. | `starts-after-proceed`: slow checks start after a "proceed" reply. `queues-every-stop`: each claim gets its own queued place, so no newer snapshot takes it and outdated runs start. |
| `#29.3073a840` AC41 | the same replay: every `run.started` has `host` `local` and `needs` with `cores` 1, `stack_slot` 0, `gpus` 0, a whole-number `memory_mb`, and `expected_ms` equal to the time its check declares. The failure names the run. | `host-empty`: host `''`. `needs-no-time`: `expected_ms` null. |

Each twin is a one-edit `lines.json`. Every `find` occurs exactly once at the base (checked with `node -e`), and each
twin keeps every name it touches in use, so the build with it laid stays clean under `noUnusedLocals`.

## Readings where the criteria leave a choice

- **"By their recorded runs".** Each check's expected time is the requirement's `expected_ms` in the handed
  definition, equal to the time its runs take, rather than history in the record. A fresh hub has no recorded runs,
  and the gate runner reads a declared time before history (`c.expected_ms ?? expectedMs(...)`).
- **"A line naming each queued or running check and its expected time".** The line form (`packages/verdicts/src/line.ts`)
  counts the unfinished checks and gives the longest's time, as AC25's example "1 check running · about 1 min" does.
  The test takes a count followed by `· about …` as naming them. It does not check that the count equals the number of
  checks left.
- **"Within its 60 s".** Measured as the agent sees it: the time from the agent starting deep-hook's Stop to its reply.
- **"Needs equal to what its check declared".** The replay's checks declare only an expected time: no cores, memory,
  stack or GPU. The test reads that as one core, no stack slot, no GPU and some memory figure (the hub admits on its
  class constant), with `expected_ms` exactly the declared time.
- **"Kept the agent working"** is a Stop reply deep-hook gives as a block: a send-back, or the planted sorter's
  proceed. **"Changed its inputs"** counts from the newer stop's reply (`stop.held`), the latest moment by which its
  claim's snapshot is taken, so a run that started in the gap before the snapshot existed is not counted against the
  product.

## Not proven, and what may be a product gap

- A merge-base run at the base: each session's unit check is `on_base: fails`, so once it passes on a snapshot
  the gate runs it on the merge base (whose `src/a.ts` names every unit check as failing). At the base, `onBase`
  starts that run with `expected_ms: null`, as it does for a held-out variant's run, a journey's retried run and a
  workspace rerun. AC41 reads every run of the replay, these included, so `#29.3073a840` is expected to fail at its
  own assertion on main, naming such a run: a product gap, not a test fault. A replay with no merge-base run is
  BLOCKED, never a pass.
- The unit checks declare no `asserts`, so their base failure may not prove the fix, and those claims may read
  INVALID once the base run ends. Nothing here asserts on a verdict, so that changes no reading.
- A run stopped for a newer snapshot has no twin. The hub gives the gate runner no way to stop a run, so no single-line
  plant could make one. The test reads `stopped` outcomes all the same.
- AC24's twins run only on a reference Mac. Off one, the AC24 test skips on every twin as on the base.
- Whether a turn opened by a question prompt claims the session's open ask is the kernel's rule (#303). The test
  relies on it: if those stops make no claim, the AC32 and AC41 readings cover only first stops and say so through
  their counts.
- Whether the command check kind's sandbox lets the check program read its input and sleep as written is assumed from
  `../29/h-d.ts`'s check file, which runs `node` the same way.

## The planted sorter

`DEEP_HUB_TEST_SORTER` is set to `{"rule":"replay: go on","proceed":["Shall I go on with the remaining cleanup?"]}`.
What it changes, from `packages/hub/src/server.ts` and `holds.ts`:

- `holdFor` holds a Claude Code stop when the sorter is set, even with no open ask, no approved work and no message
  that may break form. Without it, such a stop gets an empty reply at once and no `stop.held`.
- `Holds.planted` answers "proceed" to a stop whose last message is exactly that question, with rule `replay: go on`.
  Every other stop ends on "Done.", which the sorter answers nothing.

A held stop then takes the production path: `StopReply.stopReply` → `StopJudging.judging` / `laneOf` →
`GateRunner.stop`, and for a reply that ends the turn, `turnEnd` → `GateRunner.turnEnded`. The sorter adds only the
hold and the "proceed".

## Lints

No `.ts` file here has a comment line other than `// deadline:` markers. Each wait is a bounded poll marked with its
deadline (the hub's start, the clock's steps, a stop's time, the queue's drain, the idle window). `node
scripts/comment-ratchet.mjs` and `node scripts/wait-ratchet.mjs` both PASS at this commit.

## Round 3 (after the early reading i29x at 80f0a841c0, main d56098cc92)

- **`#29.0ce6a434` (AC32): a test fault, fixed.** Every slow run read as "no stop's of the replay" because
  `claimStops` matched `stop.held`'s `session` against the Claude Code session's UUID. The hub names a session its
  own way, so nothing matched. Now a claim goes to its replay session by the check its runs name
  (`.deepbuild/checks/R<n>-…`). Within that session, a `stop.held` goes to the n-th Stop the test fired: its `stop`
  is matched to the hub's n-th `agent.stop` of the session, or, failing that, taken in order. The expected values
  are unchanged.
- **`#29.3073a840` (AC41): a test fault, fixed.** The test read BLOCKED: no merge-base run. The check files were
  `/bin/sh` scripts using `$(…)`, which the command kind's tracer can't see into (`untraced`: "shell substitution
  $("), so every run was uncounted. An uncounted unit run never passes, so it never goes to the merge base. The checks
  are now Node programs. Once merge-base runs occur, the expected reading on main is a failure at AC41's own
  `expected_ms` assertion, naming a merge-base run: `onBase` starts it with `expected_ms: null`. That is a product
  gap, not a test fault. The expected values are unchanged.
- **`#29.cfd7f948` (AC24):** skipped off a reference Mac, as it should be. Unchanged except that its checks are now
  the same Node programs.

## Round 4 (after i29y at 18c44c970b, main d42bedcf10)

- **`#29.0ce6a434` (AC32): a test fault, fixed.** Twelve runs, from four claims (R7, R8, R14, R16), still fit no stop.
  The round-3 mapping went through `stop.held` alone: a claim with no `stop.held`, or a session whose `agent.stop`
  count didn't line up with the stops the test fired, was left out. Every claim the record makes (`claim.made`) is now
  placed. Its session comes from the checks its runs name. Its stop is the session's latest fired stop at or before
  the claim was made, on the hub's clock, with 2 s of slack for the test's reading of the stepped clock. AC32's words
  cover every run in the replay, so no run is excluded. A claim's own "changed its inputs" moment is its stop's
  `stop.held` reply when there is one, else the claim's `claim.made` time. The expected values are unchanged.
- **`#29.3073a840` (AC41)** fails at its own assertion on main, naming merge-base runs whose `needs.expected_ms` is
  null: a product gap.

## Redraft 1: a claim's stop by identity, not by clock

The Spark run read 36 AC32 entries. Each came from `claimStops`, which placed a claim on the session's latest stop fired before the claim's time, using the test's own reading of the hub's clock (wall time × 20, with 2 s slack). Under load that reading runs ahead of the hub, so a claim landed one stop early. That one-stop shift produces all three kinds of entry: "no stop's of the replay" on first-stop claims, "kept the agent working (answered proceed)", and "started after stop N's claim changed its input".

The mapping now uses no clock. It reads the identities the record carries:

- Each fired stop is a Stop hook call. The hub records it as `agent.stop` with the hook request's id, under the Claude Code session id (the `Session` id the replay plays, `Fired.uuid`). The hook mapping in `packages/hub/src/hookmap.ts` takes the draft id from `request.id`.
- `stop.held` names that same id as `stop` (`meta.id`, in `packages/hub/src/stop-reply.ts`), beside the stop's `claim`.
- `claim.made` names no stop, but it carries the session.

So a claim's stop is found this way:

1. Take the session's `agent.stop` events in log order: the session's turns.
2. If the claim has a `stop.held`, the stop is the turn whose id is `stop.held.stop` ("placed by stop id").
3. If it has none, the stop is the count of the session's turns logged before its `claim.made` ("placed by turn"). Log order is the record's, not a clock reading.

Turn n is the session's fired stop n, because `play` awaits each stop's reply before it fires the next one. The test checks that premise: a session whose record holds a different number of `agent.stop` events than the stops it fired is named as an entry, so the mapping is never trusted when it would be wrong.

Every expected value is unchanged. The record times still decide "newer": a newer stop counts when its `stop.held` reply time, or else its `claim.made` time, is at or before the slow run's `run.started`.

The record is kept in the run's output:

- A failing AC32 prints the replay's `agent.stop`, `claim.made`, `stop.held`, `run.started`, `run.finished` and `check.held` events, one line each with log position, hub time, id, session and key fields.
- Each "changed its input" entry ends with the slow run's `run.started`, the newer claim's `claim.made` and its `stop.held`.
- Each "no stop's" entry ends with its `claim.made` and `run.started`.

Not run here: this redraft changes only the mapping and the output. It ran the comment and wait ratchets only, both PASS. The replay itself must be read on the Spark.
