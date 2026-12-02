# Acceptance tests for #1858: a typo in a document's budget, transport or seed, or in a graph's groups, is refused

Written first, blind, by a job that saw only the issue (its body; it has no comments), the design and the base commit
`3ff4b6af7` (origin/main). No implementation existed and none was designed here. The implementing agent doesn't edit
these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (technical design: Dogfooding).

## What was read

- Issue #1858: Scope, the eight acceptance criteria, Proof.
- `AGENTS.md`; `docs/canvas-primitives.md` "Document envelope" and "The cost model" (`node scripts/design-section.mjs
  --issue 1858`), and its "Look `look@1`: line profiles"; `docs/technical-design.md` "Dogfooding".
- Base sources, for the surfaces the issue names: `crates/deep-canvas/src/budget.rs`, `document/check.rs`,
  `document/check/transport.rs`, `document/mod.rs` (`ENVELOPE_KEYS`, `Issue`), `registry/mod.rs` (`core()`,
  `Registry`); the seed readers in `crates/deep-canvas-drawn/src/{geometry,spec}.rs`,
  `crates/deep-canvas-marks/src/{drawn,scene}.rs`, `crates/deep-canvas-scene3d/src/{scene,scene/scattered}.rs`,
  `crates/deep-canvas-motion/src/{doc,cues,doc/channel_of}.rs` and `crates/deep-effects-render/src/drawn.rs`;
  `crates/deep-canvas-graph/src/{module,view}.rs`; `crates/deep-show/src/main.rs` (how a build seals its modules),
  `crates/deep-show/tests/{gallery,composites}.rs`; the shipped documents under `packs/`, `crates/*/fixtures`,
  `crates/deep-show/gallery`, `benchmarks/canvas`.
- How proofs run: `scripts/proof-runs.mjs` (twins, tags), `scripts/twins-lint.mjs` (twins are `lines.json`),
  `scripts/lanes.mjs` (lane.json), and the suites `tests/acceptance/2700`, `2014`, `3927`.

What the base does (seen in `BASE-FAILURE.txt` and scratch runs): `budget`, `transport` and `seed` are envelope keys
whose members nobody checks, so every AC1 to AC5 document checks with no issue at its path, in the core's own build
and in one with the motion module. Drawn-line breaks are seeded by the item's ID and the profile's own seed alone,
so two documents that differ only in ID break a line identically; scene3d reads an absent seed as 0, while the motion
module reads it as FNV-1a of the ID. graph@1's check already refuses `groups: "boxes"` (`out_of_range` at
`items/flow/params/groups`, from the field's form `box | none`), and `groups: "none"` lays out with no group box.

## Run them

```sh
source ~/.nvm/nvm.sh && nvm use 24
node --test tests/acceptance/1858/*.test.mjs
```

From the checkout root, cargo on `PATH`. The first file to run builds the probe (unoptimized, no debug info) into
`target/acceptance-1858` (about 4 minutes cold, under 1 GB); a probe that can't be built or prints no report fails
its test as `BLOCKED`. No file is timed. `lane.json` runs the folder alone: every file builds the probe.

## The surface under test

`probe/` is a small Rust program outside the workspace that calls the canvas crates through their public entries
and prints one JSON line. `helpers.mjs` lays a copy at `target/acceptance-1858/probe` (paths rewritten from there) and
builds it with `--locked`, falling back to `--offline` and then plain, so a checkout's unused `[patch]` entries never
rewrite `probe/Cargo.lock`. Its modes:

