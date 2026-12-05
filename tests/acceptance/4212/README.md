# Acceptance tests for #4212: a document keeps its revisions when the session that drew it ends

Written first, blind, from issue #4212 (updatedAt 2026-12-04T23:00:13Z: its report and two tables, Scope, four acceptance
criteria and Proof), the design sections it links and base commit `16ebe63b5` (`origin/main`, "Merge pull request #4657 …"),
by a job that never saw an implementation; none existed. The implementing agent doesn't edit these files (AGENTS.md, Proof);
a dispute goes to this job's blind redraft (design: Dogfooding). Lean: one or two tests a criterion and the planted core
criterion 3 names.

## What was read

- The issue, and AGENTS.md's Proof section.
- `docs/canvas-primitives.md`: Revision ("The `doc.patched` event is the commit point"; "the record and the shown revision
  must agree"; it can never "drop an ID its writer didn't name"), Writer layer ("A document is the union of its writer
  layers by ID") and Writer connection (a replaced attempt's layer "is settled like its worktree: merged, kept or released").
- `docs/technical-design.md`, Dogfooding.
- The sibling suites `tests/acceptance/1721/` and `tests/acceptance/3262/` (how a canvas core is driven as the hub drives it,
  and how 3262's planted side is laid).
- At the base, to learn the surface and never for expected values: `packages/hub/src/canvas.ts` (`Canvas.play`, `shape`:
  the world line, each document `{panel}` or `{panel, recorded}`), `packages/hub/src/hub-canvas.ts` (`canvasWorld`,
  `recordedRevisions`, `recordRevision`, the render-back's call), `crates/deep-show/src/canvas_side.rs`,
  `crates/deep-show/src/shared/minted.rs` (`recorded`), `hub/presented.rs`, `hub.rs` (`revisions`), `query.rs`.

## The surface under test

A real `deep-show canvas` (the hub's canvas core), sent each line as `packages/hub/src/canvas.ts` sends it: a `{world, id}`
line whenever the world changes, then `{call, id}`. `hub.mjs` is the hub's part, written out from `canvas.ts` and
`hub-canvas.ts` at the base, and nothing else:

- the world holds only live sessions (`canvasWorld`); a session's end is the world sent again without it;
- every presented revision is recorded as a `doc.patched` row `{rev, patch, writer, thread, hash}` from the answer's
  `presented` (`recordRevision`); the canonical document is already in the shared evidence store by its hash;
- a core restart is the core process stopped by its PID and a new one started on the next call; each document it hears
  of is opened from the record rows then held, as `recordedRevisions` reads them, as `docs.<id>.recorded` (#1721);
- a core started at the script's end is a new core with the same live sessions, documents, record and evidence store;
- the calls: `deep_show` with a whole board `document`, `revisions`, `render_back` at a revision, `deep_query` of the
  current revision with no other field.

## Criteria to tests

IDs are `criterionId` in `scripts/proof-change.mjs`. Each test's name starts with `AC<n> #4212.<id>`.

| Criterion | Test | What it asserts | What fails it |
|---|---|---|---|
| AC1 `#4212.97459b5f` | `ac1-ended-session.test.mjs` | Session `drawer` draws a six-rect board (presented, rev 1); `revisions` read; the world loses `drawer`; `revisions` reads the same `rev`, `hash`, `state` rows; a render-back of rev 1 by the live session `reader` is `presented` | The merge base: `revisions` reads `[]` |
| AC2 `#4212.d6a0e794` | `ac2-second-writer.test.mjs` | Session `first` draws six rects (rev 1); the world loses `first`; session `second`'s whole revision of two rects of its own on the same document answers `rev` 2, the record's `doc.patched` revisions are `[1, 2]`, and the presented revision's layers for the document are two writers', holding the six and the two | The merge base: rev 1 again, with one layer |
| AC3 `#4212.910639a9` | `ac3-script.test.mjs`, first test | Seed 4212's script (48 seeded steps over four documents: shows of each session's own two rects, session starts, ends and core restarts; then a new session shows each document and ends; then a `reader` session starts). For each document in order: `revisions` (each row's `rev`, `writer`, `hash`, `state`), `deep_query`'s `rows` and the render-back of the current revision's snapshot hashes, from the core that lived through the script and from a core started at its end, are equal; the failure names the first document that differs | The merge base and the planted core `refuses-ended-sessions-calls` |
| AC4 `#4212.d9b2816a` | `ac3-script.test.mjs`, second test | Over the same script, each document's recorded `doc.patched` revision numbers, in record order, only grow | The merge base: a revision number repeats |

## The planted core (twin)

`twins.json` names `refuses-ended-sessions-calls` for AC3. It is kept as lines: its `lines.json` takes out of the change's
`crates/deep-show/src/canvas_side.rs` the lines that give a fresh hub's kept calls the sessions that ended, which leaves the
base's side, exactly the core the criterion names: one whose fresh hub plays every kept call in the world as it is now,
where an ended session's calls are refused. Laid over the change it is that wrong program as long as those lines stand in
that file. If they no longer match, or the file no longer builds with them gone, make the one-place change in the change's
own core that refuses an ended session's kept calls when the core plays them again, and write it as the twin's
`lines.json`; the test stays as it is.

## Readings where the issue and the design leave a choice

- **"The same `revisions`"** in criterion 3 compares each row's `rev`, `writer`, `hash` and `state`, the fields the record
  holds or decides; `base_rev` and `patches` are not compared. Criterion 1 compares `rev`, `hash` and `state`, as it says.
- **"`deep_query` rows"** is the `rows` field of a `deep_query` of the current revision by the live `reader` session.
- **"Snapshot hashes"** are the `sha256` of each snapshot of a render-back at `t` 0 of the revision `revisions` reads as
  `current` (0 when none), as the hub asks a render-back with no `rev`.
- **The record the hub opens a core from** is read as `recordedRevisions` reads it at the base. If the change also changes
  how the hub reads its rows, `hub.mjs` reads them as the base does; a dispute goes to a redraft.
- **A whole revision of a second writer** holds only that writer's items, so it leaves out no ID its layer holds.

## Run

```sh
PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 cargo build --locked --bin deep-show
node --test --test-concurrency=1 tests/acceptance/4212/
```

Node 24. The tests build nothing: they run `target/debug/deep-show`, or `$DEEP_BIN_DIR/deep-show` when the proof run supplies
it, and are BLOCKED when it is missing. Evidence goes to `/tmp/dh4212-*`, removed after each file; every core is stopped by
its own PID. No network, model, account, GPU or timing. What can't be judged is a plain `Error` starting `BLOCKED` or
`INCONCLUSIVE`; neither is a pass.

## What the base does

`BASE-FAILURE.txt` has the run at the base (`16ebe63b5`, a debug `deep-show` built there and given as `DEEP_BIN_DIR`).
All four tests fail at their assertion, each for the reason the issue names:

- AC1: `revisions` of the document after the drawing session ended reads `[]`, before it one `current` row at rev 1.
- AC2: the second writer's revision is `rev` 1 again (`created` its two rects only); the record's `doc.patched` revisions
  are `[1, 1]`.
- AC3: the first document that differs is `01JC4212000000000000000101`: the lived core's `revisions` hold 4 rows, rev 4
  `current`; the core started at the end holds 5, rev 4 `superseded`, so the ended closing session's rev 5 is gone from the
  lived core only. The planted core is the base's side, so this is its failure too.
- AC4: document `01JC4212000000000000000104`'s `doc.patched` revisions are `[1, 2, 3, 4, 5, 6, 7, 7, 7, 8]`.

A first draft of the script ended on core restarts with no show after the last one, so both cores opened every document
from the record and AC3 passed at the base; the closing session's shows and end were added so the script's end leaves a
lived core that played a change of the hub's world, as the criterion asks.

## Files

`hub.mjs` (the hub's part and the core), `script.mjs` (the seeded script and the comparison), the three test files,
`lane.json`, `twins.json` and `twins/`, `BASE-FAILURE.txt`.
