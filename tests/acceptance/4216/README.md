# Acceptance tests for #4216: a canvas call plays in the hub's world as it is when it plays

Written first, blind, from issue #4216 as it read on December 4, 2026 (three acceptance criteria), the design section it
links (`docs/canvas-primitives.md`, Admission and latch) and base commit `16ebe63b5` (`origin/main`), by a job that
never saw an implementation; none existed. The implementing agent doesn't edit these files (AGENTS.md, Proof); a
dispute goes to a blind redraft of this job (design: Dogfooding).

## Files

| File | Criterion | What it runs |
|---|---|---|
| `ac1-interleaving.test.mjs` | `#4216.f5c47a38` | one hub, sessions A and B bound by their process trees, the issue's interleaving P, X1, X2, B1, R; the world lines the canvas core read, and the presentations the app takes |
| `ac2-seeded.test.mjs` | `#4216.905d6fb8` | one hub, then a second hub with the planted `Canvas`, each through the same seeded interleavings of three lanes with world changes between arrivals; the worlds the canvas core read, judged |
| `ac3-3927-unchanged.test.mjs` | `#4216.48304ada` | `tests/acceptance/3927/` against the merge base, then each of its test files in a `node --test` of its own |
| `test-core.mjs` | | the test core: the canvas core's line protocol, answering in the order it reads, holding answers when the test says so, and presenting revisions with the writer layers of its world |
| `canvas-boundary.mjs` | | the preload that puts the test core in the canvas executable's place, in the hub's process (#3927's, pointed at this folder's core) |
| `plant-arrival-world.mjs` | | the preload that lays the planted `Canvas` over the hub's built one (below) |
| `agent.mjs` | | a session's stand-in process, #3927's unchanged: its hook clients and its `mcp` connection are its children |
| `helpers.mjs` | | the hub, its control and app connections, the sessions, the test core's reports, the bound, and the judges `drops` and `transcript` |
| `twins.json`, `twins/no-newest-wins/` | `#4216.48304ada` | a wrong program for criterion 3 (below) |
| `lane.json` | | the folder runs alone; no file is timed |
| `BASE-FAILURE.txt` | | each file's run at the base |

## How to run

```sh
npm ci --ignore-scripts                # once, if node_modules is missing
npm run build --workspaces             # the hub is the built CLI's
cargo build --locked --bin deep-hook   # a hub doesn't start without it; no deep-show is needed

node --test --test-reporter=spec tests/acceptance/4216/ac1-interleaving.test.mjs
node --test --test-reporter=spec tests/acceptance/4216/ac2-seeded.test.mjs
node --test --test-reporter=spec tests/acceptance/4216/ac3-3927-unchanged.test.mjs
```

macOS or Linux, Node 24 (the planted `Canvas` uses `module.registerHooks`), `ps`, `git` with `origin/main` fetched.
Each hub is `node packages/cli/dist/main.js hub run` from this checkout, with `HOME` a folder of the test's own under
`/tmp/dh4216-*` (a socket path must fit in 104 bytes), so its root is `~/.deepbuild` there and the real one is never
touched. Every process is stopped by its PID: the hub (SIGTERM, after 15 s SIGKILL), each session stand-in by closing
its input and SIGKILL after 15 s, and each test core the process table still holds. The folder is removed. A hub has
120 s to say it is ready; every other wait is bounded at 15 s; a test's own limit is 10 minutes (criterion 3's, 20,
since it runs #3927's two files).

## The world and its setup

**A real hub, with only the canvas executable substituted**, as #3927's and #3824's suites do it: the hub starts with
`NODE_OPTIONS=--import=<this folder>/canvas-boundary.mjs`, which makes `existsSync(<checkout>/packages/hub/dist/deep-show)`
true and turns a spawn of that path into `node test-core.mjs canvas`. `Canvas`, `HubCanvas`, its world, the control
socket, the sessions, `deep_show`, `deep show` (`canvas.show`), `canvas.revisions`, `canvas.drawn` and the admission
are the hub's own. The tests reach the hub only through its socket and hooks, so they don't depend on where the fix
reads the world: in `HubCanvas`, in `Canvas`, or in what one hands the other.

**Why a test core and not the real `deep-show canvas`.** The criteria are about what the hub writes to the core and
what it hands the app, in an order where a call is in flight while others arrive. The issue's run made that order by
driving the `Canvas` class directly; through a hub, the only way to keep a call in flight while the next ones arrive is
a core that holds its answer until told. The test core does what the real one does on the points these criteria read
(`crates/deep-show/src/canvas_side.rs`, `answer`; `hub/presented.rs`, `presented_revision`; `hub/bands.rs`):

- it answers a world line `{ok: true}` and takes it as its world, and answers each call line in the order it read it,
  repeating every top-level member of the line but `world` and `call` (the hub's `id`);
- a `deep_show` or `deep show` with a whole `document` makes the document's next revision and presents it: the
  revision's bytes go to the world's `evidence` folder under their SHA-256, as the real core writes the canonical
  document there, and `presented` is `{doc, rev, hash, patch, writer, layer, rect, layers, session}`. Its `layers` are,
  as `presented_revision` gives them, the writer layers of every document the core's current world places on the
  presented document's panel (with no world file, every document is on `main`), each `{layer, owner, band, outline,
  name, doc, items, picture}`; a document's layers are its writers so far. A layer's ID is its writer's kind, `-` and
  12 hex, as `doc.patched@2`'s `layer` pattern requires. So a revision presented in a world that
  left document b out has no layer of b, as the issue saw on the real core.
- `render_back` and `revisions` present nothing (`presented: null`); `revisions` lists the revisions it made.
- Each reply carries `made_for`: a show's document title, else `<call> <doc>`; that is the call's label below.

It connects to a socket of the test's (`AC4216_REPORT`), reports each world line (`world`: its documents and sessions)
and each call line (`read`: its number, label, call, document and lane) in the order it read them. The test sends it
`{hold: <label> | "*"}`, after which it holds its answer to the next call with that label (any call for `*`) and every
answer after it, until `{release: true}`.

**The planted `Canvas`** (`plant-arrival-world.mjs`, a preload the second hub of `ac2-seeded` alone starts with): a
load hook on `packages/hub/dist/canvas.js` that renames its exported class `Canvas` and exports in its place a subclass
whose `call` takes its first argument, the world, as it is when the call arrives: a world object is copied (its
`docs`, `sessions` and `file`), and a function that reads the world is called once at arrival and its answer kept. So
it is the change's own `Canvas` playing each call in the world of its arrival, which is the merge base's behavior.
It prints a line on the hub's stderr when it is laid, and the test reads `BLOCKED` without it. It is a wrong program in
test code, chosen by the preload a test passes, not by a variable the shipped hub reads. If the change no longer
passes the world as `Canvas.call`'s first argument, the plant changes nothing and the test fails saying the planted
`Canvas` passed: that is a dispute for a redraft, not a pass.

## Criteria to tests

The IDs are `#4216.` and the first 8 hex of the SHA-256 of each criterion's text, trimmed and with white space
collapsed, as `criterionId` in `scripts/proof-change.mjs` computes it from the issue's body.

| Criterion | Test | What it holds | How it fails on the base |
|---|---|---|---|
| 1 `#4216.f5c47a38` | `ac1-interleaving` (1) | Of the world lines the core read, each that differs from the one before it is a write of the world; exactly one follows the first, the first holds a and not b, and the second holds a and b | `the hub wrote its world to the core 3 times after the first, not once`, with the transcript |
| | `ac1-interleaving` (2) | Of the presentations the app takes with `canvas.drawn` after R, each after document b's holds a writer layer whose `doc` is b | `the presentation of document a revision 2, made after document b's, has no writer layer of b` |
| 2 `#4216.905d6fb8` | `ac2-seeded` | Over seeds 4216, 1, 2, 3, 5 and 8, the hub's worlds drop nothing (below), and there was a world change; then on the hub with the planted `Canvas` the same seeds find at least one drop, and each names the call read right after the world that dropped it, by its number and label | at its first assertion: `the world the hub sent the canvas core before call n, <label> (lane …) dropped document …, which the world sent before call m, <label> held, though the hub still held it` |
| 3 `#4216.48304ada` | `ac3-3927-unchanged` | `tests/acceptance/3927` has no diff against `git merge-base HEAD origin/main` and nothing untracked; each of its `*.test.mjs` files, run alone by `node --test --test-reporter=tap`, exits 0 with at least one pass and no fail, cancel, skip or todo | passes on the base by its nature; its wrong program is the twin `no-newest-wins` |

### Criterion 1: the interleaving

Sessions A and B are real: each a stand-in process whose child hook clients send SessionStart, UserPromptSubmit and
PreToolUse as `deep-hook` sends them, and whose child opens the hub socket with the `mcp` hello, bound to it by its
parent process, as in #3927's suite. Document a is `01JB4216AAAAAAAAAAAAAAAAAA`, b `01JB4216BBBBBBBBBBBBBBBBBB`.

1. **P**: session A's `deep_show` of a, a whole figure titled `P`, made alone, must get its own reply (else `BLOCKED`).
2. The test core is told to hold its answer to `render_back` of a. **X1**: session A's `deep_show` of a with `rev` and
   no document, a render-back; the core reads it and holds.
3. **X2**: session A's `deep_show` of a titled `X2`. Session A then calls `deep_status` and waits for its answer: the
   hub takes a session's tools in order, so by then it has taken X2 (in the world with [a] on the base).
4. **B1**: session B's `deep_show` of b titled `B1`, session B's first show of b; then B's `deep_status` the same way.
5. The core is released; X1, X2 and B1 must each be answered.
6. **R**: the app (a connection with the app's token) calls `canvas.revisions` of b, then `canvas.drawn`.

The core must have read P, X1, B1, X2, R in that order, the issue's ("In the order the core answered"); a run that
didn't make it reads `BLOCKED` with the order. With #3927's turns, B1 goes before X2 because lane B has been served
less recently than lane A. On the base the core reads worlds [a], [a, b], [a], [a, b]: 3 writes after the first.

A world line identical to the one before it (documents and sessions) is not a write of the world. The base `Canvas`
sends the world it last sent again when an answer is a second late (`FOLLOW_A_LATE_ANSWER_MS`), and only this test's
held answer can make that happen; such lines are counted apart in the failure text. The app connects after R, so
`canvas.drawn` gives the newest presentation of each document, b's (B1's) and then a's (X2's), and X2's is the one
after b's.

