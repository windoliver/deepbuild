# #1637's budget criterion, blind redraft for #4609's rule

Criterion `#1637.5eb3096a`: "It pays: on the reference Mac at 1920 × 1080, the fixture's GPU time at p95 falls by at
least 30% against frustum-only culling, and the pyramid pass's declared cost lands within 25% of its measurement, both
recorded by the perf lane".

Drafted blind at main `8bb1ff2e8`, from issue #1637's body, issue #4609's body (the rule a timing judge follows now),
the criterion text and the export of the base. `../1637/` was not read.

## What was read

- `AGENTS.md`, `GLOSSARY.md`, `docs/technical-design.md` (How we know version 0 works, Wrong programs, Dogfooding,
  Failing on an assertion, Criteria to tests), `docs/parallel-proof.md` (12a).
- `scripts/benchmark.mjs` (`judgeLimit`, `idleMark`, `idleSince`, `fingerprint`, `references`), `scripts/perf.mjs`
  (how a task with `targets` is held: `judgeTargets`), `scripts/budget-tasks.mjs`, `scripts/wait-ratchet.mjs`,
  `scripts/lanes.mjs` (`testGlobs`).
- `benchmarks/canvas.mjs`, `benchmarks/canvas-judge.mjs`, `benchmarks/cities.mjs`,
  `benchmarks/tasks/0100-canvas-occlusion.json`: the perf lane's task for this criterion, its command and its judge.
