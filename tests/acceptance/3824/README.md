# Acceptance tests for #3824: a canvas core reply names the call it answers

Written first, blind, from issue #3824 as it read on November 29, 2026 (Scope, five acceptance criteria, Proof), the
design section it links (`docs/canvas-primitives.md`, Liveness and recovery) and base commit `20f3f9994`
(`origin/main`), by a job that never saw an implementation; none existed. The implementing agent doesn't edit these
files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding). Lean: one test per
sentence a criterion makes, seven tests, five hubs.

## Files

| File | Criterion | What it runs |
|---|---|---|
| `ac1-refused.test.mjs` | `#3824.72cbdd8d` | one hub, a test core whose third reply repeats the ID of the call before it: the pending calls' answers, the core's end, the next call's fresh core |
| `ac2-extra-line.test.mjs` | `#3824.1fb133b0`, `#3824.068bf5e8` | one hub, a test core that prints one extra line after its third reply: calls four and five |
| `ac3-swallowed.test.mjs` | `#3824.1eb29bfc`, `#3824.068bf5e8` | one hub, a test core that swallows its second reply: the swallowed call's answer, and the calls after it |
| `ac3-limit.test.mjs` | `#3824.1eb29bfc` | the same core: the swallowed call's answer against the 2 s presentation limit, with the machine's load. A timed file |
| `ac4-reading.test.mjs` | `#3824.7c0e3198` | one hub, four test cores in turn: one that leaves by itself, two ended for a reply under another ID, one that still runs; the record's readings |
| `test-core.mjs` | | the test core: the base core's line protocol with one fault, given by the test |
| `canvas-boundary.mjs` | | the preload that puts the test core in the canvas executable's place, in the hub's process |
| `helpers.mjs` | | the hub, its control socket, the test cores' reports, the bounds and the judges |
| `lane.json` | | the folder runs alone; `ac3-limit.test.mjs` is timed |
| `BASE-FAILURE.txt` | | each file run once on the base: every test's failing assertion |

Criterion 5 (`#3824.068bf5e8`, "Planted: a hub that pairs by arrival order fails criteria 2 and 3") has no test of its
own: it is the tests of criteria 2 and 3 run on the planted hub. The three untimed ones start their names with both
IDs, their own and criterion 5's, so each is a tagged test of criterion 5 too: a `twins.json` that maps
`#3824.068bf5e8` to the planted hub's twin names that twin for those three tests (`proof-runs.mjs` reads a test's
twins by the tags in its name), and their failures on it count for criterion 5. The merge base pairs by arrival
order as well, and the same three fail on it.

## What was read

- The issue, and of #241 (the epic), #806 (what it depends on), #1803 and #2122 only their words.
- The design: `docs/canvas-primitives.md`, Liveness and recovery, and Admission and latch for the 2 s
  (`deep_show → presented | refused | not_presented(hidden | timeout)` within 2 s). `docs/technical-design.md`:
  Criteria to tests, Wrong programs. `docs/parallel-proof.md`: a suite's own lane file, and the timed list. AGENTS.md,
  CONTRIBUTING.md, GLOSSARY.md.
- At the base, for surfaces and never for expected values: `packages/hub/src/canvas.ts` (`Canvas`: `start`, `send`,
  `call`, `gone`, `canvasCore`, `why`), `hub-canvas.ts` (`canvasCall`, `canvasWorld`, `named`), `hub-control.ts` (the
  `canvas.*` methods), `server.ts` (who may call them, the ready line, `stream.subscribe`, `events.read`),
  `core-worker.ts` (`answer`, `asRefusal`), `wire.ts` (`refuse`, `Refusal`), `paths.ts` (`deepHook`), `products.ts`
  (`secure`), `guards.ts` (`addGuards`), `gate-runner.ts` (`reading`), `runs.ts` and `numbers.ts` (the readings a hub
  records); `crates/deep-show/src/canvas_side.rs` (`serve`, `play`, `answer`) and `main.rs` (the canvas command's
  lines, `bad_input`); `packages/contracts/schemas/reading.recorded@1.json`;
  `packages/hub/test/canvas-hub-failure.test.ts`, `canvas-2122-boundary.mjs` and `hub.ts`; the suites `2122/` (its
  canvas files), `806/` (how it holds 2 s), `26/helpers.ts` (the socket, `events.read`), `3611/`, `3262/`, `3698/`,
  `3697/` (twins), `3689/`; `scripts/proof-change.mjs` (`criterionId`, `tagsIn`), `proof-runs.mjs` (`atAssertion`,
  `twinsOf`, `twinOverlay`), `wait-ratchet.mjs`, `comment-ratchet.mjs`, `lanes-lists.mjs` (lane files), `lanes.mjs`
  (`testPaths`, the alone reasons), `benchmark.mjs` (`judgeLimit`), `throttle.mjs` (its header).