### Criterion 2: seeded interleavings

Three lanes: session A, session B (as above) and you (`canvas.show` on the control connection, which the hub runs as
`deep show` with a `peer`). Session A first shows a warm-up document alone. Then for each seed, 3 rounds: the core is
told to hold the next call's answer, a random lane shows a new document, and while the core holds, 6 steps follow, each
drawn from the seed: a lane shows a new document, shows one of its own again, or (A and B) renders one back at revision
1; or a session starts (SessionStart and UserPromptSubmit of a new stand-in, at most 3 live) or one of those ends
(SessionEnd). After each of A's and B's calls the session's `deep_status` answer shows the hub has taken it. Then the
core is released and every call must be answered (a result or a refusal; `superseded` counts).

**The judge (`drops`).** Walking the core's lines in order, a world line drops a document or session when the world
line before some earlier call held it, this line doesn't, and the hub still holds it. "Still holds" is the test's own
book, read when the core's report of that line reaches the test: every document a lane has shown (the hub never
forgets one), and every session started and not yet ended (a session leaves the book before its SessionEnd is sent).
A drop names the call the core read right after the dropping line, by its number and label, the lane, and what was
dropped, and the call before which an earlier world held it.

The seeds are fixed (6 seeds, 18 rounds, 108 steps), so the planted run replays the same schedule. The schedule and
the core's whole transcript are in every failure.

