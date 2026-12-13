# #968's budget, redrafted for #4688: judged on the cores left idle, with the load pinned above the cores

A blind redraft of the timing criterion of #968 (flowing water), criterion `#968.3dca895d`:

> Budget, measured in the scheduled budget window on a reference Mac at the merged commit against its merge base; the
> PR says `Part of #968` until that window closes the issue; unmeasured is never PASS: a 20 m wide, 30 m sheet of water
> with flow filling a third of a 1080p frame adds under 0.4 ms of GPU

Written from the issue body, the design and base commit main `98d8c9d0e` only, under the timing rule now on main
(#4609): a timed run counts on the cores the machine left idle over it, never on the one-minute load. Nothing outside
this folder changed.

## What was read

- Issue #968's body and issue #4609's body.
- `AGENTS.md`, `GLOSSARY.md`; `docs/technical-design.md`, How we know version 0 works (the timing rule, the reference
  Macs, Dogfooding); `docs/parallel-proof.md` section 12a (budget windows: a task of `benchmarks/budgets.json` names the
  criteria it proves as `criteria`, and an unticked criterion no task names stays open as unmeasured).
- `scripts/benchmark.mjs`: `references`, `fingerprint`, `idleMark`, `idleSince`, `judgeLimit`; `scripts/budget-tasks.mjs`
  (`budgetsText`).
- To learn the surfaces: `tests/acceptance/166/helpers.ts` and `tests/acceptance/166-redraft-1830/` (the `deep-gpu run`
  line, `view3d` with `timings: true`, the scene document, `material@1.water`, `plate@1`), `benchmarks/stages.mjs` and
  `benchmarks/canvas.mjs` (the release build `-p deep-gpu-layer --bin deep-gpu`, `curve@1` with `points` and `mode`),
  `docs/canvas-primitives.md` (`material@1.water.flow` and its `along`), `benchmarks/tasks/0102-canvas-water-flow.json`,
  `tests/acceptance/1832/README.md` (the line form), `tests/acceptance/1830-redraft-4609/` (conventions).
- No other suite's files are imported; the fixture, look and runner are written out in `budget.test.ts`.

## Run it (Node 24)

```sh
npm ci                                                        # once, in a fresh checkout
scripts/lease node scripts/throttle.mjs build -- cargo build --locked --release -p deep-gpu-layer --bin deep-gpu
NO_COLOR=1 node node_modules/vitest/vitest.mjs run --root tests/acceptance/968-redraft-4688 --no-file-parallelism
node node_modules/typescript/bin/tsc -p tests/acceptance/968-redraft-4688/tsconfig.json
```

The test needs a release `deep-gpu` at `$CARGO_TARGET_DIR/release/deep-gpu` (else `target/release/deep-gpu`); it
builds nothing itself (a debug build's time is no budget result). With no binary on a fit reference Mac it fails
`BLOCKED: no release deep-gpu …`. It must have the machine alone (`lane.json`).

## The test

`#968.3dca895d a 20 m wide, 30 m sheet of water with flow filling a third of a 1080p frame adds under 0.4 ms of GPU, five
runs judged on the cores left idle with the load pinned above the cores` (`budget.test.ts`):

1. On any machine: `benchmarks/budgets.json` (with `benchmarks/tasks/`, as `budgetsText` composes it) holds a task whose
   `criteria` names `#968.3dca895d` and whose `limits` or `targets` hold 0.4, so the scheduled budget window measures
   this criterion; without one the criterion would stay unmeasured, never PASS.
2. The load is pinned: `os.loadavg` answers the machine's core count plus 7.25 (`syncBuiltinESMExports()` before
   `benchmark.mjs` is imported), so every `loads` reading the judge is given is above the cores. `os.cpus()` stays real,
   so `idle` is real.
3. Off a fit reference Mac (a model, chip and memory of `references`, mains power, Low Power Mode off, thermal state
   nominal, a macOS build) it skips with `INCONCLUSIVE: …` before timing anything.
4. The fixture: a `plate@1` 30 m (x) by 20 m (z) of 256 × 256 cells whose `material@1` has `water: {flow: {along: 'c',
   speed: 1.5, cycle: 2}}`, `c` a linear `curve@1` down its 30 m middle, against the same sheet with `water: {}`. The
   camera looks straight down from a height where a 60° field across 1920 px sees 1,800 m², so the 600 m² sheet fills a
   third of the 1080p frame. Day sky, a sun, a filmic look.
5. One `deep-gpu run` process per run draws both sides, 300 frames at 30 fps, 1920 × 1080, `timings: true`. A run's
   reading is the median `gpu_ms` with flow less the median without, a negative read as 0. A warm-up run, then five.
   Each run's `idle` is `idleSince(idleMark())` around the process; its `loads` are `os.loadavg()[0]` (the pinned value)
   at its start and end. Each side draws 300 frames, and the warm-up's two sides differ in some frame's pixel hash.
6. `judgeLimit({limit: 0.4, runs, fingerprint, loads, idle})`: PASS passes; FAIL fails. Otherwise: the machine left fit
   during the runs, a run with `idle` null or under 1000, or five runs neither all within 0.4 nor all over it by more
   than the margin, skip with a message starting `INCONCLUSIVE`. Any other INCONCLUSIVE, on a fit reference Mac with a
   core or more idle over every run, fails the test: the judge read the load.

## Readings where the issue leaves a choice

- "Adds": what the flow adds, the sheet with flow against the same sheet with plain water (`water: {}`), as the
  implementer's task `canvas-water-flow` also reads it. Foam by speed is not on (`foam.speed` stays `none`).
- "Filling a third of a 1080p frame": the sheet's projected area is a third of the frame's, seen straight down.
- The flow's speed and cycle are the first criterion's (1.5 m/s, 2 s); the waves and ripples are the water's defaults.
- "Against its merge base" and "in the scheduled budget window": the window does that comparison; this test checks a
  task names the criterion so the window measures it, and times the flow's cost at the checkout in place. The merge
  base has no flow, so its side of the comparison is the same sheet without it.

## The twin

`twins/decides-by-load/lines.json` edits `scripts/benchmark.mjs`'s `judgeLimit`: the three lines that read `idle` are
replaced by two that read INCONCLUSIVE when any run's `loads` start or end is at or above `cpus().length` (or isn't a
number), and `idle` is ignored. `twins.json` maps `#968.3dca895d` to it. With the load pinned above the cores, the twin
reads INCONCLUSIVE on a fit reference Mac with every run's idle at a core or more, so the test fails at its last
`expect` on the verdict. Off a reference Mac, or with a run under one core idle, it skips there as on main.

## Not tested here

- That the PR says `Part of #968` until the window closes the issue: a PR's text, not a program's behavior.
- The window's own run on the merged commit against its merge base, and its record closing the issue: only the window
  on a reference Mac makes that reading; agents never run it.
- That the sheet fills a third of the frame is held by the camera's geometry above, not measured from pixels.

## The base run

Not run (this job builds and runs nothing). `node --check` was not needed: no `.mjs` was written. The twin's edited
`scripts/benchmark.mjs` was checked to parse with `node --check` on a scratch copy, and each `find` matches exactly one
place in it.
