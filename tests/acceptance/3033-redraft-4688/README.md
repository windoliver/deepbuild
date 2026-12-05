# #3033, blind redraft (#4688): a sea's GPU time, judged on each run's idle cores

A blind redraft of one criterion of #3033 under the timing rule of #4609.

- **#3033.49bf9e99**: "A sea filling half of a 1080p frame adds under 0.6 ms of GPU time over the same plate with
  `waves: wind` (drafted), measured in a budget window on a reference Mac. Unmeasured is never PASS"

## What was read

The issue's body (#3033), #4609's body, the criterion, `docs/technical-design.md` (How we know version 0 works),
`docs/parallel-proof.md` (12a), `AGENTS.md`, `GLOSSARY.md`, and source in the export: `scripts/benchmark.mjs`
(`judgeLimit`, `idleMark`, `idleSince`, `fingerprint`, `references`), `scripts/budget-tasks.mjs`,
`benchmarks/canvas.mjs` and `benchmarks/water-sea.mjs` (how the window's task builds and times deep-gpu),
`benchmarks/tasks/0104-canvas-water-sea.json`, `crates/deep-gpu-layer/src/{main.rs,view3d.rs,view3d/parse.rs,sea.rs}`
(the `deep-gpu run` line, `view3d`'s `timings` and `receipt`), and other suites' conventions (`166`, `262-redraft-1830`,
`4291-redraft-4609`, `4609`, `1830`, `1832`'s line form). `look.json` is a copy of `tests/acceptance/465/fixtures/look.json`
with the overrides `benchmarks/water-sea.mjs` applies (physical basis, filmic, no finish); nothing is imported from
another suite.

## How to run

```
npx vitest run tests/acceptance/3033-redraft-4688/
```

It runs alone (`lane.json`): it builds `deep-gpu` with `cargo build --locked --release -p deep-gpu-layer --bin deep-gpu`
into this checkout's target (or `CARGO_TARGET_DIR`) and times `target/release/deep-gpu run`.

## What `budget.test.ts` does, and the expected values

1. `benchmarks/budgets.json` (with `benchmarks/tasks/`) holds a task that names `#3033.49bf9e99` in its `criteria` and
   holds 0.6 among its targets: the budget window measures this criterion.
2. Off macOS, or off a fit reference Mac (`fingerprint()` against `references`: model, chip, memory, mains power, Low
   Power Mode off, thermal state nominal, a macOS build), it skips with a message starting `INCONCLUSIVE` before it
   builds anything.
3. The stage: a 1 km × 1 km plate of 256 × 256 cells, a level camera 12 m up and 60 m in from its near edge (fov 60°),
   so the water fills the lower half of a 1920 × 1080 frame up to 0.7° under the horizon. The two sides differ only in
   `waves`: `sea {wind: 10, direction: 90, spread: 30, seed: 3033}` against `wind {speed: 10, direction: 90}`.
4. One untimed run with `receipt: true` checks that the sea side really is a sea (its receipt lists 64 waves, 16 drawn
   by the vertex stage) and the other side sums up to four waves.
5. A run is one fresh `deep-gpu run` process drawing both sides, 300 frames each at 30 fps with `timings: true`,
   the side drawn first alternating between runs. Its reading is the sea's median `gpu_ms` less the four waves' median,
   a negative one read as 0. Every frame of both sides must carry a `gpu_ms` (unmeasured is never a pass), and the warm-up
   run's two sides must draw different pixels.
6. One warm-up run, then five. Each timed run is bracketed by `idleMark()` / `idleSince()` (its idle cores) and the
   one-minute load at its start and end. The five readings go to `judgeLimit` with limit **0.6 ms**, `loads` and `idle`.

Verdicts: FAIL (or BLOCKED) fails. On a fit reference Mac with every run's `idle` at 1000 or more, only PASS passes and
INCONCLUSIVE fails the test (the judge read the load). Any other INCONCLUSIVE (a run with under one core idle or
unread, a machine that became unfit) skips with a message starting `INCONCLUSIVE`.

## The load is pinned

Before `scripts/benchmark.mjs` is imported, the test sets `os.loadavg` to answer `4 × cores + 1` and calls
`syncBuiltinESMExports()`, so every one-minute load the judge could read in this process is above the core count, while
`os.cpus()` (the per-core ticks `idleSince` reads) stays real. A judge that decides by the load reads INCONCLUSIVE; one
that decides by `idle` does not.

## Wrong program

`twins/decides-by-load/lines.json` edits `judgeLimit` in `scripts/benchmark.mjs` to call a run loaded when its load at
start or end is at or above `cpus().length`, and to ignore `idle`. Under it, on a fit reference Mac with cores to spare,
the verdict is INCONCLUSIVE and the test fails at its assertion that the verdict is PASS.

## Readings where the issue leaves a choice

- "Measured in a budget window": the window's own task is checked to exist and name the criterion; the time itself is
  measured here, in this file's own timed run, under the lane's `alone`/`timed` scheduling.
- "Adds over the same plate": the difference of the two sides' median frame GPU time, drawn in the same process, as the
  window's task reads it.
- "Fit reference Mac" is read from `fingerprint()` against `references`, the machine fields `judgeLimit` checks; the
  verdict itself is only `judgeLimit`'s.
- Not proven here: that the water covers exactly half the frame's pixels; the camera's geometry places it there.