### Criterion 3 and its twin

"#3927's suite passes unchanged" is read as: the folder is the merge base's byte for byte, and every test in it
passes, run as its README says (without the throttle prefix, which only queues). The test can't fail on the merge base,
so its wrong program is a twin: `twins/no-newest-wins/lines.json` makes `supersedes` in `packages/hub/src/canvas.ts`
always false, so a lane's older whole revisions are no longer superseded and #3927's `ac2-newest-wins` fails
(`A2 … reached the canvas core: it was not superseded`). Its `find` line is the base's; the issue's scope keeps
newest-wins as it is, but if the change rewrites that line, write the twin's lines again against the change's file,
with the same wrong meaning.

## Readings where the issue and the design leave a choice

- **"Writes its world once after the first"** counts writes of a world, not identical resends (above). The issue's
  own count, "World lines: 4, for a world that changed once after its first", had none.
- **"Every presentation after document b's"** is read from what the app takes, the surface the issue names ("X2's
  presentation, which the hub hands the app"), and a writer layer of b is a layer whose `doc` is b.
- **"A planted `Canvas` that plays a call in the world of its arrival fails, naming the call"** is held in the same
  test as the hub's run: on the change both must hold; on the base the hub's own run already fails.
- **A session's world membership** is the hub's: a session in the world is one the hub holds and hasn't ended.
  Sessions a world line holds that have ended are not judged: the criterion speaks only of dropping.
- **The app's lane.** R uses the app's connection; criterion 2's third lane is yours (`canvas.show`), whose calls are
  shows that change the world, where the app's own calls only read.

## What isn't asserted, because no criterion says so

- The real core's replay of its kept calls on a world change, and its time (#4214).
- The record part of the world (asks and readings), world files, packs, and patches.
- #3927's turns, newest-wins and deadline beyond what its own suite holds (criterion 3).

## What was read

- The issue. The design: `docs/canvas-primitives.md`, Admission and latch. `docs/technical-design.md`: Dogfooding,
  How we know version 0 works (Wrong programs, Tests written blind, Repo guards). `docs/parallel-proof.md`: a suite's
  lane file. AGENTS.md.
- At the base, for surfaces and never for expected values: `packages/hub/src/canvas.ts` (`Canvas`: `call`, `next`,
  `play`, `send`, `shape`), `hub-canvas.ts` (`canvasWorld`, `canvasCall`, `show`, `showCli`, `recordRevision`,
  `present`, `drawnBy`), `hub-control.ts` (the `canvas.*` methods), `server.ts` (which roles call what, `mcp.tools`),
  `mcp-operations.ts` (`deep_show`, `deep_status`), `tools.ts` (`rev`), `core.ts` and `session-state.ts` (SessionEnd),
  `plant.ts`, `evidence/src/index.ts` (`put`); `crates/deep-show/src/canvas_side.rs` (`answer`),
  `hub/presented.rs`, `hub/bands.rs`, `crates/deep-app/src/show.rs` (`Presented`). The suites `3927/` (whose shape,
  boundary and stand-in this folder copies), `4430/`, `3262/`, `3519/` and `3309/`; `scripts/proof-change.mjs`
  (`criterionId`), `proof-runs.mjs` (twins), `wait-ratchet.mjs`.
- Nothing else: no other branch, worktree, pull request or session's work for #4216.

## Runs

**On the base** (`BASE-FAILURE.txt`, whole outputs): `packages/*/dist` and `deep-hook` built at `16ebe63b5`, Node
24.22, a Mac at a 1-minute load of about 365, each file once, alone.

- `ac1-interleaving`: both tests fail at their own assertions. The core read the issue's transcript exactly (worlds
  [a], [a, b], [a], [a, b]): `the hub wrote its world to the core 3 times after the first, not once`, and
  `the presentation of document a revision 2, made after document b's, has no writer layer of b`.
