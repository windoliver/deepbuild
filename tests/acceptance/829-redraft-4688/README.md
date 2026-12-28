# #829.bc21281b, blind redraft (4688)

Criterion: "Budgets, on the reference Mac in the local preflight, compared with the merge base: the fold check on a
spread with ten cards runs in under 2 s, and a six-spread book with 40 cards exports in under 10 s."

## What was read

Issue #829's body, issue #4609's body (the timing rule), and in the export of main `98d8c9d0e`: `AGENTS.md`,
`docs/technical-design.md` (How we know version 0 works, the budget paragraph), `docs/parallel-proof.md` section 12a,
`scripts/benchmark.mjs` (`judgeLimit`, `fingerprint`, `idleMark`, `idleSince`), `tests/acceptance/1832/README.md` (the
line form), and to learn the surfaces: `crates/deep-show/src/main.rs` (the `run` protocol), the `deep-canvas-popup`
crate's model, `crates/deep-show/src/geometry_audit.rs` and `geometry/popup.rs` (sweeps keyed by spread), the dieline
export, and `benchmarks/popup.mjs` (the scenario frame of sessions, panels, claims and the export call).

## Running

Node 24. Build a release deep-show first (the budget is a release build's):

```
cargo build --locked --release -p deep-show --bin deep-show
node --test 'tests/acceptance/829-redraft-4688/*.test.mjs'
```

The binary is read from `target/release/deep-show`, or `$CARGO_TARGET_DIR/release/deep-show` when that is set. A
missing binary throws `BLOCKED`. Run alone (`lane.json`): the tests time wall clock.

## What the tests do

`book.mjs` builds the fixtures: a 320 by 220 mm spread whose cards are parallel-fold tents, each glued along two lines
parallel to the gutter, one on each page, with a mountain fold on the gutter, stacked in bands along the gutter so no
two touch. Each card's art is a PNG over 300 dpi at the card's physical size, kept in the scenario's evidence folder.
Each spread declares `spine_gap: 12`, so the closed stack fits.

- `the fold check on a spread with ten cards`: one spread, ten cards. One check is a `deep-show run` that shows the
  spread and asks the verdict of a claim whose one requirement is the geometry audit with the spread's angle swept at
  19 samples (every 10°). Each check must answer `PASS`.
- `a six-spread book with 40 cards`: six spreads of 7, 7, 7, 7, 6 and 6 cards. One export is a `deep-show run` that
  shows the book and exports it with `video.codec: dieline`, defaults (A4, PDF). Each export must answer `exported`,
  its receipt's sheets must place each of the 40 cards once, and the file must not be empty.

Expected values: under 2,000 ms per fold check, under 10 s per export, judged by `judgeLimit` on five runs after one
warm-up.

## Timing (#4609)

Each run is timed by wall clock from the test process. A run repeats the operation `ceil(400 ms / warm-up)` times
(at least once) and the reading is the mean per operation, so each run lasts over 100 ms and `idle` is read. Each run
takes `idleMark()` before and `idleSince()` after, and the one-minute load at its start and end.

The load is pinned: before `scripts/benchmark.mjs` is imported, `os.loadavg` is replaced by one that reads the core
count plus 16 and `syncBuiltinESMExports()` is called, so every `loads` reading is above the cores; `os.cpus()` stays
real, so `idle` is real. The test asserts the runs read the planted load.

- `PASS` passes; `FAIL` and `BLOCKED` fail.
- `INCONCLUSIVE` when the judge's reason names the machine (not a reference Mac, power, Low Power Mode, thermal state,
  missing macOS build) or a run's `idle` is under 1,000 or null: skip, message starting `INCONCLUSIVE`.
- `INCONCLUSIVE` otherwise, on a fit reference Mac with every run's `idle` at 1,000 or more: failure.

## Twin

`twins/judge-reads-the-load/lines.json` replaces `judgeLimit`'s three idle lines with a judge that reads the load: a
run whose `loads` start or end reads at or above `cpus().length` is loaded and the result INCONCLUSIVE, and `idle` is
ignored. With the load planted above the cores, on a fit reference Mac with idle cores, both tests fail at
`assert.equal(verdict.status, 'PASS', ...)`.

## Readings where the issue leaves a choice

- "The fold check runs in under 2 s": the wall time of a whole `deep-show run` that shows the spread and judges the
  check, process start included, stricter than the check alone. The program's own `timing.check_ms` is not used.
- "Exports in under 10 s": the wall time of a whole `deep-show run` that shows the book and writes the dieline.
- "Compared with the merge base": #829's merge base had no popup module, so neither operation runs there and there is
  no base side to compare; the limits are judged absolutely. The design's 50% p50 rule against the merge base applies to
  later changes once main holds the task, and is not judged here.
- "In the local preflight": the tests are a timed acceptance file, run alone as `lane.json` says.