- Nothing else: no other branch, worktree, pull request or note, and no run of the work.

## How to run

```sh
npm ci --ignore-scripts                # once, if node_modules is missing
npm run build --workspaces             # the hub is the built CLI's
cargo build --locked --bin deep-hook   # a hub doesn't start without it; no deep-show is needed

node scripts/throttle.mjs test --wait 60 -- node --test --test-reporter=spec tests/acceptance/3824/ac1-refused.test.mjs
node scripts/throttle.mjs test --wait 60 -- node --test --test-reporter=spec tests/acceptance/3824/ac2-extra-line.test.mjs
node scripts/throttle.mjs test --wait 60 -- node --test --test-reporter=spec tests/acceptance/3824/ac3-swallowed.test.mjs
node scripts/throttle.mjs test --wait 60 -- node --test --test-reporter=spec tests/acceptance/3824/ac3-limit.test.mjs
node scripts/throttle.mjs test --wait 60 -- node --test --test-reporter=spec tests/acceptance/3824/ac4-reading.test.mjs
```

macOS or Linux, Node 24.22, `ps`. Each file starts one hub: `node packages/cli/dist/main.js hub run` from this
checkout, with `HOME` a folder of the test's own under `/tmp/dh3824-*` (a hub's socket path must fit in 104 bytes), so
its root is `~/.deepbuild` there and the real one is never touched. A hub runs `deep-hook` from its checkout's
`target/` as it starts; with none built a test reads `BLOCKED`, with the hub's own line. No file starts cargo, builds
anything or uses the network. Every process is stopped by its PID: the hub by the test that started it (SIGTERM, after
15 s SIGKILL), and each test core the hub started that the process table still holds. The folder is removed.

On the base the five files took 51 s of test time, three of them 16 s each, which is this suite's 15 s bound on an
answer the base never gives. On a throwaway guess at the work (What was run) they took 4 s together, at a
one-minute load of 106 on 18 cores. A test's own limit is 5 minutes; a hub has 120 s to say it is ready.

## The world and its setup

**A real hub, with only the canvas executable substituted.** The hub starts with
`NODE_OPTIONS=--import=<this folder>/canvas-boundary.mjs`, as `packages/hub/test/canvas-hub-failure.test.ts` starts
its own with `canvas-2122-boundary.mjs`. In the hub's process and its core's thread the preload makes
`existsSync(<checkout>/packages/hub/dist/deep-show)` true and turns a spawn of that path into
`node test-core.mjs canvas`, with the hub's own arguments and pipes. `Canvas`, its lines, the control socket, the
core's thread and the record are the hub's own.

**The caller** is a `cli` connection on the hub's socket holding the root's control token, as `deep` holds it. Each
call is `canvas.revisions {doc}`, which the hub plays as the canvas call `{call: "revisions", doc}` and whose result
is the canvas core's reply, as it is. Each call names a document of its own (`one`, `two`, …), none in the record, so
by the base's `canvasWorld` the world the hub sends doesn't change between two calls of one core. The calls are named by the order in which a
test makes them; where a criterion counts replies, the test core counts the call lines it read.

