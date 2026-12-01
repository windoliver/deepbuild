# Acceptance tests for #3924: a stream consumer never resumes past an event a power cut dropped

Written first, blind, by a job that never saw an implementation of #3924: no other branch, commit, worktree, pull
request, transcript or note. The implementing agent doesn't edit these files (AGENTS.md, Proof). A dispute goes to a
blind redraft of this job.

## What this job read

- Issue #3924 as handed to this job: its body, Fix direction and one checkbox criterion. Not its `reports/` and `out/`
  files, which aren't in the repo, and not #1578.
- `AGENTS.md`.
- `docs/technical-design.md`: One event log, with tables built from it; the App API row of The other interfaces (the
  live event stream, `log_pos`, the start ID); "Reads and writes a slow link can afford" (a scoped subscribe, the
  reply that says to read a fresh snapshot, the head, the frame that marks reaching it); Fault injection (the test
  VFS and power cuts); Dogfooding and Wrong programs.
- The base, commit `eeb6c1eef` (origin/main): `packages/record/src/storage.ts` and `index.ts` (which commits are
  `synchronous=FULL`), `packages/hub/src/server.ts` (`stream.subscribe`, the hook's acknowledgement, the roles),
  `log-reads.ts` (the stream and its scoped replay), `vfs.ts` and `wire.ts` (the test VFS, `DEEP_HUB_TEST_VFS`),
  `hub-readings.ts` (`test.load`), and `scripts/proof-change.mjs`, `proof-runs.mjs`, `comment-ratchet.mjs`,
  `wait-ratchet.mjs`, `lanes-lists.mjs` and `alone-lint.mjs`.
- For their conventions: `tests/acceptance/16` (the crash suite's hub, hooks and cut), `1575` (a scoped subscribe),
  `3459` and `3919`. This suite imports nothing from them; `helpers.ts` holds its own copies of what it needs.

## Criterion

> A stream consumer subscribing with durable delivery (or reconnecting after a power cut with `after > head`) either never receives un-synced stream events or receives an explicit snapshot-rebuild response when its cursor lies past the reopened record's head.

Its ID is `scripts/proof-change.mjs`'s `criterionId`: `#3924.39841d6f`. Every test's name and every assertion's
message starts with it.

The criterion is an either/or, and the suite passes a program that does either:

- **(a)** the consumer is never handed a stream event a power cut can still drop, or
- **(b)** a consumer that subscribes again after the cut with the cursor it holds, which lies past the reopened
  record's head, is told to read a fresh snapshot instead of being subscribed.

## Tests (`feed.test.ts`)

| Test | What it does | What it asserts | On the base |
|---|---|---|---|
| `#3924.39841d6f a consumer handed a stream event that a power cut then dropped is told to read a fresh snapshot when it subscribes again after its cursor, unless it was never handed one` | A hub under the test VFS. A session starts; a FULL commit follows; a consumer subscribes scoped to the session; the session's next hook appends a stream event; power is cut. A hub starts on the same root. The consumer subscribes again after the last `log_pos` it was handed. | One of three outcomes is named: `handed nothing the cut dropped` (every event the consumer was handed is in the reopened record), `told to read a fresh snapshot` (the reply's `snapshot` is `true`), or `subscribed as an ordinary resume`. The last fails. | Fails at the `expect`: the consumer holds the `tool.before` the cut dropped, and its subscribe after that position is answered `{"subscribed":true,"after":…,"start":…,"head":…}` (`server.ts:1241`; `log-reads.ts:154-163` never compares `after` with the head). |
| `#3924.39841d6f control: after a power cut a consumer whose cursor is an event the reopened record holds subscribes again as before and is sent the session's next event once it is durable` | The same scene up to the cut. A hub starts on the same root under the test VFS. A consumer that kept only the session's start, which a FULL commit followed, subscribes after that position; the session's next hook is sent and a FULL commit follows it. | `{ lost: 'nothing', subscribed: true, snapshot: false, next: true }`: the start is in the reopened record, the reply subscribes and doesn't say snapshot, and the next event's frame arrives. | Passes. |
| `#3924.39841d6f control: after a clean stop and start, which lose nothing, a consumer subscribes again after its cursor as before and is sent the session's next event once it is durable` | The same scene, ended by a clean stop (SIGTERM) instead of a cut, then a start under the test VFS. The consumer subscribes after the last `log_pos` it was handed; the session's next hook is sent and a FULL commit follows it. | The same four readings: nothing it was handed is missing, it is subscribed, not told snapshot, and gets the next event. | Passes. |

Three tests, no subtests. The first is the criterion's; it must fail on the base at its `expect`. The two controls pass
on the base and are there for the wrong fixes below.

## The surfaces under test

Everything goes through a real hub process (`node packages/cli/dist/main.js hub run`, `HOME` a temp folder) and its
socket. Nothing of the record or the log is mocked, and no private field is read.

- **The stream:** `stream.subscribe` with `after` and the scope `{"kind": "session", "session": <id>}`, as an `app`
  connection; its reply (`subscribed`, `snapshot`); its event frames (`event.id`, `event.log_pos`); the frame that
  marks reaching the head (`caught_up`).
- **The log:** `events.read`, as a `cli` connection, for what the reopened record holds.
- **Hooks:** `hook.request@1` lines sent straight to the socket as deep-hook sends them (a `SessionStart`, then
  `PreToolUse`), so nothing is spooled and a dropped event has no second copy.
- **The power cut:** the design's test VFS (`DEEP_HUB_TEST_VFS`). Under it the ledger lives in memory and only what a
  FULL commit made durable reaches `ledger.db`, so a process ended as by kill -9 loses exactly every NORMAL commit
  after the last FULL one (`vfs.ts`). The VFS writes the durable image at each FULL commit only when a cut is set up,
  so the suite sets one up at a point no run reaches (`cutAfter: Number.MAX_SAFE_INTEGER`) and ends the hub itself
  with SIGKILL, by the PID it started, once the consumer holds its frames. The VFS's own cut is the same signal.
- **A FULL commit on demand:** `test.load` with `verdicts: 1`, which the hub serves only under the test VFS: one
  `verdict.made`, each in its own `synchronous=FULL` commit, as #16's crash suite makes them.

## Readings this job picked

- **Which consumer.** A scoped subscribe: the reader the design gives a "read a fresh snapshot" reply to, and the
  issue's phone or channel. The app's own subscribe (no scope) is not tested: its reply has no snapshot shape in the
  contract, and the design gives it the start ID instead.
- **"An explicit snapshot-rebuild response".** The reply the contract already has for a scoped subscribe that can't be
  replayed: `snapshot: true` in the result (at the base `{subscribed: false, snapshot: true, after, start, head}`).
  Only `snapshot === true` is asserted. A new start ID alone is not counted: the base already sends a new one at
  every start, clean or not, and the issue was found on that base.
- **"Subscribing with durable delivery".** The suite sends no new parameter; the design and the wire name none. A fix
  that keeps un-synced events only from subscribers that ask for it by a new parameter, and leaves a scoped subscribe
  as it is, fails the first test unless it also does (b). That is a dispute for the blind redraft.
- **"Handed".** Every event frame the consumer's connection carried until the hub's end, on two subscriptions of the
  same scope: one made before the event was appended (live), one made after it (replay). Either path handing over an
  un-synced event counts.
- **"Its cursor".** The largest `log_pos` among those frames, as the design's consumer keeps it.
- **"The reopened record's head".** Not read as a number: the hub appends its own start events from the next block of
  positions, so the head a later reply names is past the cursor. The test reads instead whether the reopened record
  holds each event the consumer was handed (`events.read` from 0).
- **How the test knows the consumer has what the base would hand it, without waiting for time to pass.** After the
  hook is acknowledged, an `events.read` on another connection returns: at the base a read waits for every hook
  acknowledged before it and for its commit. The consumer's second subscription is made after that, and its
  `caught_up` frame ends the wait. If that frame never comes (the wait is bounded at 60 s), the test goes on with
  what was handed, so a hub that holds the frame back until the head is durable is not failed for it.
- **Up to three scenes.** A FULL commit of the hub's own between the event's commit and the cut would make the event
  durable, and the scene would show nothing. The first test repeats the scene, at most three times, until the cut
  drops an event the consumer held; a program that never hands one over runs all three and passes. This is a search
  for the scene, never a retry of an assertion.
- **The restart.** In the first test the hub restarts on the real file storage, as #16's crash suite does after a
  cut. In the controls it restarts under the test VFS, since they need `test.load` for a FULL commit.
- **"Once it is durable" in the controls.** After the later hook an `events.read` returns and then `test.load` commits
  FULL, so a program that feeds consumers only up to the FULL watermark sends the frame too.

## Wrong programs

- The first test's wrong program is the merge base.
- The controls pass on the base, so each needs a planted wrong program (`twins.json`, `twins/<name>/lines.json`),
  which is the implementing agent's to add against the lines of the change; this job never sees them. Two that this
  job has in mind, each the work with one fault:
  - **Snapshot at every resume**: a scoped subscribe with `after` above 0 is always told to read a fresh snapshot.
    Both controls fail (`subscribed: false, snapshot: true, next: false`); the first test passes.
  - **Snapshot after any start that follows a cut**: every scoped subscribe after an unclean start is told to read a
    fresh snapshot, whatever its cursor. The cut control fails; the clean-stop control passes.
  - A third, for a fix of kind (a): **frames never released**: a consumer is sent nothing after its replay. Both
    controls fail on `next: false`.

## How to run

```sh
npm ci && npm run build --workspaces
cargo build --locked -q -p deep-hook
NO_COLOR=1 node node_modules/vitest/vitest.mjs run tests/acceptance/3924/ --no-file-parallelism
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/3924
```

Node 24. The hub runs from `packages/cli/dist` and takes deep-hook from this checkout's `target/`, so `lane.json`
runs the folder alone (`binary`). Every hub gets `HOME` under `/tmp/dh3924-*`, `DEEP_HUB_TEST_CONFIRM` set to a
program that says no, and no `DEEP_`, `XDG_`, `CLAUDE`, `CODEX` or `GIT_` variable of the run. Each test stops only
the hubs it started, by PID. The only timers bound a wait (`// deadline:`); no assertion reads a clock.

## Not run by this job

This job was read-only on a machine where one build or test job runs at a time, so it ran nothing: not the suite on
the base, not `tsc`, not the lint ratchets. The base run and `BASE-FAILURE.txt` are the parent session's. Not checked
anywhere yet: that the two controls pass on the base, in particular a hub starting under the test VFS on a ledger an
earlier test-VFS hub left (after a cut, and after a clean stop), which no other suite does; a run on Linux; a run on
any program that fixes #3924.

## Not tested here

- The app's own subscribe (no scope), `events.read` and the other reads: whether they show un-synced events.
- What the consumer does with the snapshot reply, and that no frame follows it.
- The `head` and `start` a reply names, and whether the start ID changes only after a lost tail.
- A torn write, a cut at each numbered write point, and a consumer on another machine.
