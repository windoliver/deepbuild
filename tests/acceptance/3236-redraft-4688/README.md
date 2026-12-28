# #3236's budget criterion, blind redraft for #4609's timing rule

Criterion `#3236.b81a558a`: "Budgets, on the reference Mac in the local preflight, compared with the merge base: the
value adds under 0.1 ms to a mark set's check at 100,000 rows, and a frame with no focus in the set costs nothing more.
The 0.1 ms is a target, to be measured."

## What was read

Issue #3236's body and the criterion above, issue #4609's body, `AGENTS.md`, `GLOSSARY.md`, `docs/technical-design.md`
(How we know version 0 works, Wrong programs, Dogfooding, Failing on an assertion, Criteria to tests),
`docs/parallel-proof.md` 12a, `scripts/benchmark.mjs` (`judgeLimit`, `idleMark`, `idleSince`, `fingerprint`),
`benchmarks/canvas.mjs`, the code that computes the value (`crates/deep-canvas-marks/src/data/holds.rs`,
`crates/deep-play/src/access.rs`, `crates/deep-player/src/play.rs`, `crates/deep-show/src/picks/reading.rs`), the frame
entry (`deep_canvas_marks::scene::frame`), and as conventions `tests/acceptance/2700/` (an out-of-workspace probe),
`tests/acceptance/191/helpers.ts` (the merge base exported and built apart),
`tests/acceptance/4291-redraft2-merge-base/` (the merge base read at run time), `tests/acceptance/4609/` and
`tests/acceptance/1832/README.md` (the line form of a twin). #3236's own suite was not read.

## How to run

```
npx vitest run tests/acceptance/3236-redraft-4688/
```

It runs alone (`lane.json`). It needs git (the merge base is `git merge-base HEAD origin/main`, as the other budget
suites read it), cargo and the pinned toolchain. Wall time: two cold release builds of the probe, about 5 to 10 minutes
the first time (the second reuses the registry crates in the shared target folder), then under a minute of timing.

## What is measured

`probe/` is a small Rust program outside the workspace (an empty `[workspace]` table). Each run lays a copy under
`target/acceptance-3236-redraft-4688/probe` (its paths pointed at that checkout's crates, its lockfile seeded from the
checkout's `Cargo.lock`) and builds it `cargo build --release` with `RUSTC_WRAPPER` empty into
`target/acceptance-3236-redraft-4688/build`. It is built twice: from this checkout, and from the merge base exported by
`git archive` into `target/acceptance-3236-redraft-4688-base/<sha>` with `--no-default-features` (frame mode only, so it
builds on a base that has no value at all).

The fixture is one `marks@1` point set of 100,000 rows on the layer `main`: x in seconds, 0 to 99,999; y in metres,
2 + (row mod 39). The frame is drawn with the roles `ground` and `ink`, both of which `scene::frame` needs.

- **The value** (`probe value 400`): what a tree adds for a mark set's node, as `deep_play::access::tree_with` does it:
  `bound_rows`, then `holds(…, Walk::Reading)` and the value's text, repeated until 400 ms have passed in the timed
  loop. A run's reading is the loop's time over its repetitions, ms per check. Every 1,000th row's y is missing (NaN), so
  the value must read `99900 rows drawn, x seconds 1 to 99999, y metres 2 to 40, 100 missing`; the test checks that
  first. Limit: 0.1 ms.
- **A frame with no focus in the set** (`probe frame 400`): `deep_canvas_marks::scene::frame` of the same set with no
  missing value (so the merge base draws the same rows), with no focus anywhere, repeated until 400 ms have passed.
  Each run times this build's probe and the merge base's one after the other (the order swapped each run), and its
  reading is this build's ms per frame over the merge base's. Limit: 1.02.

Each test takes a warm-up and five runs. Every run lasts over 400 ms (the probe's own loop target, plus building its
document), so each run's `idle` is read.

## Judging (#4609)

Each budget is judged once by `judgeLimit` from `scripts/benchmark.mjs`, imported, with `limit`, the five `runs`, this
machine's `fingerprint()`, `loads` and `idle` (from `idleMark()` before each run and `idleSince(mark)` after it). The
one-minute load is pinned: before `scripts/benchmark.mjs` is imported, the test file replaces `os.loadavg` with one
answering four times the core count plus one and calls `module.syncBuiltinESMExports()`; the cores' ticks
(`os.cpus()`) stay real. Each run's `loads` entry is that pinned reading at its start and end.

- FAIL fails the test.
- PASS passes.
- BLOCKED (and any probe that can't build, run or report) throws, naming why.
- INCONCLUSIVE: the test asks the judge whether this machine can judge at all, with five runs of 0 against a limit of
  1, loads of 0 and an `idle` of 1,000 for each run. If that reads PASS (a fit reference Mac by the judge's own
  fingerprint checks) and every real run's `idle` is 1,000 or more, the INCONCLUSIVE is a failure at an `expect`: the
  judge read the load. Otherwise the test skips with a message starting `INCONCLUSIVE`.

## Wrong program

`twins/decides-by-load/lines.json` (named for `#3236.b81a558a` in `twins.json`) replaces `judgeLimit`'s three idle
lines in `scripts/benchmark.mjs` with ones that call a run loaded when its load at start or end is at or above
`cpus().length`, and ignore `idle`. With the load pinned above the cores, it reads INCONCLUSIVE on every run, so on a
fit reference Mac with cores to spare both tests fail at their verdict `expect`.

## Readings where the issue leaves a choice

- **"A mark set's check".** The value is computed where the accessibility tree is built (`tree_with` in
  `crates/deep-play/src/access.rs`), so "the value adds" is read as the time that code adds per mark set: the
  `bound_rows`, `holds` and text calls. `holds` reads and decodes the set's rows itself, so that work is counted.
- **"Compared with the merge base", for the value.** The merge base computes no value, so what the value adds is the
  value's own cost; the probe times it directly rather than as a difference of two whole checks, which at 100,000 rows
  would be far noisier than 0.1 ms. The merge base is still read and built, for the frame.
- **"Costs nothing more".** Read as a ratio within 2% of the merge base's frame (limit 1.02, the floor the repo's
  instruction judge also takes as no change), since an exact 0 can't be judged on a clock. The frame is the marks
  module's `frame`, which no reading focus reaches; a host's per-frame work outside it (the app's hub) isn't timed.
- **On main itself** the merge base is HEAD, so the frame ratio reads about 1.0 there; that shows the suite builds,
  reads and times, not that the change holds.
