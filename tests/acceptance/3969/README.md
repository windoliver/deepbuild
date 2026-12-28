# Acceptance tests for #3969: `world.cells@1`, cells kept active by a logic array

Written first, blind, from issue #3969 as saved for this job (its Scope, Fields, the design line it adds, its four
acceptance criteria and its Proof line), the two design sections it links (technical design: World pages; canvas
primitives: Level of detail: chunks streamed by view), the issues it names (#3952, #3944, #3970, #3971, #211, #978,
#851, #136), its Oracle page with the two upstream test files that page pins, and base commit
`86b30fc9cad7315a9a779da81f631b8959d22a83`, by a job that never saw an implementation; none existed. The implementing
agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).
Lean: one test for each sentence a criterion makes, five in all, and two more in the Oracle lane
(`../3969-oracle/`).

**Read "The surface under test" and "The rule" before building.** The issue names a kind, its fields, three refusal
codes, a meter and one planted program, and no call. Every call field, reply field, host knob and planted name
below that the issue or the design doesn't give is this job's choice, the fewest the criteria need, and the tests
hold the work to exactly those.

## Files

| File | Criterion | What it runs |
|---|---|---|
| `ac1-traverse-jitter.test.mjs` (1 test) | `#3969.896dc71a` | `deep-logic bake` of the traverse twice, with the test disk's jitter at 0 and at 20 ms |
| `ac2-pacing.test.mjs` (1) | `#3969.02678d75` | `deep-logic bake` of the pacing |
| `ac3-refusals.test.mjs` (2) | `#3969.4fa27d55` | `deep-show run`: two documents a test, the refused one and its clean twin |
| `ac4-planted-streamer.test.mjs` (1) | `#3969.6131c09a` | `deep-logic --planted cells_commit_on_read_completion`: the traverse twice, jitter at 0 and at 20 ms |
| `helpers.mjs` | | the criteria's IDs, where a binary is taken from, one run of a binary on its lines, a bake read into steps and checkpoints, the comparison with the rule, the evidence store, a `deep-show run` scenario |
| `programs.mjs` | | the walker, as a WebAssembly binary written here, and the position it writes after each step |
| `fixtures.mjs` | | the 16 x 16 map, each cell's document, the test disk's folder, the two paths, the piece, the bake call, the documents of criterion 3 |
| `rule.mjs` | | the rule as this file states it, and the judges: the first difference of two bakes, unloads and reloads, border crossings |
| `lane.json` | | the suite runs alone: its files run binaries from the checkout's `target/` |
| `BASE-FAILURE.txt` | | each file run at the base |

## What was read

- The issue, its epic #3952 and its parent #3944; #3970 and #3971 for what is not this task; #211, #978 and #851,
  which it depends on (#978 was closed unbuilt: its text is the record of the idea this task builds in another
  form); #136 for the Oracle lane's rule.