- `ac2-seeded`: fails at its first assertion with 12 drops over the six seeds, each naming the call played in the world
  of its arrival (on the hub these were render-backs, whose world `canvasCall` reads as they arrive), one of them a
  started session (E) dropped while the hub held it. The planted hub isn't reached on the base.
- `ac3-3927-unchanged`: passes.

The first draft's test core named a presentation's writer layer `<kind>-<writer id>`; the hub refused it at
`doc.patched@2`'s `data.layer` pattern (`^[a-z]+-[0-9a-f]{12}$`), so the first base run read `BLOCKED` at P. The layer
is now `<kind>-` and the first 12 hex of the SHA-256 of `<kind>:<writer id>`. `ac2-seeded` also now says, when a
round's first call never reaches the core, what that call was answered.

What was checked without a hub, in scratch scripts outside the repository, with Node 24.22 and that build's
`packages/hub/dist/canvas.js` (whose `Canvas` has #3927's turns and plays a call in the world it was handed):

- The issue's interleaving on that `Canvas` with this folder's boundary and test core, each call handed the world as
  it was at its arrival, gave the issue's transcript exactly: worlds [a], [a, b], [a], [a, b], 3 writes after the
  first, X2's presentation with layers of [a] only, B1's of [a, b]; `drops` named
  `call 4, X2 (lane A) dropped document b, which the world sent before call 3, B1 held`.
- The same with one world object the calls share and that changes in place, so each call plays in the world as it is
  when it plays: worlds [a], [a, b], 1 write after the first, X2's layers [a, b], no drop.
- That shared world with `plant-arrival-world.mjs` laid: the plant's line printed, and the base's transcript again.
- Criterion 2's seeds on that `Canvas` with the same schedule: handed the world of arrival, 15 drops, at least one in
  every seed (4216: 3, 1: 1, 2: 4, 3: 2, 5: 1, 8: 4), sessions and documents among them; with the shared world, none.
- `node --check` of every file, and `scripts/wait-ratchet.mjs` (PASS).

Not yet seen: the suite on a change, and the planted hub of `ac2-seeded`, which only a change reaches.
