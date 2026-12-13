# Acceptance test for #4213, criterion 3: the pictures don't change (blind redraft)

Written blind, from issue #4213's body, the design and base commit `83767385a` (`origin/main`), by a job that never saw
an implementation, its pull request, the issue's comments or the other drafts of this suite. The implementing agent
doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

The criterion, `#4213.656806e0`:

> Every writer layer's picture hash in every `presented` equals the merge base's over #806's suite and #3222's
> 16-session script. A planted core that reuses a picture for a writer layer whose document changed fails, naming the
> writer layer

"The merge base" is `83767385a3ea4a6855901092470f77b7517cccaf` for this draft.

## What was read

- Issue #4213's body. `docs/canvas-primitives.md`: Invalidation and damage, Admission and latch, Writer layer.
  `docs/technical-design.md`: Dogfooding. AGENTS.md (Proof), GLOSSARY.md.
- At the base, for the surface and never for expected values: `crates/deep-show/src/hub/presented.rs`
  (`presented_revision`, `LayerPictures`), `crates/deep-show/src/canvas_side.rs` (`serve`, `play`, `answer`, `line`),
  `crates/deep-show/src/hub/bands.rs`, the `canvas` branch of `main.rs`; `packages/hub/src/canvas.ts` (`Canvas`,
  `shape`, `showCall`, `canvasCore`) and `hub-canvas.ts` (`show`, `recordRevision`, `present`).
- The suites the criterion names: `tests/acceptance/806/` (`scenarios.ts`, `helpers.ts`, `README.md`) with the `393/`
  and `384/` helpers it imports, and `tests/acceptance/3222/` with `docs/spikes/3222/harness.mjs` and `probe.mjs`.
- As models: `tests/acceptance/3262/` (a suite that plays #806's scenarios and #3222's script straight to
  `deep-show canvas`), `3828/core.mjs`, `3612/record.mjs`, `1823/record-merge-base.mjs`, `1832/README.md` (the line
  form of a twin) and `scripts/twins-lint.mjs`, `scripts/lanes-lists.mjs` (`lane.json`), `scripts/proof-binaries.mjs`
  (`DEEP_BIN_DIR`).

## Files

| File | What it is |
|---|---|
| `ac3-presented-pictures.test.ts` | The test: two tests, one over #806's suite, one over #3222's 16-session script |
| `core.ts` | Starts `deep-show canvas` from `DEEP_BIN_DIR` (else builds and runs `target/debug/deep-show`), sends one line at a time, matches each answer by its `id` |
| `scenarios.ts` | #806's suite as the lines a canvas core is sent, and the 16-session script's run |
| `script.ts` | #3222's 16-session script as its hub sends it to the core |
| `pictures.ts` | Plays a run and keeps each `presented`'s writer layers; reads the record; compares |
| `record-base-pictures.ts`, `vitest.record.config.ts` | The record script and the config it runs under |
| `base-pictures.<platform>-<arch>.json` | The record. **Not written by this job**: the Spark run records it (below) |
| `twins.json`, `twins/reuses-picture-of-changed-document/lines.json` | The planted core |
| `lane.json`, `tsconfig.json` | The folder runs alone; type-check settings |

## What the test reads

The canvas core, `deep-show canvas`, as `packages/hub/src/canvas.ts` drives it: one `{"world": ...}` or
`{"call": ...}` line in, one answer line out, `{"ok": true, "reply": ..., "presented": ..., "held": n}`. For each
answer whose `presented` is an object, it keeps `presented.doc`, `presented.rev` and, for each entry of
`presented.layers` that names a `layer` and a `doc` (a writer layer of a document on the panel), its `picture`, the
hash of the layer's picture in the evidence store. Nothing else in the answer is compared. No hub, app or agent is
started: the scenarios are played straight to the core, as #3262's suite plays the same ones.

