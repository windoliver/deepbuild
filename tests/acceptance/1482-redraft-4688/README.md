# #1482, the hover's timed criteria, redrafted blind for #4609

A blind redraft of the timed parts of two criteria of #1482, written from the issue, #4609's rule for timing judges,
the design (How we know version 0 works; Numbers version 0 has to hold, the Chrome frames row), docs/parallel-proof.md
and the code of the export at main 8bb1ff2e8. The issue's own test folders were not read.

## What it tests

| Criterion | Test | Expected values |
|---|---|---|
| `#1482.a421202d` | `hover.test.ts`, first test | Over 200 hovers of the 1,000-row list in a 1936 × 1584 px window: CPU per hover frame at p95 under 2 ms, and that p95 under 25% (0.25) of a complete frame's CPU at p95. Each judged by `judgeLimit` on five runs after a warm-up. |
| `#1482.af597f82` | `hover.test.ts`, second test | The same 200 hovers over the list at 10,000 rows: each hover frame builds the same `[rows, elements]` as at 1,000 rows, frame for frame (checked on every run, on any Mac that can judge); and CPU per hover frame at p95 at 10,000 rows over the same at 1,000 rows within the lane's margin, under 1.5, judged by `judgeLimit` on five runs after a warm-up. |

## The surface

- `deep-drive`, built as a release with the `frame-clocks` feature (`cargo build --locked --release -p deep-replica
  --bin deep-drive --features frame-clocks`), the build crates/deep-replica/Cargo.toml names for timing the hover. The
  binary is copied out of `target/release` (or `$CARGO_TARGET_DIR/release`) once per file.
- A replica launched with `frames: "dirty"`, `read_back: "off"`, `size: [968, 792]` at `scale: 2` (1936 × 1584 device
  px), on a record of N working sessions in one project (a `session.start` and a `row.set` each, as
  benchmarks/app-select-700.mjs writes them). Row n has the same title, `since` and order key whatever N is, so the rows in
  view at 1,000 and at 10,000 rows are the same rows.
- `see` gives the session rows wholly inside the window. Then 200 `act` hovers at a point (device px), each at the centre
  of the next row in view, top to bottom and round again, so each hover moves the pointer onto another row. Then 20
  `refresh` calls, each a complete frame (every view renders). Then `close`, whose `frames.list` gives each frame's step,
  whether it drew, `rows`, `elements` and `cpu_ms`.
- A hover frame is a drawn frame of a hover's step; every hover must draw at least one, and every frame read must carry
  `cpu_ms` (a build without the clocks reports `null`).

## Timing (#4609)

- Every verdict is `judgeLimit` from scripts/benchmark.mjs, imported, never copied. Each run is one whole journey
  (criterion 1) or a pair of journeys, 1,000 and 10,000 rows in alternating order (criterion 2): seconds each, so every
  run is far over the 100 ms the idle reading needs. `idleMark()` is taken before each run and `idleSince()` after it,
  and each call gives `idle` and `loads`.
- The load is pinned: before scripts/benchmark.mjs is imported, the test process's `os.loadavg` is replaced (through the
  CommonJS `node:os` object and `syncBuiltinESMExports()`) by one that answers twice the core count plus one. `os.cpus()`
  stays real, so `idleSince` reads the kernel's counters. The `loads` given to the judge are those planted readings.
- Whether this machine can judge at all is asked first, by `judgeLimit` on five runs of 0 with loads of 0 and every run
  one core idle: anything but PASS (off a reference Mac, on battery, Low Power Mode, thermal state) skips the test with a
  message starting `INCONCLUSIVE`, before the build. The loads of 0 there keep that question honest under a judge that
  reads the load.
- Verdicts: FAIL fails. With every run's `idle` at 1000 or more, anything but PASS fails the test (the judge read the
  load, or the five runs straddle the limit). With a run under one core idle, or unread, a non-PASS skips with a message
  starting `INCONCLUSIVE`.

## Wrong program

`twins/decides-by-load/lines.json` edits `judgeLimit` in scripts/benchmark.mjs: the three lines that read `idle` become
three that call a run loaded when its one-minute load at start or end is at or above `cpus().length`, and `idle` is
ignored. With the load pinned above the cores, it reads INCONCLUSIVE on a fit reference Mac with cores to spare, and each
test fails at `expect(verdict.status).toBe('PASS')`. `twins.json` names it for both criteria.

## Run

`npx vitest run tests/acceptance/1482-redraft-4688` on a reference Mac, alone (`lane.json`). The build is made by
whichever test runs first. A cold release build of deep-replica with GPUI's profiler is the largest share of the time;
the twelve and six journeys add a few minutes.

## Readings where the issue leaves a choice

- 1936 × 1584 is the window in device pixels, as the design gives canvas frames: 968 × 792 points at scale 2.
- "Hovering 200 rows" is 200 hover moves, each onto the next row in view of the 1,000-row list (the Scope's journey
  list), cycling through the rows in view; no wheel scrolls between them.
- "CPU per frame" is `cpu_ms`, the main thread's CPU for a frame the replica's clock drew. "A complete frame's" is the
  p95 of the 20 refresh frames' `cpu_ms` in the same journey, and the 25% is judged on the ratio per run.
- "The lane's margin" is the perf lane's margin, 0.5, the one every task in benchmarks/tasks carries: the 10,000-row p95
  over the 1,000-row p95 must stay under 1.5.
- "The same rows and elements per frame" is the list of `[rows, elements]` of each hover step's drawn frames, equal
  between the two lists.

## Left out

- "compared with the merge base at the lane's margin" in `#1482.a421202d`: not tested here. The merge base would need its
  own release build in another checkout, and before this change it may have no `frame-clocks` feature to read CPU per
  frame with; the perf lane's own comparison is where that clause is held.
- "A planted list that builds a row out of view fails, naming the count" in `#1482.af597f82`: a planted wrong program
  named in the criterion, out of this redraft's scope. The rows equality above would see such a list only if the
  plant's extra row differs between 1,000 and 10,000 rows.
- The GPU and allocation columns, the read-back's tiles, the blank arm and every other criterion of #1482.