- `docs/technical-design.md`: World pages; How we know version 0 works; Dogfooding. `docs/canvas-primitives.md`:
  Conventions (Literals; Scope and input classes); One word per idea; Level of detail: chunks streamed by view;
  Logic `logic@1`; Logic: checkpoints and bake; Logic: world pages; Carried state; Camera `camera@1`; Recipe:
  shell@1 game shell; Selection without history (What's decided). AGENTS.md, CONTRIBUTING.md, GLOSSARY.md,
  `docs/adr/0001-code-carries-no-comments.md`.
- At the base, for call shapes only: `crates/deep-logic/src/main.rs`, `planted.rs`, `lib.rs` (`handle`, `bake`),
  `pages.rs` (the store, its disk, `configure`, `moves_before`), `piece.rs` (`Ty`), `piece/checks.rs`
  (`declarations`, `declared`), `world.rs` (`report`, `step_hash`, `deep_hash`, `Record`), `world/world_impl.rs`
  (`new`, `run_while`), `bake.rs` (`steps_json`), `module.rs` (`register`, `piece_of`), `shell.rs`;
  `crates/deep-canvas/src/document/check.rs` (the `unknown_kind` notice), `document/mod.rs` (`Issue`, `Notice`),
  `camera.rs`, `kinds.rs` (`camera`); `crates/deep-show/src/main.rs` and `hub.rs` (a scenario, `deep_show`,
  `refused_reply`); `scripts/lanes.mjs`, `lanes-lists.mjs`, `proof-runs.mjs` (`atAssertion`), `wait-ratchet.mjs`,
  `comment-ratchet.mjs`, `twins-lint.mjs`, `alone-lint.mjs`, `repo-rules.mjs`, `studied-names.mjs`, `throttle.mjs`;
  the suites `211/` (README, `ac3-spill-late.test.ts`,
  `helpers.ts`), `3529/`, `3530/`, `851/` (README), `403/`, `412/` (README), `953-oracle/`, `228-oracle/`.

## What the base already does, which these tests don't credit

`deep-logic` steps `logic@1` items and refuses a piece that holds an item of any other kind (`logic_refused`, rule
`kind`, "only logic@1 items are stepped here"); a logic item may keep world pages, whose store spills to a test disk
that delays each read (`store {dir, memory, read_delay_ms}`), holds the step a late page lands at and counts
`pages.late`; a bake's step records carry each logic item's step hash, fuel and arrays, its checkpoints their
full-state hashes, and `--planted <name>` runs a planted wrong program. The document check gives an item of a kind no
canvas module registers the notice `unknown_kind` and skips it, so a document with a `world.cells@1` item is
presented with its cells item unread, whatever its `anchor` and radii say. `camera@1` is the canvas core's item,
`shell@1` names its levels' documents by hash. There is no `world.cells@1` kind, cell map, anchor, radius, active
set, cell disk, `cells.late`, refusal code of this task or planted streamer anywhere in the base.

## Run them

Node 24. Each file drives debug binaries: from `DEEP_BIN_DIR` when the proof run supplies it, else from this
checkout's `target/debug`, where the file builds what it drives first (`cargo build --locked --bin deep-logic` for
every file but `ac3-refusals.test.mjs`, which builds `--bin deep-show`). With the lanes' profile, which the helper
defaults to, a build made that way is found fresh and compiles nothing. No other build: the walker is written as
bytes, so no assembler is built, and the suite holds no Rust test.

```sh
export CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0
node --test tests/acceptance/3969/ac1-traverse-jitter.test.mjs    # deep-logic
node --test tests/acceptance/3969/ac2-pacing.test.mjs             # deep-logic
node --test tests/acceptance/3969/ac3-refusals.test.mjs           # deep-show
node --test tests/acceptance/3969/ac4-planted-streamer.test.mjs   # deep-logic
```

No test starts a hub, an app or a browser, uses the network or a GPU, sleeps or reads a clock: every value judged is
a cell, a hash, a count, a code or a position a program wrote. Each binary is run once for its lines and waited for;
one that doesn't end in 4 minutes is stopped by its PID and reads `INCONCLUSIVE`, and a binary that can't be built or
started, or a `deep-show run` that doesn't take the scenario, reads `BLOCKED`; neither passes. Each test's own limit
is 10 minutes. A test's folder (the test disk, an evidence store) is under the system's temporary folder and is
removed when the test ends.

As readings at the base on this Mac (18 cores, shared, one-minute loads of 19 to 61), each file once with its
binaries supplied: `ac1-traverse-jitter` 0.2 s, `ac2-pacing` 0.2 s and `ac4-planted-streamer` 0.1 s, each ending at
its first reading of a bake the base refuses, and `ac3-refusals` 10.1 s, 9.5 s of it the first run of a 469 MB debug
`deep-show`. On the same binary the walker alone bakes the traverse's 3,600 steps in 0.7 s and the pacing in under
0.1 s (`BASE-FAILURE.txt`). So on the work a file is its two or so bakes and, for the jittered one, the steps it
holds: some 40 activations of at most 20 ms each. The whole suite ends well inside a minute, builds apart; under
the machine's throttle each file here waited 2 to 21 minutes for its turn.

## The surface under test