**The test core** (`test-core.mjs`) is the base core's line protocol: it reads one line and prints one answer line, in
the order read, whatever the line holds: `{ok: true}` to a world, `{ok: true, reply, presented: null, held: 0}` to a
call, `{ok: false, code: "bad_input"}` to a line that is neither or can't be read. Its reply to a call says which call
it was made for and which process made it: `{revisions: [], made_for: <the call's doc>, core: <pid>}`. As it starts it
connects to a socket of the test's (`AC3824_REPORT`), is given its plan there, one per core in the order the hub
starts them, and reports there each call line it reads and each fault it makes; a core with no plan left has no
fault. A plan is exactly one fault:

| Plan | The one fault | When |
|---|---|---|
| `{fault: "another", at: n}` | its reply to its nth call repeats the ID of the call line before it, not its own | as it answers that call |
| `{fault: "extra", at: 3}` | one extra line, its third reply printed a second time | when it reads its fourth call's line, right before that call's own reply |
| `{fault: "swallow", at: n}` | its reply to its nth call is never printed | it goes on reading and answering |
| `{fault: "leaves", at: n}` | it exits by itself on its nth call, unanswered, with status 0 and no last words | criterion 4's core that ended another way |

**When the extra line is printed.** On the base one line is in flight at a time, and a line that arrives while no call
waits is dropped unseen. So the test core prints its extra line once it knows a call waits: when it reads the fourth
call's line, ahead of that call's reply. That is one extra line after its third reply on any hub, and on the base it
is the issue's Proof: the fourth call receives the extra line as its reply.

**The record** is read through the hub: `stream.subscribe {after: 0}` to wait for a reading, and `events.read` for
what the record holds at a moment, as #26's and #806's suites read it. A reading is a `reading.recorded` event.

**Waiting.** No test sleeps. A test waits for an answer, for a test core's report or for a reading on the stream,
each under a 15 s bound that turns a wait that never ends into a failed assertion naming what didn't come.

## Surfaces assumed where the issue is silent

- **The member that carries the ID** isn't named by the issue or the design. The test core repeats in its answer
  every top-level member of the line it answers other than `world` and `call`, under the same name. So the ID is
  assumed to be a top-level member beside `world` or `call`, repeated by the answer as a top-level member of the same
  name and value; its name and its form are the hub's. A world line may carry one or not.
- **"A reply whose ID isn't the oldest pending call's"** is made from an ID the hub itself wrote: the test core
  repeats the top-level members of the call line it read before the one it answers. That call was answered already,
  so its ID is no pending call's.
- **"Answers `canvas_core_exited` as retryable"**, where this caller reads it: the reply line's `error` holds
  `retryable: true` and names `canvas_core_exited`, in its `code` or anywhere in its text. That is the base's answer
  to a call whose core exits and leaves no last words, which `ac4-reading` holds first on a core that leaves by
  itself: `{code: "unavailable", retryable: true, remediation: "The canvas core gave no reply to revisions:
  {\"ok\":false,\"code\":\"canvas_core_exited\"}", …}`.
- **A reading "naming the first ID that didn't match"**: the reading is the one `reading.recorded` event the record
  gains, and it names the ID when that ID stands as a word of its own (no letter or digit on either side) in one of
  the strings or numbers of its `subject` and `data`. The ID is the one the mismatched reply repeated, read from the
  test core's report as the top-level members that differ between the line it repeated and the line it answered. The
  reading's unit, value and wording are the hub's.
- **A core's end** is read twice: its report socket closes, which only its process's end does, and `ps` no longer
  lists its PID once a fresh core has answered the next call.

## Criteria to tests

IDs are `criterionId` of `scripts/proof-change.mjs`, checked against the issue's body. Each test's name starts with
them. Every test fails on the base at an assertion of this suite's (`BASE-FAILURE.txt`).