- `crates/deep-gpu-layer/src/view3d.rs` and `view3d_args.rs` (the `view3d` call's `occlusion: "off"`, `timings`,
  and each timed frame's `gpu_ms`, `passes_ms` and `declared_ms`).
- Other suites' conventions: `../1634/` (deep-gpu builds and runs), `../4291-redraft2-merge-base/` (`idle` per run),
  `../103/` (`ctx.skip('INCONCLUSIVE …')`), `../4609/`, `../1832/README.md` (the line form of a twin).

## How to run

```
npx vitest run tests/acceptance/1637-redraft-4688/
npx tsc -p tests/acceptance/1637-redraft-4688/tsconfig.json
```

The folder runs alone (`lane.json`); `budgets.test.ts` is its one timed file.

## The tests

Both tests in `budgets.test.ts` carry `#1637.5eb3096a`.

1. **The issue's numbers on the issue's fixture, judged here.** The city (`helpers.ts`, `cityDoc`): 20,000 buildings,
   each an item (20 m × 20 m boxes, 12 to 40 m tall, on a 200 × 100 grid 30 m apart), and 100,000 street items in
   one instancer (lamp posts, trees, benches and bins on the pavements of every street). The camera stands 1.7 m above
   the street and walks 14 m down one street in 10 s. Each run is one fresh `deep-gpu run` process of the release
   build (`cargo build --locked --release -p deep-gpu-layer --bin deep-gpu`) that draws the 10 s walk twice at
   1920 × 1080 with `timings: true`: once as shipped and once with `occlusion: "off"` (frustum-only), their order
   alternating run to run. One warm-up run, then five. Each run gives:
   - the p95 of `gpu_ms` over the walk with occlusion, over the p95 of `gpu_ms` over the frustum-only walk. Limit
     **0.7** (a fall of at least 30%);
   - for the one pass whose name holds `pyramid` in both `passes_ms` and `declared_ms`, |median declared − median
     measured| ÷ median measured over the walk with occlusion. Limit **0.25**.
   Each is judged by `judgeLimit` from `scripts/benchmark.mjs`, imported in the test's own process, with each run's
   one-minute load at its start and end and its `idle` (`idleMark()` before the run, `idleSince(mark)` after).
2. **Recorded by the perf lane.** The perf lane's task list (`budgetsText` of `benchmarks/budgets.json`) holds exactly
   one task whose `criteria` names `#1637.5eb3096a`, and its targets are 0.25 and 0.7, the issue's two numbers. This
   holds on any machine. On a fit reference Mac the test then does what `judgeTargets` does for the perf lane: it runs
   the task's command (it builds the release `deep-gpu` and prints its report), then its bench's `judge` on that report.
   The lane's own judge decides. The report's build profile must be `release`, it must hold five runs, and the lane's
   verdict must judge two targets, at 0.25 and 0.7.

## The timing rule (#4609)

- **Each run lasts well over 100 ms.** A run is a whole process that draws 2 × 151 frames at 1920 × 1080 of a city of
  120,000 solids (test 1), or 2 × 301 frames (the lane's task). Each lasts seconds.
- **The load is pinned above the cores.** The test process patches `os.loadavg` to `2 × cores + 1` and calls
  `syncBuiltinESMExports()` before it imports `scripts/benchmark.mjs`. The lane's command and its judge run with
  `NODE_OPTIONS=--import pin-load.mjs`, which does the same in each child. `os.cpus()` stays real, so each run's
  `idle` is real. Test 2 checks that every load the lane's report holds is above the cores.
- **The machine is asked first.** Off a fit reference Mac (the judge's own fields: model, chip and memory on
  `references`, mains power, Low Power Mode off, thermal state nominal, a macOS build), the test skips with
  `INCONCLUSIVE …` before it builds or draws. On a fit reference Mac it asks `judgeLimit` for five runs of 0 against
  1, each run leaving every core idle, beside the pinned load. That reading must be PASS. A judge that reads the load
  fails that `expect`.
- **Verdicts.** FAIL fails. BLOCKED fails. PASS passes. INCONCLUSIVE fails at an `expect` on a fit reference Mac when
  every run left at least one core idle (1000 thousandths). In any other case it skips with `INCONCLUSIVE …`.

## Wrong programs (`twins.json`)

| Twin | Edit | Fails |
|---|---|---|
| `decides-by-load` | `scripts/benchmark.mjs`: `judgeLimit` calls a run loaded when its load at start or end is at or above `cpus().length`, and ignores `idle` | both tests, on a fit reference Mac, at the `expect` on the PASS reading asked first |
| `occlusion-never-on` | `crates/deep-gpu-layer/src/view3d_args.rs`: a view with no `occlusion` field is culled by the frustum alone | test 1 at the `expect` that the walk times and declares one pyramid pass; test 2 at the lane's FAIL (a ratio of about 1 against 0.7). Only on a reference Mac |
| `lane-target-loosened` | `benchmarks/tasks/0100-canvas-occlusion.json`: `gpu_fall` 0.7 → 0.8 | test 2 at the targets `expect`, on any machine |

## Readings where the issue leaves a choice

- **The fixture.** The issue gives the fixture's sizes (20,000 buildings, 100,000 instanced street items, the camera
  1.7 m above the street walking for 10 s). The layout, the heights, the prototypes and the walking pace (1.4 m/s) are
  this draft's. The sun casts no shadow, so the time measured is the camera's passes, the ones occlusion culls.
- **"At least 80% of elements hidden"** describes the fixture in the first criterion. This draft doesn't measure the
  share: a camera in one street of a 200 × 100 grid sees that street's two rows of buildings and items and little
  else. Proving the share is the first criterion's test.
- **15 frames a second.** The issue gives no frame rate. Test 1 draws the 10 s walk at 15 fps (151 frames), to keep
  the folder's wall time down. GPU time per frame doesn't depend on the rate. The lane's own task keeps its own rate.
- **p95 per walk, ratio per run.** Each run's reading is p95(with occlusion) ÷ p95(frustum-only), the nearest-rank
  p95 over that walk's frames. Five such ratios go to `judgeLimit` against 0.7.
- **The pyramid's cost per run.** The medians over the walk's frames of the declared and the measured time of the
  pyramid pass, then their relative gap. The pass is found by name (`pyramid` in `passes_ms` and in `declared_ms`),
  exactly one.
- **"Recorded by the perf lane"** reads as: the perf lane's task list names the criterion with the issue's two numbers
  as targets, and the lane's own command and judge read PASS on a fit reference Mac.

## Expected wall time

On the reference Mac (Mac18,1) the first run took 16 minutes for test 1 (the release build and six runs of two
151-frame walks), and the lane's command ran past its old 15-minute bound: its walks are 301 frames each, about twice
test 1's draws. Test 1 is bounded at 30 minutes, the lane's command at 45 and test 2 at 48. About an hour for the
folder at worst. Off a reference Mac both tests skip in seconds.

## The first run on the reference Mac

- Test 1 read the GPU fall as PASS (0.42 to 0.51 against 0.7) and the depth pyramid's declared cost as FAIL: 0.3857 ms
  declared against 0.558 to 0.569 ms measured, 31% to 32% off against 0.25. The product declares
  `PYRAMID_NS_PER_PX` from an M5 Max (Mac17,10), and the pass timed is the pyramid build alone, so the gap is the
  product's, not this fixture's. The test is unchanged.
- Test 2 timed out at its 15-minute bound before the lane printed its report; its bounds are raised.
- `occlusion-never-on` named a file that doesn't exist; it now edits `view3d_args.rs`, where the call is parsed.

## Not tested here

- The 80% hidden share (above).
- That the reading lands in the perf lane's evidence file: the test runs the lane's command and judge as
  `judgeTargets` does, but not `scripts/perf.mjs` as a whole, which runs every task.