| Mode | Calls | Used by |
| --- | --- | --- |
| `core` | `deep_canvas::document::check` (the core's own build, `registry::core()`: no canvas module, so no motion module) | AC1-AC5, AC8 |
| `modules` | `check_in` with a build sealed from text, look, marks2d, data, graph, motion and scene3d | AC5, AC7 |
| `breaks` | `deep_canvas_marks::drawn::read_look` and `scene::frame_planted`: each stroked run's ends | AC6 |
| `scene3d` | `deep_canvas_scene3d::scene::evaluate`: each solid's `op.doc_seed`, the seed its material operator keys from | AC6 |
| `stagger` | `deep_canvas_motion::program::Program::compile` and `eval::frame`: x of six dots in a seeded stagger at 0.9 s | AC6 |
| `graph` | `deep_canvas_graph::view::place`: the laid-out nodes and group boxes | AC7 |

If the change renames one of these, the probe stops building and every test fails `BLOCKED`: a dispute for the blind
redraft, not an edit. `seeded.mjs` holds AC6's documents; a u64 seed above 2^53 is written into the JSON text as
digits, never through a JS number.

Issues are matched by `path`, `code` and `severity` only. Message wording is left open, with one exception stated
below (AC3).

## Criteria

### AC1 `#1858.177e5953` (`ac1-class.test.mjs`)

`budget: {class: "figur"}` is refused `out_of_range` at `budget/class` (Scope: a class that isn't one of the six is
`out_of_range`), and the document doesn't check clean; the same document with `class: "figure"` raises nothing at a
`budget` path. Base: fails, no issue. Twin `class-read-as-figure`: `Class::parse` reads any class as `figure`, a reader
that reads an unknown class as a default.

### AC2 `#1858.241448b0` (`ac2-caps.test.mjs`)

Two tests: `frame_gpu_ms: "1"` is refused `out_of_range` at `budget/frame_gpu_ms` (Scope: a cap that isn't a number);
`verts: 10` is refused `unknown_field` at `budget/verts` (Scope: a member nothing reads). Base: both fail.

### AC3 `#1858.6b0fa843` (`ac3-uncounted.test.mjs`)

Nine tests, one document each, for vertices, items, instances, insets, voices, effects_gpu_ms, ambient_fps, build_ms
and rebuild_ms: each `{class: "figure", <cap>: 10}` is refused `unknown_field` at `budget/<cap>`. "As a cap this build
doesn't count" is tested as: the refusal's `what` differs from the `what` of the typo `verts`'s refusal, so a cap the
design lists and a typo are told apart; the exact words are not asserted. Run in the core's own build, where no module
counts any of them. Base: all nine fail.

### AC4 `#1858.cd209ccf` (`ac4-transport.test.mjs`)

`transport: {spna: "10s"}` is refused `unknown_field` at `transport/spna`; `transport: {reduced_motion: "slw"}` is
refused `out_of_range` at `transport/reduced_motion`, where `"slow"` raises nothing there. Base: both fail; the base's
transport check reads only `frame_rate` and `sample_rate`, the criterion's planted program. Twin `rates-only` hands the
change's transport check a copy of the document whose transport holds only the rates.

### AC5 `#1858.81e727d9` (`ac5-seed.test.mjs`)

Four tests: `seed: -1` and `seed: "x"`, each in the core's own build (no canvas module, so no motion module) and in the
build with the motion module, are refused at `seed` with severity `error`; `seed: 7` raises nothing there. The code is
not asserted: the Scope says only "refuses ... naming it". Base: all four fail (the motion module refuses a bad seed
only when it compiles a program, not in the check).

### AC6 `#1858.f1223a35` (`ac6-seed-readers.test.mjs`)

The document: a figure with one `path@1` stroked with the look's line `nib`, whose profile has
`breaks: {every: 40, gap: 6}` and `seed: "document"` (the profile's seed taken from the document's, as the #149
fixtures write a paper seed), in a drawn look with a paper ground.

- Two documents with no seed, IDs `brook-north` and `brook-south`, same items: each line breaks into more than two
  runs, and the runs differ. Base: fails, identical runs. Twin `breaks-seed-zero`: the drawn geometry's seeded hash
  ignores its seed, a reader that reads every seed as 0.
- For each of those IDs, with seed S = FNV-1a 64 of the ID (`hash(id)` as the motion module reads it today, its
  `doc::fnv1a`; `helpers.mjs` computes it, and the motion module's base output confirms it): scene3d's solid with a
  `gpu.material@1` operator reads `doc_seed` = S for the document with no seed; drawn marks break the line with no
  seed as with `seed: S`; and the motion module's seeded stagger places the dots with no seed as with `seed: S`
  (and differently with `seed: 7`, so the comparison is not vacuous). Base: fails at scene3d (reads 0).

### AC7 `#1858.6e0508d4` (`ac7-groups.test.mjs`)

A board with one graph@1 item `flow`, four nodes in groups `early` and `late`.

- `groups: "boxes"` is refused `out_of_range` at `items/flow/params/groups` (where `"box"` raises nothing there).
  Base: passes (the base already refuses it). Twin `groups-any-name`: the graph module's field form for `groups` is
  `name`, a check that takes any word.
- `groups: "none"` raises nothing at that path, and `view::place` lays out all four nodes with no group box, where
  `"box"` draws both groups' boxes. Base: passes. Twin `none-boxed`: `place` boxes a graph whose nodes name groups
  whatever `groups` says.

### AC8 `#1858.cadee9b2` (`ac8-shipped.test.mjs`)

`helpers.mjs` lists the tracked JSON files under `packs/`, `crates/`, `packages/` that lie in a `fixtures/`,
`examples/` or `gallery/` folder, plus `benchmarks/canvas/`, leaving out `twins/` folders (planted wrong documents)
and `crates/deep-show/kit-corpus/` (kit cases), and takes every document in them (an object with `format: 1`, a
`profile` and `items`, at any depth, so a verbs fixture's `document` and `reference` and a parity fixture's sides
count) that has a `budget`, `transport` or `seed`: 110 documents in 70 files at the base (fewer than 100 is
`BLOCKED`). The test asserts the core check raises no issue at `budget`, `transport`, `seed` or under them for any.
Base: passes. Twin `closed-keys-refused`: the envelope check refuses `budget`, `transport` and `seed` as unknown
fields.

Open question: "still checks clean" is tested as "raises nothing at the keys this issue closes, in the core check". A
whole clean check of each document needs every canvas module and pack of the full build (deep-show's seal, which
this suite doesn't build); the keys the shipped documents use (`class`, `frame_rate`, `span`, `start` and a u64 `seed`)
are all read by the core, so the core check is where this change could refuse them.

## Twins

Each is a `lines.json` (`scripts/twins-lint.mjs`: no whole-file twins), its `find` lines taken from the base. Only
AC7's and AC8's twins are needed by the before lane (their tests pass on the base); AC1's, AC4's and AC6's tests fail
on the base itself, the planted program those criteria name, and their twins are there as the criteria ask. A twin
whose `find` lines the change rewrote is stale: write its lines again against the change's file.

Each was run by hand on the base, laid in place by a script that applies `lines.json` as `proof-runs.mjs` does, then
restored with `git checkout -- <file>` (`git status` clean apart from this folder after each):

| Twin | File | Test run | Result on the twin |
| --- | --- | --- | --- |
| `none-boxed` | `crates/deep-canvas-graph/src/view.rs` | `ac7-groups.test.mjs` | "none" fails at "no group box is drawn" (`["early","late"]`); "boxes" passes |
| `groups-any-name` | `crates/deep-canvas-graph/src/module.rs` | `ac7-groups.test.mjs` | "boxes" fails, the check returns `[]`; "none" passes |
| `closed-keys-refused` | `crates/deep-canvas/src/document/check.rs` | `ac8-shipped.test.mjs` | fails, naming `benchmarks/canvas/core_view.json` refused `unknown_field` at `budget` and `transport` |
| `class-read-as-figure` | `crates/deep-canvas/src/budget.rs` | `ac1-class.test.mjs` | fails, the check returns `[]` |
| `rates-only` | `crates/deep-canvas/src/document/check.rs` | `ac4-transport.test.mjs` | both fail, the check returns `[]` |
| `breaks-seed-zero` | `crates/deep-canvas-drawn/src/geometry.rs` | `ac6-seed-readers.test.mjs` | the "different breaks" test fails at its assertion, both documents breaking alike; the hash(id) test fails at scene3d as on the base |

## Files

| File | What |
| --- | --- |
| `ac1-class.test.mjs` ... `ac8-shipped.test.mjs` | the tests, one file per criterion |
| `helpers.mjs` | builds and runs the probe; the envelope; issue matching; FNV-1a; the shipped-document scan |
| `seeded.mjs` | AC6's documents and the probe calls that read each module's seed |
| `probe/` | the Rust probe and its lockfile |
| `twins.json`, `twins/<name>/lines.json` | the planted wrong programs |
| `lane.json` | alone: every file builds the probe |
| `BASE-FAILURE.txt` | the base run's output |