**#806's suite** is its scenarios, from `tests/acceptance/806/scenarios.ts` (imported as #806's own replay tests and
#3262's suite import it): #393's six and #384's six scenario families as #806 plays them on the hub's canvas side, each
turned into lines (the scenario's fields but `calls` and `clock` as the world, then each call without its `at`). One
more is #806's own (its `sessions.test.ts`, criterion 2): a Claude Code and a Codex session each show #806's six-item
figure on one panel, then each shows it again, Claude Code's with its build bar moved, then a render-back, then Claude
Code's moved once more. Each scenario gets a core and an evidence store of its own; its PNG assets are put in the store
first.

**#3222's 16-session script** is the run `docs/spikes/3222/harness.mjs --sessions 16` makes, without `--patches`,
written out in `script.ts` from that file (a command, not a module: it can't be imported): 16 sessions, each with a 2D
document seeded empty and a 3D document; each session's two setup revisions, then two rounds of six calls in the
harness's rotation (a patch of one value, a check, a 2D render-back, a 3D revision, a 3D render-back, a 2D revision),
with its documents, sizes, values and seeded gaps. The calls go as the hub sends them (`showCall`, `HubCanvas.show`),
and a patch's `base` and a render-back's `rev` come from the session's last reply, as in the harness. The order across
sessions is this suite's choice, since the harness runs them side by side: a call goes when its session's seeded gaps
say it would if no call took any time.

The script is played in two worlds, each on a core of its own, both by the harness's own rules:

- **The harness's own world file**, which seeds each 2D document empty at revision 0 (it writes this one when it is
  given no `DEEP_HUB_TEST_SHOW`).
- **A world file that seeds no document**, every document only placed on the panel (the harness uses whatever world
  file `DEEP_HUB_TEST_SHOW` names, and writes nothing to it).

The first draft's run on Linux showed that in the harness's own world the merge base never changes a writer layer's
picture. The reason, as read from the base's code (`hub.rs` `current`, `presented.rs`) and not run apart: the seeded 2D documents are shared documents, which give no picture, and the only
pictures are the 3D documents' 2D overlays, the same badge in every revision (the box moves in the scene, not the
picture). Over that world alone, a core that reuses pictures can't fail, and the test said `BLOCKED`. In the world that
seeds nothing, each session's 2D figure is its own document, with a picture that changes with its build bar's width at
each whole revision and check. Its patches are refused there (a patch reaches only a seeded document, #1721); that is
the merge base's behaviour too and is compared like any other line. The guard that some writer layer's picture changes
counts over both worlds together.

**The record** holds, per run, a hash of each line sent (the evidence store's path left out) and every `presented`
with its writer layers' pictures, from the merge base's core on one platform. The record script plays every run twice
and records nothing if the two plays differ.

## How the comparison judges

For each run the test plays the same lines on the core under test and compares them with the record:

- A line that isn't the line recorded at that place (a reply the next line is built from differed) is `BLOCKED`,
  naming the line: what follows is no longer the record's script.
- For every writer layer in every `presented` of the core under test, the merge base's `presented` at the same line
  must hold that writer layer (same `doc` and `layer`) with the same `picture`. A layer with another picture, a layer
  the merge base's `presented` didn't hold there, and a `presented` where the merge base presented nothing each fail,
  naming the writer layer, its document and the line.
- A line where the merge base presented and the core under test didn't fails. So does a missing writer layer of the
  presented document itself. A writer layer of another document on the panel that the core under test leaves out is
  not a failure: the issue's Scope lets the panel be bounded.
- Two guards keep it from passing on nothing: some writer layer's picture must change across the merge base's record
  of the run's set (else no core that reuses a picture could fail), and once per test the comparison must name a
  writer layer whose picture this suite altered in a copy of the run (else `BLOCKED`).

A failure is `node:assert`'s `AssertionError`, its message starting `AC3 #4213.656806e0` and naming each writer layer
(`writer layer "<layer>" of doc <doc> in the presented of line <n> (doc <doc> at rev <r>) has picture <a>, where the
merge base's is <b>`). What can't be judged throws a plain `Error` starting `BLOCKED` (no record for this platform, a
record of another commit, a core that refuses a world, lines that left the record's script) or `INCONCLUSIVE` (a line
with no answer in 10 minutes).

## How to record

The Spark run records it, in a checkout of this branch, whose program files are the merge base's (this branch adds
only this folder). The record script refuses unless `crates/`, `packages/`, `Cargo.toml` and `Cargo.lock` equal
`83767385a`, and unless `DEEP_BIN_DIR` is given.

```sh
npm ci --ignore-scripts
scripts/lease cargo build --locked --bin deep-show
DEEP_BIN_DIR=$PWD/target/debug node node_modules/vitest/vitest.mjs run --config tests/acceptance/4213-redraft-ac3b/vitest.record.config.ts
```

