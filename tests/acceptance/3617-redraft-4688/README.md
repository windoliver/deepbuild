# #3617, blind redraft under #4609: the one-pass fixture's draw-and-finish budget

A blind redraft of #3617's timing criterion so it follows #4609's rule: a timing run counts or not by the cores it left
idle, never by the one-minute load.

## What was read

- Issue #3617's body, issue #4609's body and the criterion text with its ID.
- `docs/technical-design.md` (How we know version 0 works, Dogfooding, Wrong programs, Failing on an assertion,
  Criteria to tests), `docs/parallel-proof.md` (12a), `AGENTS.md`, `GLOSSARY.md`.
- Source: `scripts/benchmark.mjs` (`judgeLimit`, `idleMark`, `idleSince`, `fingerprint`), `benchmarks/canvas.mjs` (how a
  release `deep-gpu` is built), `crates/deep-gpu-layer` (`src/main.rs`, `src/serve.rs`, `src/frames.rs`, the `frames`
  call and its `timings`, `draw_ms` and `draw_parts_ms`), `crates/deep-gpu/src/view.rs` (`DrawTimes`).
- Other suites' conventions: `tests/acceptance/1832/README.md` (the line form), `tests/acceptance/4609/plants/counters.mjs`
  (pinning the load with `syncBuiltinESMExports`), `tests/acceptance/262-redraft-1830`, `4291-redraft-4609`,
  `2760-redraft-ac8`.
- The issue's fixture on main: `tests/acceptance/3617/fixtures/parity/gpu/one-pass.scene` (one full-screen fill at
  1936 × 1584, 300 frames).

## How to run

```
npx vitest run tests/acceptance/3617-redraft-4688/
```

Alone (`lane.json`), on a reference Mac. It builds `cargo build --locked --release -p deep-gpu-layer --bin deep-gpu`
and copies `target/release/deep-gpu` (or `$CARGO_TARGET_DIR/release/deep-gpu`) to a temporary folder.

## The test

`budget.test.ts`, `#3617.ff2c540d`: with the one-pass fixture at 1936 × 1584 on the zero-copy path, the draw-and-finish
time is under 0.5 ms at p95 over five runs of 300 frames on a reference Mac.

- One run is one `deep-gpu run` process answering one scenario line with two `frames` calls on the fixture,
  `path: "zero_copy"`, `timings: true`, `hash: false`: 30 frames that warm the session, then the 300 frames the run is
  read on. A run's number is the p95 (nearest rank) of those 300 frames' `draw_ms`, the time from the start of
  `View::render` to the slot being ready.
- One whole run is a warm-up and discarded; then five runs. Every run must answer 300 drawn frames, every one on the
  zero-copy path at 1936 × 1584 with a `draw_ms`: a frame without it fails the test, naming it.
- Each run's `idle` is `idleSince(idleMark())` around the whole process: device, window, 330 frames. That is seconds,
  well over the 100 ms floor.
- The five p95s go to `judgeLimit` from `scripts/benchmark.mjs` with a limit of 0.5, the machine's `fingerprint()`,
  each run's `loads` and each run's `idle`.

Expected: PASS on a fit reference Mac with every p95 at or under 0.5 ms; FAIL when all five are over 0.5 ms by more
than the margin.

## The load is pinned

`measure.mjs`, which measures and calls the deciding `judgeLimit`, runs in a child started with
`--import pin-load.mjs`. That preload sets `os.loadavg()` to twice the cores plus one and calls
`syncBuiltinESMExports()` before `scripts/benchmark.mjs` is imported, so every one-minute load the judge is given or
could read is above the cores. `os.cpus()` stays real, so `idle` is the machine's own.

## Verdicts

- Off macOS, or when this machine can't count a budget now, the test skips before building, with a message starting
  `INCONCLUSIVE`. "Can't count now" is `judgeLimit`'s own answer on five empty runs with every core idle and loads of 0:
  it asks only the judge's fingerprint checks.
- FAIL fails. PASS passes.
- INCONCLUSIVE on a fit reference Mac (the same fingerprint check, made again after the runs) with every run's `idle` at
  1000 or more fails the test: the judge read the load. Any other INCONCLUSIVE (not fit, a run under one core idle, an
  unread `idle`) skips with a message starting `INCONCLUSIVE`. BLOCKED fails.

## The wrong program

`twins/decides-by-load/lines.json` edits `scripts/benchmark.mjs`'s `judgeLimit` so it reads a run as loaded when its
load at start or end is at or above `cpus().length`, and ignores `idle`. With the load pinned above the cores, it reads
the five runs INCONCLUSIVE on a fit, idle Mac, and the test fails at `expect(m.verdict.status).toBe('PASS')`.

## Readings where the issue leaves a choice

- "Five runs of at least 300 frames": exactly 300 per run, after 30 warm-up frames in the same process, and one whole
  warm-up run.
- p95 is the nearest-rank 95th percentile of a run's 300 `draw_ms`.
- `hash: false`: the slot isn't read back. `draw_ms` ends before any read back, so it doesn't change the time; it only
  shortens the run.

## Time

A cold release build of `deep-gpu` takes most of it; the six runs take well under a minute. The bound for the build
is 13 minutes and for the test 17.5, under the lane's 20-minute cap. A cold build that overruns 13 minutes fails the
test.

## Not covered

The `draw_parts_ms` split, the planted sleeps and leave-out-part, pixel parity and the fence audit are other criteria.