Two binaries, `deep-logic` for criteria 1, 2 and 4 and `deep-show run` for criterion 3, since criterion 3 is about
a document's check and a camera is a document's item. Both as the base has them (`deep-logic`: JSON lines in, one
reply a line, `--planted <name>`; `deep-show run`: one scenario line in, one answer `{ok, replies}`), with what
follows added. Nothing else is new.

### A piece's `world.cells@1` item (`deep-logic`)

A piece's `items` may hold, beside its `logic@1` items, an item of kind `world.cells@1`, with the issue's Fields as
its `params`, every one given in these tests:

```json
{ "kind": "world.cells@1", "params": {
    "cell_size": 75, "anchor": "walk.pos", "load_radius": 1, "unload_radius": 2, "max_resident_cells": 256,
    "cells": { "[0,0]": { "doc": "<SHA-256, 64 hex digits>", "bounds": [[0, 0, 0], [75, 16, 75]] }, "[0,1]": { } } } }
```

- `cell_size` is a bare number of meters (Conventions: "A bare number is in the field's declared unit").
- `anchor` is `<logic ID>.<name>`: a `vec3` write of count 1 of a `logic@1` item of the same piece.
- A key of `cells` is `[cx,cz]`: two integers in decimal, one comma, no space.
- `doc` is the SHA-256 of the cell's document, as lower-case hex. `bounds` is `[min corner, max corner]` in meters,
  the form a chunk's `bounds: [vec3, vec3]` has in the linked section; each cell here gives its own box, 16 m high.
- The item has no program, steps nothing and traps nothing, and no test reads a `checkpoints` row for it. A piece
  with one checks and bakes as a piece does: `bake` answers `ok: true`, and every reply field the base gives is as
  before.

