# Acceptance tests for #3927: a canvas call deadline, and newest-wins admission per session

Written first, blind, from issue #3927 as it read on December 1, 2026 (two acceptance criteria), the design sections it
links (`docs/canvas-primitives.md`, Admission and latch, Liveness and recovery) and base commit `2d8281c90`
(`origin/main`), by a job that never saw an implementation; none existed. The implementing agent doesn't edit these
files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding). Lean: one test per
sentence part a criterion makes, four tests, two hubs. Nothing here was run: the job was told to read only, and the
parent runs the base (`BASE-FAILURE.txt` is left to it).

## Files

| File | Criterion | What it runs |
|---|---|---|
| `ac1-deadline.test.mjs` | `#3927.259bd1eb` | one hub with a 2,000 ms canvas deadline, a test core that goes silent at its second call: that call's answer, the two calls waiting behind it, the core's end, the next call's fresh core |
| `ac2-newest-wins.test.mjs` | `#3927.8569458d` | one hub, two sessions bound by their process trees, a test core that holds its answer to session A's first scene revision: A's 8 rapid revisions on one document and B's one |
| `test-core.mjs` | | the test core: the base core's line protocol, answering in the order it reads, with at most one fault, given by the test |
| `canvas-boundary.mjs` | | the preload that puts the test core in the canvas executable's place, in the hub's process |
| `agent.mjs` | | a session's stand-in process: its hook clients and its `mcp` connection are its children, as Claude Code's hooks and `deep mcp` are |
| `helpers.mjs` | | the hub, its control socket, the sessions, the test cores' reports, the bound and the judges |
| `lane.json` | | the folder runs alone; no file is timed |

## The configuration surface this suite names

