# #468 budgets, redrafted blind under #4609: `#468.43d77df2`

This is a blind redraft of one criterion of issue #468 ("Lens and focus"). The redraft follows #4609: a timing run is
judged loaded by the cores the machine left idle over it, never by the one-minute load. The criterion:

> Budgets, on the reference Mac in the local preflight, compared with the merge base: a composed transition stays within
> its declared cost and the class budget, dof with 64 taps costs under 0.8 ms at 1080p, a drop adds one fill, and a
> glow, a bevel or satin adds under 0.15 ms per item at 1080p

Its ID is `#468.43d77df2`. Every test name carries it. Per AGENTS.md the implementing agent doesn't edit these files,
and a dispute goes to another blind redraft.

## What I read

- The issue body of #468, the criterion and its ID, and the body of #4609.
- From the base export: `docs/technical-design.md` ("How we know version 0 works", Dogfooding, Wrong programs),
  `docs/parallel-proof.md` (section 3, section 12a), `AGENTS.md`, `GLOSSARY.md`, and `tests/acceptance/1832/README.md`
  for the line-twin form.
- `docs/canvas-primitives.md`: Paint: glow, bevel and satin ("cached by content key, so a still item costs nothing");
  Transition: operator ("about 2× the frame inside the window, plus the operator's declared cost. Budget class: as the
  film"); Operator cost and limits.
- `scripts/benchmark.mjs`: `judgeLimit`, `idleMark`, `idleSince`, `fingerprint`, `references`.
- `scripts/budget-tasks.mjs`.
- `benchmarks/canvas.mjs`: `runs`, `release`, `once`, `judgeEfficiency`.
- `benchmarks/canvas-judge.mjs`: `CLASS_LIMITS`.
- `benchmarks/stages.mjs`: `lensFocus`.
- `benchmarks/tasks/0097-canvas-lens-focus.json`.
- In `crates/deep-gpu-layer/src/`, for the reply fields: `calls.rs`, `film.rs` (each frame's `gpu_ms` and `fills`),
  `marks2d.rs`, `op_transition.rs` (`declared_ms`), and `view3d.rs` (each frame's `passes_ms` and `declared_ms`, under
  `transition/<id>`).
- `crates/deep-marks-render/src/{gpu,raster}.rs`, where a drop's copy of a run is one more glyph run.
- For how earlier suites drive these surfaces: the suites of #465 (`budgets.test.ts`, `helpers.ts`), #466 (`README.md`,
  `ac1-mosaic.test.ts`) and #467 (`README.md`, `helpers.ts`), and `tests/acceptance/1830-redraft-4609/`. I read that
  last one to see how #4609's harness wraps `judgeLimit` and plants counters.
- Two fixtures are copied byte for byte into `fixtures/`, because suites don't import each other: #467's
  `fixtures/look.json`, and #466's `fixtures/packs/test-mosaic-1.0.0/pack.json`.

I read nothing under any other `tests/acceptance/468*` folder.

## Run them

They need macOS (the GPU layer draws on Metal) and Node 24.

```sh
npm ci                                            # once, if node_modules is missing
npx vitest run --root tests/acceptance/468-redraft-4688 --no-file-parallelism
npx tsc --noEmit -p tests/acceptance/468-redraft-4688
```

`lane.json` sets the suite to run `alone`, with all three files timed. Each file builds a release `deep-gpu`
(`cargo build --locked --release -p deep-gpu-layer --bin deep-gpu`) in `beforeAll`. With a warm target, the build is a
no-op. The draws take a few minutes in all. A cold release build alone can take most of the lane's 20 minutes.

## The tests

| File | Test | What it times | Limit |
|---|---|---|---|
| `dof.test.ts` | dof with 64 taps under 0.8 ms at 1080p | `node benchmarks/canvas.mjs lens-focus`, the perf lane's `canvas-lens-focus` task: #465's 1080p stage through a 50 mm lens at f/2.8, with and without an `effect@1` of kind dof (64 taps, focus 6 m). Each run is one fresh release `deep-gpu` drawing 300 frames a side, and the reading is the difference of the sides' median `gpu_ms` (`dof_gpu_ms`) | 0.8 ms |
| `paints.test.ts` | a drop adds one fill; a glow, a bevel or satin adds under 0.15 ms per item | `film2d` at 1920 × 1080 over 300 frames at 30 fps: 16 words of `text@1`, each growing from 60 px to 72 px over 10 s. The four sides are bare, with an outer glow, with an inner bevel, and with satin. A run is one fresh `deep-gpu` drawing all four. The reading for each paint is (median `gpu_ms` with it − median bare) ÷ 16, read as 0 below 0. The drop is a fifth call, 30 frames, with the same 16 words, each with `drop: {offset: [7, 5], role: "drop"}` | `fills` with drops − `fills` bare = 16 in every frame; 0.15 ms per item for each paint |
| `transition.test.ts` | a composed transition within its declared cost and the class budget | `view3d` at 1920 × 1080, frames 60 to 150 at 60 fps, `timings: true`. It draws #466's two-shot wall, with looks a and b, joined by the pack transition `mz` (`test/mosaic`'s composed `mosaic.dissolve@1`, `align: reveal`, span 1 s, class `showpiece`). The frames inside the window are those whose `declared_ms` holds `transition/mz`, and there must be at least 50. Each run gives two readings: the p95 of `passes_ms["transition/mz"]`, and the p95 of the frames' `gpu_ms` | the declared cost, `0.015 ns/px × 1920 × 1080 = 0.031104 ms`, which every window frame's `declared_ms` must equal within 1e-9; and `CLASS_LIMITS.showpiece.gpu_ms` from `benchmarks/canvas-judge.mjs` (10 ms) |

The dof test also checks the task's entry in `benchmarks/budgets.json`, as `budgetsText` composes it. The entry must
have command `node benchmarks/canvas.mjs lens-focus`, `targets.dof_gpu_ms` equal to 0.8, and `#468.43d77df2` among its
`criteria`. The paints test's warm-up run also checks that each paint's first frame hashes differently from the bare
film, so each paint's run times what it draws.

## Timing: requirements 3 to 5

- **Five runs, sized well over 100 ms.** Each budget is judged by `judgeLimit` in `scripts/benchmark.mjs` on five
  readings taken after one warm-up run. Each run is one whole `deep-gpu` process drawing hundreds of 1080p frames,
  which takes seconds. A run's `idle` is `idleSince(idleMark())` taken around that process, in thousandths of a core
  (`fiveRuns` in `helpers.ts`). The dof task's runs carry `canvas.mjs`'s own `run.idle`, read the same way in the
  child.
- **The load is pinned.** `helpers.ts` replaces `os.loadavg` in the vitest process that calls `judgeLimit` and calls
  `syncBuiltinESMExports()`. The planted load is the machine's core count plus 1000.25. The `canvas.mjs lens-focus`
  child gets the same plant through `--import plant-load.mjs` (`LOAD_468_PLANTED`), so its `loadStart` and `loadEnd`
  are planted too. The `loads` given to the judge are these planted readings, and `judge` asserts that every one is
  the planted value. `os.cpus()` stays real. So the verdict can only come from `idle`.
- **Verdicts** (`settle` in `helpers.ts`):
  - First, for every verdict, the reason must not name the planted load. A judge that read the load fails here,
    on any Mac.
  - BLOCKED throws.
  - FAIL fails.
  - INCONCLUSIVE fails the test on a fit reference Mac where every run left at least 1000 thousandths of a core idle.
    Whether the Mac is fit is read apart from the judge, from `fingerprint()` against `references`, mains power, Low
    Power Mode off, thermal state nominal, and a macOS build. Any other INCONCLUSIVE skips, with a reason starting
    `INCONCLUSIVE`: off the reference Macs, a run under one core idle, or an `idle` that is null.
  - Off macOS, or when `deep-gpu` answers `unsupported_platform`, a test skips with a reason starting `INCONCLUSIVE`.

## The twin: requirement 6

`twins.json` maps `#468.43d77df2` to `twins/judge-reads-load/lines.json`, a line twin of `scripts/benchmark.mjs`. It
replaces the three lines of `judgeLimit` that read `idle` (the "cores weren't read" check and the under-one-core check)
with a load check. That check is INCONCLUSIVE when any run's load `start` or `end` is at or above `cpus().length`, with
the reason `load <max> at a run's start or end is at or above the <cores> cores`. It ignores `idle` entirely.

The `find` lines occur exactly once in the export's file. The twinned file passes `node --check`. It is `.mjs`, which
no `tsconfig` type-checks.

Under the twin, every planted load sits above the cores, so every verdict is INCONCLUSIVE and its reason names the
planted load. Each of the three tests then fails at `settle`'s first assertion, the reason not naming the load. On a
fit reference Mac, it would fail at the INCONCLUSIVE assertion too. It fails after the runs and before any skip, so it
fails at the assertion on any Mac. Off macOS nothing is timed and the tests skip, so the twin is shown only on macOS.

## Readings where the issue leaves a choice

- **"Compared with the merge base"** is the perf lane's job, as #465's suite reads it: `benchmarks/budgets.json`'s
  `canvas-lens-focus` task is run on the change and on the merge base with its margin. This suite checks that the task
  holds the issue's number and names the criterion. It doesn't time the merge base itself, which at the base this
  redraft was drawn from already has the dof.
- **"Per item"** is the paint's added GPU time over 16 items in one 1080p frame, divided by 16.
- **The items move.** Each word's `params.size` is keyed, so its coverage changes every frame. The design caches a still
  item's paint by content key, so a still item would read about 0 and prove nothing. A channel on `items/<id>/params/size`
  is this suite's choice.
- **The paints are #467's**: an outer glow (size 10), an inner bevel (size 5, lit at 135°, altitude 30°), and satin
  (offset 6, size 8, angle 19°).
- **"A drop adds one fill"** is read through `film2d`'s per-frame `fills`, the fills and glyph runs Vello GPU encoded.
  Sixteen words with a drop encode exactly 16 more than the same words bare, in every one of 30 frames, so one per
  drop. It is a count, so it holds on any Mac. It sits in the paints test beside the timings, so the criterion's tagged
  tests all go through the judge.
- **"Within its declared cost"** is the pass's own GPU time, `passes_ms["transition/<id>"]`, at or under the
  `declared_ms` the renderer prices it at (the pack's `cost.ns_per_px` × the frame's pixels). **"The class budget"** is
  the window frames' whole `gpu_ms` under the document class's GPU limit in `CLASS_LIMITS`. Each takes the p95 over the
  window's frames, as the design's frame-budget runs compare a 95th percentile with the class. The class is
  `showpiece`, which the 3D stages of `benchmarks/stages.mjs` use.
- **"Composed"** is a pack's composed pass graph, #466's mosaic dissolve.
- A frame that draws the transition but times no `transition/mz` pass is BLOCKED, since the pass time can't be read.
