# #2017 budgets criterion, blind redraft under #4609

This folder proves one criterion of issue #2017, `#2017.751f674c`:

> Budgets, on the reference Mac in the local preflight, compared with the merge base: a bevel with weighted normals on
> a 10,000-face prop builds in under 20 ms; two levels of subdivision of a 1,000-face mesh in under 50 ms; distributing
> 100,000 points with pruning in under 200 ms; a curve's arc-length table for 1,000 spans in under 2 ms; nothing in this
> task runs per frame while still; sway on 10,000 instanced trees of 2,000 vertices each adds under 0.5 ms of GPU at 1080p

It was written blind, from the issue's body, the criterion's text, issue #4609 (the rule a timing judge follows now) and
the base export of `main` at 8bb1ff2e8, with the issue's own test folders removed.

## What was read

- Issue #2017 and #4609, and the criterion above.
- `AGENTS.md`, `GLOSSARY.md`, `docs/technical-design.md` (How we know version 0 works: Wrong programs, Failing on an
  assertion, Criteria to tests), `docs/parallel-proof.md` 12a.
- `scripts/benchmark.mjs` (`judgeLimit`, `idleMark`, `idleSince`, `fingerprint`, `references`).
- `benchmarks/canvas.mjs` (`release`, `once`, `runs`, the `ground` workload), `benchmarks/canvas-judge.mjs`,
  `benchmarks/ground.mjs` and `benchmarks/tasks/0108-canvas-ground.json`: the surfaces the workload reads.
- `crates/deep-show/src/geometry.rs` (the `geometry` call with `timings`: each stack step's `ms`, an instancer's
  `distribute_ms`, a curve's `arc_length_ms`), `crates/deep-show/src/frames.rs` (`frames` and each frame's `ran`),
  `crates/deep-canvas-scene3d/src/stack.rs` (a step row's `kind` and `enabled`), `crates/deep-gpu-layer/src/view3d.rs`
  (`counts`, `timings`, `gpu_ms`, `pixel_hash`) and `crates/deep-gpu-layer/src/lod.rs` (`terrain_tiles_selected`).
- For conventions only: `tests/acceptance/1832/README.md` (the line form of a twin), `1830-redraft-4609/`, `2013/`,
  `2016/`, `440/` and `tests/acceptance/465/fixtures/look.json`, whose look `fixtures/look.json` copies with the same
  overrides the `ground` benchmark lays on it (physical basis, no tone map, finish, bloom or AO).

## Run it

```sh
npx vitest run tests/acceptance/2017-redraft-4688/
```

It builds `deep-show` and `deep-gpu` as the benchmarks do, `cargo build --locked --release -p deep-show --bin
deep-show` and `-p deep-gpu-layer --bin deep-gpu`, and runs `target/release/<bin>` (or under `CARGO_TARGET_DIR`).
`lane.json` runs the folder alone: its timed file is `budgets.test.ts`.

## The tests, all tagged `#2017.751f674c`, in `budgets.test.ts`

| Test | Reading | Expected |
|---|---|---|
| a bevel with weighted normals on a 10,000-face prop builds in under 20 ms | the `mod.bevel@1` step's `ms` plus the `mod.normals@1` (`mode: weighted`) step's `ms`, from `geometry` with `timings` | `judgeLimit` PASS at 20 |
| two levels of subdivision of a 1,000-face mesh build in under 50 ms | the `mod.subdivide@1` (`levels: 2`) step's `ms` | PASS at 50 |
| distributing 100,000 points with pruning takes under 200 ms | the instancer row's `distribute_ms` (poisson, `min_distance` 0.5, `prune: larger_first`, `max` 100,000) | PASS at 200 |
| a curve's arc-length table for 1,000 spans takes under 2 ms | the `curve@1` row's `arc_length_ms` (catmull-rom through 1,001 points) | PASS at 2 |
| sway on 10,000 instanced trees of 2,000 vertices each adds under 0.5 ms of GPU at 1080p | median `gpu_ms` of 300 frames at 1920 × 1080 with each tree's `mod.sway@1` on, less the median with it `enabled: false`, in one `deep-gpu` process | PASS at 0.5 |
| nothing in this task runs per frame while still | after the first of six frames: `deep-show` `frames`' `ran` over the same scene without the task's items, and `view3d` `counts`' meshes built, instances written, element uploads, batches encoded and terrain tiles selected | every one 0 |

The workload is checked before it is timed, on the same binary: the prop's built mesh has 10,000 distinct face IDs and
the mesh's 1,000; the same scatter left unpruned lists 100,000 elements, and pruned it lists fewer than that and more
than none; the tree's mesh has 2,000 positions and the forest 10,000 elements; the swaying forest's frame at 1 s differs
from its frame at 0 and the forest with its sway off draws the same frame at both, so the sway side really sways. The
still test first sees the still scene's first frame run more than the bare scene's and select terrain tiles and build
meshes, so its counters count.

## How each run is timed and judged (#4609)

- Five runs after one warm-up run. A geometry run starts fresh `deep-show` processes, each presenting the document and
  answering one `geometry` call with `timings`, until the run spans at least 300 ms (usually one process: the
  document alone builds a 10,000-face prop and lays 100,000 points); each reading is the mean over those processes. A
  sway run is one `deep-gpu` process drawing 300 frames a side at 1080p, seconds long. So every run's `idle` reading,
  `idleMark()` before it and `idleSince(mark)` after it, spans well over the 100 ms the counters need.
- Each run carries its `loads`, the one-minute load at its start and end, and its `idle`. Every `judgeLimit` call gives
  both.
- The load is pinned: `helpers.ts`, before `scripts/benchmark.mjs` is imported, replaces `os.loadavg` in the test's
  own process with one reading the core count plus 7.25 and calls `module.syncBuiltinESMExports()`. `os.cpus()` stays
  real, so `idle` is the machine's. A judge that decides by the load reads every run loaded; one that decides by
  `idle`, as #4609 says, does not.
- Verdicts: FAIL and BLOCKED fail the test. On a fit reference Mac (one of `references`' model, chip and memory, on
  mains power, Low Power Mode off, thermal state nominal, with a macOS build) with every run's `idle` at 1000 or more,
  INCONCLUSIVE fails at the `expect` on the verdict. Any other INCONCLUSIVE skips with a message starting
  `INCONCLUSIVE`. PASS passes. The fitness check reads the fingerprint fields itself, never through `judgeLimit`, so a
  judge that reads the load can't turn its own failure into a skip.

## Wrong programs (`twins.json`)

- `twins/decides-by-load`: edits `scripts/benchmark.mjs` so `judgeLimit` calls a run loaded when its load at start or
  end is at or above `cpus().length`, and ignores `idle`. Under the pinned load every timed test reads INCONCLUSIVE on a
  fit reference Mac with idle cores, and fails at its verdict `expect`.
- `twins/terrain-reselected-while-still`: edits `crates/deep-gpu-layer/src/lod.rs` so a frame whose view reads the
  same as the last one still selects every terrain tile afresh (the cache is kept only for planted programs). The still
  test fails at its last `expect`, naming each later frame's `terrain_tiles_selected`.

## Readings where the issue leaves a choice

- "a bevel with weighted normals ... builds": the bevel step and the weighted-normals step together, not the lathe that
  makes the prop. The prop is a lathe of an 11-point vase outline at 1,000 segments (10 × 1,000 faces), bevel width
  2 mm, two segments; the mesh is the same outline at 100 segments.
- "distributing 100,000 points with pruning": 100,000 points distributed (the cap, `max`) and then pruned by prototype
  bounds; the reading is the instancer's time from its document to its elements.
- "a curve's arc-length table for 1,000 spans": a catmull-rom `curve@1` through 1,001 points.
- "nothing in this task runs per frame while still": a still scene holding the task's items (the terrain plate with its
  levels, a pruned scatter, a beveled prop, a subdivided mesh and a rail extruded along a curve) at a fixed view over six
  frames. Sway is left out of it: wind moves by design, so a swaying scene is not still. The scheduler's `ran` is read
  over a bare scene's, so operators every scene runs each frame aren't charged to the task.