**`DEEP_HUB_TEST_CANVAS_DEADLINE_MS`**, read from the hub's environment as the hub's other test-only timings are
(`DEEP_HUB_TEST_LEASE_MS`): a whole number of milliseconds above 0. When it is set, it is the deadline of every line
the hub writes to the canvas core, in place of the default (60 s for a show, the design's starting value): a line whose
answer is still out that long after the hub wrote it reads `helper_timeout`, the hub stops that core by its process ID,
and the next call goes to a fresh core. Unset, or not a whole number above 0, the default holds. Only tests set it.
`ac1-deadline` sets it to 2000. The fix implements exactly this name and meaning.

**The 60 s default isn't proven here.** Showing it needs a call held past 60 s of real time, which this suite doesn't
wait (the brief: no test waits real minutes). Every test here would pass on a hub whose default is wrong but which
honours the variable; the default is left to the implementer's own unit test of the deadline's value and to review,
and stays a part of `#3927.259bd1eb` this folder doesn't hold. A restart needs nothing rebuilt: the deadline and the
admission queue belong to one live canvas core, and a hub that starts again starts a fresh core.

## How to run

```sh
npm ci --ignore-scripts                # once, if node_modules is missing
npm run build --workspaces             # the hub is the built CLI's
cargo build --locked --bin deep-hook   # a hub doesn't start without it, and it reads a socket's peer; no deep-show is needed

node scripts/throttle.mjs test --wait 60 -- node --test --test-reporter=spec tests/acceptance/3927/ac1-deadline.test.mjs
node scripts/throttle.mjs test --wait 60 -- node --test --test-reporter=spec tests/acceptance/3927/ac2-newest-wins.test.mjs
```

macOS or Linux, Node 24, `ps`. Each file starts one hub: `node packages/cli/dist/main.js hub run` from this checkout,
with `HOME` a folder of the test's own under `/tmp/dh3927-*` (a socket path must fit in 104 bytes), so its root is
`~/.deepbuild` there and the real one is never touched. Every process is stopped by its PID: the hub by the test that
started it (SIGTERM, after 15 s SIGKILL), each session stand-in by closing its input (it ends its `mcp` child) and
SIGKILL after 15 s, and each test core the hub started that the process table still holds. The folder is removed.
A test's own limit is 5 minutes; a hub has 120 s to say it is ready; every other wait is bounded at 15 s.

## The world and its setup

**A real hub, with only the canvas executable substituted**, as `tests/acceptance/3824/` does it: the hub starts with
`NODE_OPTIONS=--import=<this folder>/canvas-boundary.mjs`, which makes `existsSync(<checkout>/packages/hub/dist/deep-show)`
true and turns a spawn of that path into `node test-core.mjs canvas`, with the hub's own arguments and pipes.
`Canvas`, its lines, the control socket, the sessions, `deep_show` and its admission are the hub's own.

**The test core** reads one line at a time and answers in the order it read, as the base core does: `{ok: true}` to a
world line, `{ok: true, reply, presented: null, held: 0}` to a call, `bad_input` to anything else, each repeating every
top-level member of its line other than `world` and `call` (so whatever ID the hub puts on a line comes back). A
call's reply is `{outcome: "presented", made_for: <title>, core: <pid>, revisions: [], issues: [], snapshots: []}`,
where the title is the call's `document.title`, or its `doc` when it carries no document. It connects to a socket of
the test's (`AC3927_REPORT`), takes its plan there, one per core in the order the hub starts them, and reports each
call line it reads (`read`, with the title and the call's `session`). A plan is one fault or none:

| Plan | The fault |
|---|---|
| `{fault: "silent", at: n}` | from its nth call on it prints nothing at all; it goes on reading |
| `{fault: "hold", title: t}` | its answer to the call titled `t`, and every answer after it, is held until the test sends `{release: true}` on the report socket; then all are printed in order |

**Criterion 1's caller** is a `cli` connection holding the root's control token. Each call is
`canvas.revisions {doc}`, named `one`, `two`, … by the order the test makes them; the deadline covers every line, so
a read call stands in for a show (the variable's meaning above), as the issue's own reproduction held "every
session's call".

**Criterion 2's sessions** are real: each is a stand-in process (`agent.mjs`) whose child hook clients send
SessionStart, UserPromptSubmit and PreToolUse as `deep-hook` sends them (the session's process is the stand-in),
then whose child opens the hub socket with the `mcp` hello, as `deep mcp` does; the hub binds that connection to the
session by its parent process, and the test checks the role line names it. Each revision is
`mcp.call {tool: "deep_show", arguments: {doc, document}}` on that connection: a whole figure whose `title` names the
revision (`A1` … `A8`, `B1`). Session A writes document `01JB3927AAAAAAAAAAAAAAAAAA`, session B document
`01JB3927BBBBBBBBBBBBBBBBBB`. Each session first shows one revision alone (`A0`, `B0`), which must get its own reply
and reach the core under its own `session`; otherwise the test reads `BLOCKED`.

## Criteria to tests

The IDs are `#3927.` and the first 8 hex of the SHA-256 of each criterion's text, checked against the issue's body.

| Criterion | Test | What it holds | How it fails on the base (it chains every call in arrival order, with no deadline) |
|---|---|---|---|
| 1 `#3927.259bd1eb` | `ac1-deadline` (1) | Call one gets its own reply. Calls two, three and four are made at once; the core reads call two and goes silent. Call two is refused naming `helper_timeout` (as a word anywhere in the refusal), no sooner than 1,950 ms after it was made (the 2,000 ms deadline less 50 ms for timer rounding); calls three and four are each refused, any code | `call two must be refused with helper_timeout …; it received no answer in 15 s` |
| | `ac1-deadline` (2) | The silent core's report socket closes within 15 s (only its process's end closes it) and `ps` no longer lists it; call five gets its own reply from another process | `core <pid> still ran 15 s after call two was made: the hub did not stop the hung core` |
| 2 `#3927.8569458d` | `ac2-newest-wins` (1) | Session A shows A1; the core reads it and holds its answer. Session A then sends A2 … A8 without waiting, and once a reply on its own connection proves the hub read them, session B sends B1. The test waits until A2 … A7 are answered, or 15 s, then releases the core. A2 … A7 never reach any core, and each is answered (result or refusal) with a member or value named `superseded_by`; A8 reaches the core and gets its own reply | `A2, queued behind A1 with A8 after it, reached the canvas core: it was not superseded` |
| | `ac2-newest-wins` (2) | B1 gets its own reply, and when the core read B1's line it had read fewer than all 8 of A1 … A8 | `the canvas core read B1 only after all 8 of session A's revisions, A1, …, A8` |

"Not delayed behind all N" is read from the order the canvas core reads lines, not from answer order: a superseded
revision is answered early without ever costing the core anything, so it can't delay B. Any admission that lets B1
reach the core before the last of A's 8 lines passes: fair scheduling between sessions, newest-wins, or both. The
test doesn't ask for more than the criterion: it doesn't require B1 ahead of A8.

## Readings where the issue and the design leave a choice

- **"Rejects waiting calls"** is held literally: a call made while the hung call was in flight is refused, not served
  later by the fresh core. The issue's fix direction says the same ("rejecting waiting callers cleanly"). Its code is
  the hub's; only the call past the deadline must name `helper_timeout`, as Liveness and recovery words it.
- **When superseding happens** is the hub's: the test waits up to 15 s for A2 … A7 to be answered while A1 is held,
  then releases the core either way, so a hub that collapses the queue only as it dispatches the next line passes too.
- **The `superseded_by` shape** isn't given by the design beyond its name in Admission and latch's reply list; the
  test accepts it as a member at any depth or as a string value, in a result or in a refusal, and asks nothing of
  what it names.
- **B on its own document.** The criterion places A's revisions on one document and is silent on B's; B writes its
  own, so nothing about B depends on writer layers or per-document concurrency (#3828).

## What isn't asserted, because no criterion says so

- The writer quota, rate limits and coalescing (Admission and latch's R2 part), and `deep_show`'s 2 s presentation
  limit.
- The 60 s default (above), the deadline of other helpers than the canvas core, and any reading or event the hub
  records for a timeout.
- How many lines a hub writes ahead, and whether B1 is read while A1 is still held.

## What was read

- The issue. The design: `docs/canvas-primitives.md`, Admission and latch, Liveness and recovery, and Document envelope,
  Patch and Revision for the document's fields and "a newer one supersedes a pending one". `docs/technical-design.md`:
  How we know version 0 works (Criteria to tests, Wrong programs, Dogfooding). `docs/parallel-proof.md`: a suite's lane
  file, the timed class. AGENTS.md.
- At the base, for surfaces and never for expected values: `packages/hub/src/canvas.ts` (`Canvas`: `start`, `send`,
  `call`), `hub-canvas.ts` (`canvasCall`, `show`, `showCli`, `canvasWorld`, `preparePackAssets`), `hub-control.ts`
  (the `canvas.*` methods), `server.ts` (the hellos, `mcp.call`, which roles may call what), `mcp-operations.ts`
  (`mcpCall`, `asAnswered`), `session-state.ts` (`mcpHello`, `agentAbove`, a session's process from a hook's `ppid`),
  `tools.ts` (`checkArguments`, deep_show's `doc` and `document`), the `DEEP_HUB_TEST_*` names in `packages/hub/src`.
  The suites `3824/` (the boundary, the test core, the helpers, whose shape this folder copies) and `1868/`
  (`lib.mjs`, `agent.mjs`: a session through its hooks and its own `mcp` connection). `scripts/wait-ratchet.mjs`,
  `comment-ratchet.mjs` (the two `// deadline:` markers are the only comments, as both require) and
  `lanes-lists.mjs` (lane files).
- Nothing else: no other branch, worktree, pull request or session's work for #3927, and no run of anything.

## Not run

Everything: the job was read-only. Unverified until the parent's first run: that a hook client with no token is
acknowledged and binds a session in this hub as in #1868's suite (with a plain folder as the session's `cwd`, not a
git repo), that `preparePackAssets` finds the hub's libraries ready by the first `deep_show` (else the warm-up reads
`BLOCKED`), and each test's failure on the base as the table predicts.