| Criterion | Test | What it holds | A wrong program it fails on, and what the failure names |
|---|---|---|---|
| 1 `#3824.72cbdd8d` | `ac1-refused` (1) | After calls one and two got their own replies, calls three, four and five are made at once and the core answers its third call under the ID of the call before it. Every one of the three whose line that core read answers `canvas_core_exited` as retryable; one whose line it never read answers that or gets its own reply from a fresh core. The two lines' IDs differ | The work, with a reply whose ID no call waits on dropped and counted, as the design and #1803 word it, and the core left running: `call three … received no answer in 15 s`. The base: `call three … received its own reply`, and both lines' members `{}` |
| | `ac1-refused` (2) | The next call gets its own reply from another process than that core; that core's report socket closes; `ps` no longer lists it | The same program: `the next call was answered by core <pid> itself`. The work, with pending calls answered and the core left running: `core <pid> still ran 15 s after core <pid> answered the next call` |
| 2 `#3824.1fb133b0`, 5 `#3824.068bf5e8` | `ac2-extra-line` (1) | Calls one, two and three get their own replies. Call four is made, and call five as soon as the core reports its extra line. Each of the two gets its own reply or answers `canvas_core_exited` as retryable | The issue's planted hub, the work with each line the core prints handed to the oldest pending call whatever ID it repeats: `call four … received the extra line as its reply: the reply made for call three` |
| 3 `#3824.1eb29bfc`, 5 `#3824.068bf5e8` | `ac3-swallowed` (1) | After call one, call two is made and the core swallows its reply; once it reports that, calls three, four and five are made at once. Call two answers `canvas_core_exited` as retryable | The planted hub: `call two … received the reply made for call three`; with one line in flight, as the base, `received no answer in 15 s` |
| | `ac3-swallowed` (2) | Calls three, four and five, then six and seven made one after the other, each get their own reply or answer `canvas_core_exited` as retryable | The planted hub: `call three … received the reply made for call four`; with one line in flight, `received no answer in 15 s` |
| 3 `#3824.1eb29bfc` | `ac3-limit` (1) | The same scene with one later call. Call two answers `canvas_core_exited` as retryable, and its answer reaches the caller within 2 s of the call being made. Over 2 s it is `INCONCLUSIVE` where the one-minute load at the call's start or end is above the cores, and a failure where it isn't | The work, with the core ended 2.5 s after the reply that doesn't match: `INCONCLUSIVE: … answered 2504 ms after it was made` at a load of 58 on 18 cores, a failure on a machine at rest |
| 4 `#3824.7c0e3198` | `ac4-reading` (1) | A core leaves by itself on its second call: that call answers `canvas_core_exited` as retryable and the record gains no reading. The next core answers its third call under the ID of the call before it: the record gains one reading, which names that ID. The core after it does the same at its fifth call, with another ID: one more reading, naming that one. A fourth core answers a call and runs on. The record holds two readings since the first call | The work, with a hub that ends the core and records nothing: `the record must hold one reading for that core; it gained 0`. The work, with the reading naming the pending call's ID: `the reading must name the first ID that didn't match, [6]; it holds …` |

No test passes on a hub that does nothing (each needs an own reply first), on a hub that ends every core after every
reply (no core then reaches its fault, and each test asserts the fault's report), or with a test core that has no
fault (the same assertion).

## Readings where the issue and the design leave a choice

- **Which sentence was held.** Liveness and recovery says "a line whose ID no call is waiting on is dropped and
  counted", and #1803's Scope repeats it. #3824's first criterion says a reply whose ID isn't the oldest pending
  call's is refused and ends that core. The suite holds #3824's criteria as written: on a hub that drops such a
  line and goes on, `ac1-refused` and `ac4-reading` fail, and so do `ac3-limit` and the first test of
  `ac3-swallowed`, whose swallowed call such a hub never answers. `ac2-extra-line` passes on either, since criterion
  2 allows a call its own reply.
- **Criterion 3 needs more than one line in flight.** A swallowed reply shows only when a later reply arrives, so the
  hub must have written a later call's line while the swallowed call was pending. The base writes a call's line only
  after the answer to the line before it; a hub that keeps that and pairs by ID answers the swallowed call never, and
  fails `ac3-swallowed` and `ac3-limit`. A deadline on a call is #1803's, and no test here needs one to pass: each
  makes a later call as soon as the core reports the swallowed one.
- **"Every pending call"** is every call whose line the ended core read: the test core reports each line as it reads
  it. A call made at the same moment whose line that core never read may have been held in the hub, so it may answer
  `canvas_core_exited` or get its own reply from a fresh core; the issue doesn't say how many lines a hub writes
  ahead.
- **"Within the 2 s presentation limit"** runs from the caller's write of the call to the answer's arrival on the
  same connection, 2,000 ms with no slack. A load above the cores can miss it alone, so a late answer there is
  `INCONCLUSIVE` with both loads, never a pass and never a failure; a call that isn't answered `canvas_core_exited`
  at all fails whatever the load.
- **"No later call receives a reply made for an earlier one"** is held as: each later call gets its own reply or
  `canvas_core_exited`. A hub that pairs by arrival order gives a later call the reply made for the call after it
  once a line is missing, and an earlier one's once a line is extra; both fail.
- **"The first ID that didn't match"** is the ID the first mismatched reply repeated, not the pending call's.
- **"One reading for each core ended this way"** is counted on one hub over four cores, with no reading for a core
  that left by itself or one that still runs. A hub that also records a reading of its own when a core exits by
  itself fails here.

## What isn't asserted, because no criterion says so

- A reply that names a younger pending call (two replies out of order), and a reply that repeats no ID at all. Each
  is "a reply whose ID isn't the oldest pending call's"; the first needs two calls pending on one core for certain,
  which no surface the issue names can make.
- What a hub does with an extra line that arrives while no call is pending.
- The ID's member, form and range, whether a world line carries one, and how many lines a hub writes ahead.
- The reading's unit, value and words beyond the ID, and any count of dropped lines.
- `deep_show` through `deep mcp`, `deep show` and the app's calls: they reach the same `Canvas` as the control
  socket's `canvas.revisions`.
- What #1803 owns: a core that stops reading or answering altogether, its deadline and `helper_timeout`, the
  reproducer, and a helper's `error` events.

## What the implementer adds

- **In this folder, the planted hub** for criterion 5: `twins/<name>/lines.json`, the work with each line the canvas
  core prints handed to the oldest pending call whatever ID it repeats, and `twins.json` mapping `#3824.068bf5e8` to
  it. The other wrong programs in the table are named for the reader; criteria 1 to 4 fail on the merge base.