It writes `tests/acceptance/4213-redraft-ac3b/base-pictures.<platform>-<arch>.json` (`linux-arm64` on the Spark),
which is committed. Pictures are rasterized on the CPU, but a record is read only on the platform and architecture it
was taken on: a run elsewhere is `BLOCKED` until that platform is recorded the same way.

## How to run

```sh
npm ci --ignore-scripts
node node_modules/vitest/vitest.mjs run tests/acceptance/4213-redraft-ac3b/ac3-presented-pictures.test.ts
DEEP_BIN_DIR=<a build of the change> node node_modules/vitest/vitest.mjs run tests/acceptance/4213-redraft-ac3b/ac3-presented-pictures.test.ts
node node_modules/typescript/bin/tsc -p tests/acceptance/4213-redraft-ac3b/tsconfig.json
```

Without `DEEP_BIN_DIR` the test builds `deep-show` with `cargo build --locked --bin deep-show` and runs
`target/debug/deep-show`. Node 24.22, `git`. Temporary folders are `/tmp/dh4213p-*`, removed after; each core is
stopped by its PID. Nothing uses the network. The folder's `lane.json` puts it in `alone` and its test file in `slow`:
#3222's script is about 224 calls on one core with 32 documents on its panel, which on the merge base rasterizes every
writer layer of the panel for each presented revision.

## The planted core

`twins/reuses-picture-of-changed-document/lines.json`, in the line form of `tests/acceptance/1832/README.md`, edits
`crates/deep-show/src/hub/presented.rs`: where `presented_revision` looks up a writer layer's kept picture, it also
takes the kept one whenever it was rasterized at the same size, whatever the layer's document now holds:

```rust
if let Some(kept) = pictures.kept.get(&key).filter(|k| unchanged(k) || k.size == size) {
```

So a writer layer whose document changed keeps its first picture. Both tests fail on it at their assertion, naming
that writer layer: in #806's two figures Claude Code's layer of `01JB7D...01` keeps the picture of the first figure
after its build bar moves, and in #3222's script in the world that seeds no document each session's 2D layer keeps
its first picture through its later revisions and checks.

The lane lays the twin over the change. If the change rewrites that lookup so the line no longer matches, the twin
reads `BLOCKED` in the before lane; remake it with the same one-place change in the change's own lookup (reuse a
writer layer's kept picture when only its size matches, whatever its document's revision or items), keeping the twin's
name. The test stays as it is.

Run by hand: lay the edit in a scratch checkout of the change, `cargo build --locked --bin deep-show` there, and run
the test above with `DEEP_BIN_DIR=<that checkout>/target/debug`.

## Readings where the issue leaves a choice

- **"In every `presented`"** is every core answer that carries a `presented` object: the answer to each call that made
  a revision, as `canvas_side.rs` `answer` gives it. `presented` calls at another display scale (the app's) are not
  made: no app is part of these runs.
- **"The merge base's"** is a record taken once from the merge base's core, not a second core run beside the test:
  the record script is what the brief asks for, and the proof lanes give a test one `DEEP_BIN_DIR`.
- **"#806's suite"** is its scenarios (its criterion 1's replays of #393 and #384, and its criterion 2's two
  figures), played straight to the core. Its `settle` scenarios (a frame held by a fault; what they read is a time),
  its live tests and what its app draws need a hub, an app or real agents and are not played; their documents are
  the same boards the played scenarios present.
- **The 16-session script's order across sessions, its playing without a hub and its second world** are this
  suite's (above).
- **A writer layer** is an entry of `presented.layers` with a `layer` and a `doc`; the question card's row has no
  `doc` and is not one.

## What isn't asserted

- That fewer pictures are rasterized, or any time: those are the issue's criteria 1, 2 and 4.
- The PNG bytes behind a hash, and what the app draws.
- The hub: `packages/hub` isn't run. A change that bounds the panel in the hub's world is not seen here.
- Writer layers of other documents that the core under test leaves out of a `presented`.

## The base

This job ran nothing on its own machine. The first draft's one run, on Linux (aarch64) at the base: `tsc` exit 0, the
record exit 0, the #806 test passed on the base and failed on the planted core; the #3222 test was `BLOCKED` on both,
no picture changing in the harness's own world (above). This draft adds the second world; its record is taken again
on the next run, since the record's runs changed.