A cell's document is bytes to the logic module in this task: it reads them from the disk, by their hash, and holds
them while the cell is active. Nothing here needs it to read what they say (the items, colliders and probes inside
are #3970's and #3971's), and the documents of the `deep-logic` fixtures are a few bytes of JSON that are no canvas
document.

### `bake` gains `cell_disk`: the test disk

`"cell_disk": {"dir": "<folder>", "jitter_ms": 20, "seed": 3969}` on a `bake` call is the disk every
`world.cells@1` item of the piece reads its cells' documents from. A host's knob, as #211's `store` is; never a
piece's or a document's field. Every bake here gives it.

- The document whose SHA-256 is h is the file `<dir>/<h as 64 lower-case hex digits>`. The piece carries no cell's
  document: `assets` holds the walker's program alone.
- A read is started when the module first knows its cell enters the active set: as it computes the set of the step
  the cell enters, after the step before has ended. Nothing in this task reads ahead of the anchor (the Fields give
  no lead, as `pages` has one), so a cell's activation step is also the first step its document is wanted at.
- Each read takes `jitter_ms` of jitter more than the file's own read: a whole number of milliseconds from 1 to
  `jitter_ms`, drawn for that read from a generator seeded with `seed`, so the delays vary from read to read and a
  bake with the same seed draws the same ones. With `jitter_ms: 0` a read takes the file's own time and nothing more.
  "20 ms artificial disk jitter" is `jitter_ms: 20`.
- A cell that enters at step k holds step k until its document is in: the step doesn't run before, whatever the
  delay, and its record shows the cell. No value, step, hash or record depends on `dir`, `jitter_ms` or `seed`.

### A step's record: the cells item's row

`steps[k].items.<cells ID>` is, for every step k of the bake (the item's anchor steps at every one here):

```json
{ "active": [{ "cell": [0, 0], "doc": "<64 hex>", "bytes": 26 }, { "cell": [0, 1], "doc": "<64 hex>", "bytes": 29 }],
  "deep_hash": "<16 hex digits>" }
```

- `active` is the active cell set as step k runs (The rule), in order of cx and then cz, both ascending as numbers.
  `cell` is `[cx, cz]`. `doc` is the SHA-256 of the bytes the module read from the disk for that cell and `bytes`
  how many they are: what was read, never the map's own word. The map doesn't give a document's size, so a module
  that never read the file can't answer `bytes`.
- `deep_hash` is the item's full-state hash as step k runs, 16 lower-case hex digits as a checkpoint's is: over its
  active set, each cell with the SHA-256 of the document it holds, and over anything else the item keeps from one
  step to the next. Nothing of the disk's timing and no meter is in it.

### `meters`

`meters.<cells ID>["cells.late"]` (the base's `meters`, where `pages.late` is): how many activations found their
document not yet read from the disk when their step came, each of which held its step. A reading: it is in no hash,
and no test compares it between bakes. With `jitter_ms` above 0 every read takes at least 1 ms, so it is above 0 in
any bake that activates a cell.

### The planted streamer (yours to provide)

**`deep-logic --planted cells_commit_on_read_completion`**: one more name in `crates/deep-logic/src/planted.rs`;
several names still apply together.

Under it the work has one fault: it holds no step for a read the test disk delays. Before step k it first looks at
the delayed reads it started before earlier steps, and each one it finds finished puts its cell into `active` from
step k on; then it computes the set the rule gives for step k and starts the reads of the cells that enter, as the
work does, and goes on without them. So under `jitter_ms` above 0 a cell is never in `active` at the step the rule
activates it, on any machine and whatever delay was drawn: it joins at a later step, the first that finds its read
finished, and which step that is, or whether one comes while the rule still holds the cell, is the disk's and the
machine's. Cells leave as the rule says, and a read whose cell has left is dropped: a cell that enters again starts
a new one. A read the disk doesn't delay (`jitter_ms: 0`) it waits for as the work does, so without jitter its bake
is the work's, step for step. Under jitter `cells.late` counts nothing. The reply's shape, the walker's steps,
hashes and arrays and every other field are as without it. That is the criterion's "streamer that commits loaded
cells on async IO completion": the step a cell enters is the step its read happened to end at.

### A document's `world.cells@1` item (`deep-show run`)

A document's item of kind `world.cells@1` takes the same `params`. The kind is registered, so the document check
gives it no `unknown_kind` notice, and it raises this task's refusals as issues of the reply's `issues`, each
`{"code", "severity": "error", "ids": [<the cells item's ID>], …}`, the reply's `outcome` then `refused`:

- `world.cells_camera_anchor` when `anchor` names a camera's state. The tests' form is `anchor: "cam.position"`,
  `cam` the document's `camera@1` item and `position` the field it authors (Camera `camera@1`: `target`, with
  `position`). What a frame reads of it is the camera's pose, "the active shot plus your offsets …, which are
  viewer input held in session state", so no step may read it.
- `world.cells_hysteresis` when `unload_radius` isn't above `load_radius`. The tests' form is 2 and 2.

The clean twin of each refused document, with `anchor` on the walker's array and radii 1 and 2, must be presented
with no error and no `unknown_kind` notice. So that a check or a play that reads a cell's document finds it, the
tests put each of the four in the evidence store under its SHA-256 (`<evidence>/<2 hex>/<62 hex>`), where a logic
item's program is found, and each is a small figure document of one rect; the document's `assets` doesn't list
them. No test reads what the core does with them.

## The rule

One rule, held by every criterion and by the Oracle lane. `rule.mjs` is this rule in 20 lines, and the tests
compare every step's `active` with it.

**Which step.** The active set a step's record shows is the set that stands while that step runs. Before step k,
ahead of every item's read region fill, where page moves land ("Before that step, ahead of the read region fill,
the queued moves run", Logic: world pages), the module reads the anchor array "as the steps before left it" (Logic
`logic@1`, on what a step reads of another item's arrays): the value step k − 1 wrote, and zeros before step 0,
since an array holds nothing until "After `step(k)` the logic module copies … the write region into the item's
arrays" and `init`'s write region is never copied. From that value and the set of step k − 1 alone it computes the
set of step k ("computed strictly from a declared logic array", the Scope). A cell that enters has step k as its
activation step, and step k waits for its document ("hold the step", the Scope), so step k's record shows it
whatever the disk did. So a position that step k writes first moves the set in the record of step k + 1. Both
fixtures start the walker inside cell `[0,0]`, where the zeros before step 0 lie too.

**Which cell.** A `vec3` is `[x, y, z]` with y up, "so (x, z) is the lateral plane" (Logic: library interfaces, as
built), and the map's keys are `[cx,cz]`: cx = ⌊x ÷ cell_size⌋ from the first component, cz = ⌊z ÷ cell_size⌋ from
the third, floors and not truncations, so a border belongs to the cell on its greater side. The second component
takes no part: the walker keeps it at 2 m.

**Distance.** `load_radius` and `unload_radius` count cells by Chebyshev distance from the anchor's cell,
d = max(|cx − ax|, |cz − az|): a square of (2r + 1)² cells. #978, the idea this task builds in another form, counts
its radii "by Chebyshev distance in chunks from the chunk that holds the point", and an integer radius on a square
grid has no other reading that keeps a diagonal neighbour as near as an edge one.

**The set.** With A(−1) empty, A(k) holds each cell of the map with d ≤ `load_radius`, and each cell of A(k − 1)
with d ≤ `unload_radius`: a cell loads only inside the smaller radius and unloads only past the larger, and between
them (`load_radius < d <= unload_radius`) it stays as it was.

**A cell the map doesn't hold** is never active: nothing is read for it and nothing waits for it, whether it lies
outside the 16 x 16 cells or anywhere else. The anchor's own cell needn't be in the map.

**An unload and a reload** are read off the records. An unload at step k is a cell in A(k − 1) and not in A(k). A
reload at step k is a cell in A(k) and not in A(k − 1) that an earlier step held active.

**The initial settle** of the pacing ends at the first step whose record shows the anchor past the paced border:
the step after the one whose write first crosses it. Before it the walker walks in from cell `[0,0]` and crosses
once, which loads and unloads cells as any walk does.

**Byte-identical active cell sets and full-state hashes** (criterion 1). Compared between the two bakes, step by
step, as JSON text: each step's `active` (cells, their order, each `doc` and `bytes`); the cells item's
`deep_hash`; each logic item's step hash and arrays, which find the step two bakes part at; and after the steps
every checkpoint's `deep_hash` of every item, in order. The full-state hashes are the design's: a checkpoint's
`deep_hash` (Logic: checkpoints and bake: "deep_hash: the full state's hash"), which the walker has every 60 steps,
61 in a bake, and the cells item's own at every step. So a streamer whose active set differs at one step fails on
that step's `active`, and one whose sets agree while its state differs fails on a hash. The comparison names the
first step and what differs there.

**`max_resident_cells` and `world.cells_cap`** are in the Fields and in no criterion, and no test reads them. Every
fixture gives `max_resident_cells: 256`: the whole 16 x 16 map, and more than the (2 × 2 + 1)² = 25 cells the radii
can hold at once, so no reading of the cap can refuse a fixture or trap a bake.

## Fixtures and the program

- **The map** is 16 x 16 cells, `[0,0]` to `[15,15]`, of 75 m (`cell_size: 75`), `load_radius: 1`,
  `unload_radius: 2`, the smallest radii with a gap. Each cell's document is 26 to 40 bytes of JSON,
  `{"cell":[cx,cz],"ground":"g…"}`, no two alike and of 15 different sizes, written to the test disk under its
  SHA-256.
- **The walker** (`programs.mjs`) is one `logic@1` item, `walk`, at 60 Hz, with one write, `pos: vec3`, a checkpoint
  every 60 steps and no read. Its program, 284 to 794 bytes written here, keeps its place in two mutable i64
  globals, in ticks of 0.25 m, so every position is exact in f64 and a cell's 300 ticks are whole. Its `init` does
  nothing. `step(k)` moves by the leg k lies in and writes `[x × 0.25, 2, z × 0.25]`:

  ```wat
  (func (export "step") (param $k i64)
    (if (i32.and (i64.ge_s (local.get $k) (i64.const FROM)) (i64.lt_s (local.get $k) (i64.const TO)))   ;; one a leg
      (then (global.set $x (i64.add (global.get $x) (i64.const DX))) (global.set $z (i64.add (global.get $z) (i64.const DZ)))))
    (f64.store (i32.const 4096) (f64.mul (f64.convert_i64_s (global.get $x)) (f64.const 0.25)))
    (f64.store (i32.const 4104) (f64.const 2))
    (f64.store (i32.const 4112) (f64.mul (f64.convert_i64_s (global.get $z)) (f64.const 0.25))))
  ```

  It starts at the middle of cell `[0,0]`, (37.5, 2, 37.5) m. The tests hold the bake's `walk.pos` to
  `positionAfterStep` at every step, and count the borders from the positions the bake wrote.
- **The traverse** (criteria 1 and 4): 3,600 steps, one tick a step, around a square of 3 cells a side: east to
  `[3,0]`, south to `[3,3]`, west to `[0,3]`, north back to `[0,0]`. It crosses 12 borders, with the positions steps
  149, 449, 749, 1049, 1349, 1649, 1950, 2250, 2550, 2850, 3150 and 3450 write, so the set changes in the records of
  steps 150, 450, 750, 1050, 1350, 1650, 1951, 2251, 2551, 2851, 3151 and 3451 and in no other. By the rule the
  active set holds 4 to 16 cells, 20 cells unload along the way and 3 load a second time; two sides of the square
  run along the map's edge, where the set is cut by cells the map doesn't hold.
- **The pacing** (criterion 2): 1,320 steps, 5 ticks a step. It walks in on the diagonal from `[0,0]` to the middle
  of `[2,2]` (120 steps), then paces 10 times east to the middle of `[3,2]` and back, 60 steps a pass, crossing the
  border between `[2,2]` and `[3,2]` 20 times. The first crossing is written by step 149, so the settle ends at step
  150, on 14 cells, 5 of them between the radii at every step after: the column the anchor has just left behind, at
  d = 2 = `unload_radius`, among them.
- **The documents of criterion 3** are 2D figures (`profile: figure`, #211's form) holding a `camera@1` item `cam`,
  orthographic with a `target`, a `position` and a `view_width`, a backdrop rect, the walker (its program in the
  evidence store and in `assets`) and a `world.cells@1` item `cells` over a map of 2 x 2 cells. The base presents
  each with no issue but the `unknown_kind` notice on `cells` (`BASE-FAILURE.txt`).

## Criteria to tests

IDs are `scripts/proof-change.mjs`'s `criterionId`, computed from the issue's body. Each test's title starts with
its criterion's ID.

| ID | Test | What it holds | Wrong programs it fails |
|---|---|---|---|
| `#3969.896dc71a` | `ac1-traverse-jitter`: "traversing 12 cell borders … with and without 20 ms artificial disk jitter" | Without jitter: `walk.pos` is the walker's at every step and crosses 12 borders of 256 cells in 3,600 steps; every step's `active` is the rule's set, each cell with the SHA-256 and size of its file; the cells item's `deep_hash` changes at each of the 12 set changes; the walker has 60 or more checkpoints. With `jitter_ms: 20`: every step's `active`, `deep_hash`, step hash and array and every checkpoint's `deep_hash` equal the bake without, the first difference named by step; and `cells.late` is above 0 | the planted streamer; a module that keeps every cell active, or none; one radius for both; a set read from the position the same step writes; cells counted by Manhattan or straight-line distance; y read as cz; a module that never reads a document; a full-state hash that leaves the set out; a jitter no read was late under |
| `#3969.02678d75` | `ac2-pacing`: "pacing back and forth 10 times across a cell border … 0 cell unloads and 0 reloads after initial settle" | `walk.pos` is the walker's and crosses the border between `[2,2]` and `[3,2]` 20 times; after the settle the records show 0 unloads and 0 reloads, the first one named by step and cells; every step after the settle holds a cell between the radii; every step's `active` is the rule's set | **one radius for load and unload** (below); a module that unloads at d = `unload_radius`; one that keeps every cell active, or none; a fixture whose anchor stands still |
| `#3969.4fa27d55` | `ac3-refusals`: "a document wiring anchor to camera position is refused at check with world.cells_camera_anchor" | The document with `anchor: "cam.position"` is refused: `outcome: refused` and an error `world.cells_camera_anchor` naming `cells`, and no `world.cells_hysteresis`. Its twin with `anchor: "walk.pos"` is presented with no error and no `unknown_kind` notice | **a check that admits a camera's position** (below); the merge base |
| `#3969.4fa27d55` | `ac3-refusals`: "unload_radius == load_radius is refused with world.cells_hysteresis" | The document with radii 2 and 2 is refused: `outcome: refused` and an error `world.cells_hysteresis` naming `cells`, and no `world.cells_camera_anchor`. Its twin with radii 1 and 2 is presented clean | **a check that admits equal radii** (below); the merge base |
| `#3969.6131c09a` | `ac4-planted-streamer`: "planted: a streamer that commits loaded cells on async IO completion fails criterion 1 under disk jitter …" | `deep-logic --planted cells_commit_on_read_completion` bakes the traverse with jitter 0 and 20. Without jitter every step's `active` is the rule's set. Criterion 1's comparison of the two bakes fails, naming the first step, on its active set or the cells item's full-state hash, and the two bakes differ in nothing but what is the cells item's. Under jitter its set lacks a cell at the step the rule activates it, and holds none of the rule's 28 activations at its own step. The step a cell joins at later, if one comes, is the machine's and the draw's: the test reports it and judges nothing by it | the merge base (no such name); a planted program that holds its steps, or some of them, loads nothing, or changes the walker |

Test count: 1 + 1 + 2 + 1 = 5.

## The wrong programs

Criterion 4 plants one, reached through its switch, and its test runs it and reads the failure. Criteria 2 and 3
plant none; each clause has a wrong program of this job's naming, the work with a single fault. The implementer may
keep each as a twin's lines (`twins.json`, `twins/<name>/lines.json`, #1832's form), which only the work's own lines
can spell; this suite holds no `twins.json`. The pacing test also runs its own judge on the first one's records,
made by the rule with the fault, before it reads the binary's.

| Criterion | Name | The wrong program | The test that fails, and what its message names |
|---|---|---|---|
| `#3969.6131c09a` | `cells_commit_on_read_completion` (`deep-logic --planted`) | holds no step for a delayed read: its cell joins `active` at a later step, the first that finds its read finished | `ac4-planted-streamer` reads it: the first step whose active set or full-state hash differs with and without jitter, step 0 on this fixture, and the cells missing at the steps the rule activates them. `ac1-traverse-jitter` fails on it too: "with 20 ms of disk jitter the bake isn't byte for byte the bake without it: step 0 is the first whose active cell set differs" |
| `#3969.02678d75` | `one_radius_for_load_and_unload` | the work, where a cell unloads once d > `load_radius`: `unload_radius` is read as `load_radius` | `ac2-pacing`: "after the initial settle (step 150 …) the pacing unloads 57 cells and reloads 57 … Step 211 is the first: it unloads [4,1], [4,2], [4,3] and reloads [1,1], [1,2], [1,3]" |
| `#3969.4fa27d55` | `check_admits_camera_anchor` | the work, where the document check takes an `anchor` that names a `camera@1` item's `position` | `ac3-refusals`, first test: "… anchor "cam.position", its camera@1 item's position, isn't refused at check with world.cells_camera_anchor naming the item cells", with what the check answered |
| `#3969.4fa27d55` | `check_admits_equal_radii` | the work, where the check refuses only `unload_radius < load_radius` | `ac3-refusals`, second test: "… load_radius 2 and unload_radius 2 isn't refused at check with world.cells_hysteresis naming the item cells", with what the check answered |

## Readings where the issue leaves a choice

- **"Traversing 12 cell borders"**: 12 crossings of 12 different borders, counted from the positions the bake itself
  wrote; a diagonal step that changes cx and cz at once would count two, and the traverse has none.
- **"Across a 16 x 16 cell fixture"**: the map holds 256 cells and the traverse runs along two of its edges and
  through its inside; 12 borders can't span 16 cells.
- **"With and without 20 ms artificial disk jitter"**: two bakes of one piece on one disk, `jitter_ms` 0 and 20.
  How a test knows the jitter bit: the jittered bake's `cells.late` is above 0, so a step was held for a document
  that was late; and criterion 4's test, on the same piece and disk, shows the same jitter moving the steps the
  planted streamer's cells enter. No test passes because no read was late.
- **"Pacing back and forth 10 times"**: 10 times there and 10 back, 20 crossings of one border.
- **"Within `load_radius < d <= unload_radius`"**: d is a cell's distance from the anchor's cell, and the sentence
  is about the cells the pacing leaves between the radii: with radii 1 and 2 the column behind the anchor is at
  d = 2 after each crossing, kept by `d <= unload_radius` alone, and it is neither unloaded there nor loaded again
  on the way back.
- **"A document wiring `anchor` to camera position"**: `anchor` is `<the camera@1 item's ID>.position`, a field
  that item authors.
  The Scope's wider "any `anchor` reading viewer/camera state" (a driver that reads a viewer value, another camera
  field) has no test here.
- **"Is refused at check"**: a document's check, so `deep-show run`'s `deep_show` of the document, whose reply is
  `refused` with the code among its error issues. `deep-logic`'s own `check` of a piece is not held to a code.
- **"Fails criterion 1 under disk jitter"**: criterion 1's own comparison, of the planted streamer's bake with jitter
  against its bake without, finds a first step that differs. The step a delayed read ends at is the machine's and
  the draw's: the base bakes the pacing's 1,320 steps in 0.04 s from start to reply, microseconds a step, so a read
  of 1 to 20 ms ends dozens of steps on or more than a thousand, inside a cell's stay of 449 steps or more or past
  it. So no assertion reads it. The test holds the planted streamer to what it does on any machine with any delays:
  every cell is in the set at its activation step without jitter, and none is with it. Where a cell joins later,
  and at how many places cells are missing, it reports as readings.

## Not asserted

- `world.cells_cap` and what `max_resident_cells` does; the field ranges (`u16`); a `cell_size` of 0 or less; a
  map key that is no `[cx,cz]`; an `anchor` that names no array, an array of another type or count, or another
  logic item's array in a document with several; `unload_radius < load_radius`.
- A cell's document that is missing from the disk, or whose bytes don't hash to its name; what `bounds` must hold.
- Negative cell numbers and an anchor outside the map; logic items at several step rates; a `world.cells@1` item
  with no `cell_disk` on the call.
- Checkpoints, restores, seeks, saves and a match with a cells item: #3970's criteria seek. The cells item's
  `deep_hash` is held to change with its set and to equal across the disk's timing, not to any bytes.
- `cells.late` without jitter, and its exact count with it.
- The web player; `deep-show`'s play of a document with a cells item beyond its check; drawing a cell.
- Colliders, probes, emitters, state kept across an unload (#3970); stand-ins, data layers and the shell's level
  cap (#3971).
- The design line the issue adds under Logic: world pages, and the canvas kit's planted fixture for each code the
  logic module registers: the lint lanes hold those.

## What the implementer adds outside this folder

- `crates/deep-logic/src/planted.rs`: the name `cells_commit_on_read_completion`.
- Nothing in `scripts/lanes-lists.mjs`: `lane.json` is here. Nothing in a `Cargo.toml`: the suite holds no Rust
  test. No `twins.json` is needed for these tests to run.

## What the base does, and what was not run

`BASE-FAILURE.txt` holds each file's run at the base, once each through the throttle: all five tests fail there,
each at its own assertion. It also holds what probes read of the base on these fixtures (the walker alone bakes
both paths as `positionAfterStep` says, with 61 and 23 checkpoints; the three documents of criterion 3 are
presented with the `unknown_kind` notice and no other issue) and what the tests did on a throwaway guess at the
change, kept outside the checkout and deleted.

`ac4-planted-streamer.test.mjs` was corrected after its run, so that nothing it asserts depends on the machine's
speed or on the delays the test disk draws. The corrected file was not run at the base, whose build was gone by then
(`BASE-FAILURE.txt`, section 4).

Not run: any test on the work, which doesn't exist; `ac4-planted-streamer.test.mjs` as corrected, at the base; any
file twice; Linux; the lanes. The suite has passed only on
that guess, which is no evidence: whether the real `deep-logic` can hold a step for a thread's read, and what its
full-state hash covers, are the work's to show.