- **Outside this folder, nothing.** `lane.json` already says how the folder runs. What
  `tests/acceptance/2122-redraft-3824/` needs is in its `REDRAFT.md`.

## What was run

- **On the base**, each file once, alone, under a grant of the machine's throttle: all seven tests fail, each at an
  assertion of this suite's (`BASE-FAILURE.txt`). This job's checkout held no `deep-hook` and the job could run no
  cargo, so the base's hub was started with `DEEP_HUB_PLANT=store-writable`, the base's own plant that skips the one
  step of a hub's start that runs `deep-hook`, added to the hub's environment by a preload kept outside the checkout.
  No file here reads or sets that variable; as the checkout stood, a file read `BLOCKED` with the hub's line.
- **On a throwaway guess at the work**, kept outside the checkout and deleted: the base's built `canvas.js` and
  `hub-canvas.js` with an ID on each line, a reply checked against the oldest pending call's, the core ended and its
  pending calls answered on a mismatch, one reading recorded naming the reply's ID, and a call's line written without
  waiting for the answer before it; loaded in place of the base's two files by a loader hook, in the hub's process
  alone. All seven tests pass on it, and on a second form of it whose ID is a string under another member's name,
  with none on a world line. With one fault at a time the tagged test failed as the table says: pairing by
  arrival order (every test, with lines written ahead and with one in flight); a mismatched line dropped and counted;
  the core left running; only the oldest pending call answered; no reading; a reading naming the pending call's ID;
  the core ended 2.5 s late. A hub that never writes a line and a hub that ends every core after every reply failed
  every test. With one line in flight and the rest of the guess, criteria 1, 2 and 4 passed and criterion 3 failed.
- **Not run**: the suite on a hub started without the plant, which needs a built `deep-hook`; `ac3-limit`'s failure
  on a machine at rest (every run here was at a load above the cores); a test core with no fault under each test
  (each test asserts its core's report of the fault; that was read, not run); the files side by side in one
  `node --test`; Linux; the proof lanes, `affected.mjs` and a twin laid by `proof-runs.mjs`.