- "adds under 0.5 ms of GPU": the difference of the median frame GPU time with sway on and off, clamped at 0, since a
  judge reads no negative run.
- "at 1080p": 1920 × 1080.
- The budget and still documents name the `export` budget class, which has no frame GPU or CPU cap. The check's
  estimate prices each drawn vertex in the geometry and output passes (`crates/deep-canvas/costs.json`), so a
  10,000-face prop passes a work product's 2 ms and the 513 × 513-sample terrain plate a showpiece's 10 ms: under
  those classes `deep_show` refuses them `over_budget` and no `geometry` or `frames` call has a revision to read. The
  criterion times the steps, not the class's caps. The forest stays a showpiece, which it fits.

## What this folder does not test

- **"compared with the merge base"**: these tests hold the absolute limits only. The merge-base comparison is the perf
  lane's, which runs the `canvas-ground` task's command on the change and on its merge base; a blind test has no merge
  base checkout to time.
- **"in the local preflight"**: the tests run wherever vitest runs them; that they run in the preflight is the lane's.
- Off macOS the GPU test and the still test skip as INCONCLUSIVE, since `view3d` draws on Metal.

## Wall time

On a reference Mac with a warm release target: the geometry check and six geometry runs well under a minute, the
sway check and six sway runs of 600 frames at 1080p one to three minutes, the still test under a minute: about five
minutes. Two release builds from a cold target can take tens of minutes and are the only part that could approach the
lane's 18 minutes; they are the builds the benchmarks themselves make.
