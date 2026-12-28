# Blind redraft for #463's budget criterion, judged on each run's idle cores (#4609)

The criterion, `#463.7c8d3f4b`:

> Budgets, on the reference Mac in the local preflight, compared with the merge base: each look plays the 1080p test
> scene within the showpiece budget in 2D and 3D, a region's edge costs at most twice the frame while in view, and
> switching looks takes under 100 ms

Written blind from issue #463's body, #4609's body, the criterion and the base export (this issue's test folders
removed). The implementing agent doesn't edit these files; a dispute goes to this job's blind redraft.

## What was read

- `REQUIREMENTS.md` for this job; AGENTS.md; GLOSSARY.md; `docs/technical-design.md` (How we know version 0 works,
  Dogfooding, Wrong programs); `docs/parallel-proof.md` section 12a and the section 3 table;
  `tests/acceptance/1832/README.md` (the line-twin form).
- `scripts/benchmark.mjs`: `judgeLimit`, `fingerprint`, `references`, `idleMark` / `idleSince` (called, not copied).
- `docs/canvas-primitives.md`: the cost model's budget classes (showpiece: 10 ms GPU a frame, 4 ms CPU) and "Pack: art@1
  painterly looks" (each look's cost at 1080p in 2D and 3D fits the showpiece class).
- `packs/art-1.0.0/pack.json` (the twelve looks, their roles, palettes, edges and ground colors).
- `crates/deep-gpu-layer/src/film.rs` (`film2d`: `look` by pack ID with `packs`, `looks`, `events`, each frame's
  `gpu_ms` / `cpu_ms`, `switches` with `ms` and `ground`), `view3d.rs` and `view3d/parse.rs` (`view3d`: `look` by pack
  ID, `packs`, `looks`, `timings`, `capture`, `pixel_hash`), `regions.rs` (2D masks are rect or circle items, 3D masks
  boxes), `crates/deep-canvas-motion/src/shots.rs` and `shots/pose_fields.rs` (a shot's `look` and `regions`; a hold
  shot with no pose of its own keeps its camera's), `crates/deep-canvas-marks/src/drawn.rs` (a 2D film's orthographic
  camera).
- `benchmarks/canvas.mjs` (`art-frames`, `art-regions`, `art-switch`, `everyPair`) and `benchmarks/tasks/0162`, `0164`,
  `0165` for how the budgets are read: the worst look's p95 GPU and CPU ms a frame; the worst pair's p95 GPU with the
  edge over the costlier look alone; the slowest switch.
- For conventions only, nothing imported: `tests/acceptance/417/budgets.test.ts`, `462/helpers.ts`, `449/helpers.ts`,
  `311-redraft-4609/`, `1015-redraft-4644a/`, `tests/look-switch-paper.test.ts`.

## How to run

On a reference Mac, on mains power, Low Power Mode off, thermal state nominal:

```sh
npm ci   # once, if node_modules is missing
NO_COLOR=1 node node_modules/vitest/vitest.mjs run tests/acceptance/463-redraft-4688/ --reporter=verbose
node node_modules/typescript/bin/tsc -p tests/acceptance/463-redraft-4688/tsconfig.json
```

`beforeAll` builds `deep-gpu` once through `node scripts/throttle.mjs build -- cargo build --locked --release -p
deep-gpu-layer --bin deep-gpu` and copies it out of the target folder. Then the first test makes the measurement the
three tests share: one check run, one warm-up run and five measured runs, each a fresh `deep-gpu run` process. A run is
48 timed calls of 50 frames (10 warm, 40 timed) at 1920 × 1080 and one switch film of 665 frames: a few tens of seconds
each on a reference Mac, so the folder should end in well under 20 minutes once deep-gpu is built. Off macOS nothing is
built and every test skips `INCONCLUSIVE`. `lane.json` runs the folder alone and marks `budgets.test.ts` timed.

## The test scene

The scenes are written by `helpers.ts` (the shared scene's fixture is in this issue's own folder, which this job may
not read, so this suite draws its own and imports nothing):

- **2D** (`film2d`, the document's size 1920 × 1080, 30 fps, a 30 s transport): an orthographic camera that shows the
  page as it is; a hill, a river, the sun, a house with a roof, a tree and a title; a bird crossing the sky on a
  channel, so every frame moves; and `zone`, an invisible rect over the right half of the page. Nothing covers pixel
  (4, 4), where a switch reads the ground.
- **3D** (`view3d`, 1920 × 1080, 30 fps, `timings`): a camera at 9 m, a sun, the ground, a house, a tower, a drum and
  a ball rising on a channel; and `zone`, an invisible box covering x ≥ 0.
- **With a region**: the same document plus one hold shot over the whole transport in look `outer` with one region
  whose mask is `zone`, in look `inner`, edge left to the incoming look's own. The shot keeps the camera's pose, so the
  edge crosses the frame through the camera's target and stays in view in every frame.

Every look plays the same document; only the call's look changes. Each look's region is in the next look of the pack's
list (the last one's in the first), as `benchmarks/canvas.mjs`'s `art-regions` pairs them.

## Expected values

| Budget | A run's value | Limit |
|---|---|---|
| Showpiece frame, GPU | the largest, over the 12 looks in 2D and 3D, of the p95 `gpu_ms` of the 40 timed frames | 10 ms |
| Showpiece frame, CPU | the same with `cpu_ms` | 4 ms |
| Region edge | the largest, over the 12 looks in 2D and 3D, of p95 `gpu_ms` with the region over the larger of the two looks' p95 `gpu_ms` alone, in the same run | 2 |
| Look switch | the slowest of the 132 switches, one for every ordered pair of looks, five frames apart, `ms` from the request to the new look's first frame read back from the window | 100 ms |

Each is judged by `judgeLimit({ limit, runs, fingerprint, loads, idle })` from `scripts/benchmark.mjs`, under the
fingerprint read before the warm-up run and the one read after the fifth run.

Checks before any judging, which fail on any machine: every call is drawn, not refused; every timed frame has
`gpu_ms` and `cpu_ms` above 0; in the check run, frame 2 of the plain scene has 12 different pixel hashes in each of
2D and 3D (each look draws it its own way), and the scene with a region differs from both its looks alone (the edge is
in view); every switch is timed, `ms` above 0, and where the two looks' ground colors are more than 0.1 apart the
`ground` read after the switch is nearer the new look's than the old one's; the walk covers all 132 ordered pairs.

## Timing, load and verdicts (#4609)

- **Runs.** One warm-up run and five, each one `deep-gpu run` process of seconds, so each run's `idle` lasts far over
  100 ms.
- **`idle`.** `idleMark()` just before the process starts and `idleSince(mark)` just after it exits: the cores the
  machine left idle over the run, in thousandths of a core, from the real `os.cpus()` ticks.
- **The load is pinned.** `helpers.ts`, on import, replaces `os.loadavg` with a function returning the machine's core
  count plus one and calls `module.syncBuiltinESMExports()`, in the vitest process that calls `judgeLimit`. Each run's
  `loads` entry is that planted reading at its start and its end. So only `idle` can decide.
- **Verdicts.** BLOCKED throws. On a fit reference Mac (a model, chip and memory of `references`, mains power, Low Power
  Mode off, thermal state nominal, a macOS build, under both fingerprints) whose five runs each left 1,000 or more
  thousandths of a core idle, anything but PASS under both fingerprints fails the test at its assertion, INCONCLUSIVE
  included. Otherwise an INCONCLUSIVE skips with a reason starting `INCONCLUSIVE`. FAIL fails.

## The twin

`twins/judge-reads-load/lines.json` (named in `twins.json` under `#463.7c8d3f4b`) changes the three lines of
`judgeLimit` in `scripts/benchmark.mjs` that read `idle` into three that read `loads`: a run whose one-minute load at
its start or end is at or above `cpus().length` is loaded, and `idle` is ignored. Its `find` matches once in the export's
file, and the result passes `node --check`. Under it the planted loads read loaded, `judgeLimit` reads INCONCLUSIVE,
and on a fit reference Mac with every run's `idle` at 1,000 or more each of the three tests fails at its final
`expect`, after the measurement and every check above passed.

## Readings where the issue leaves a choice

- **"Compared with the merge base."** The limits are absolute (the showpiece class, twice the frame, 100 ms), so these
  tests judge this tree's release `deep-gpu` against them and build nothing at the merge base: one more release build
  of deep-gpu would not fit the lane's 20 minutes. The merge-base comparison is the budget window's, through
  `benchmarks/budgets.json`'s tasks and their margin.
- **"The showpiece budget."** Both of the class's frame limits, GPU and CPU, at p95 over each look's timed frames, at
  full 1080p (render scale 1, stricter than the class's 0.5 while moving).
- **"A region's edge costs at most twice the frame."** The frame is the costlier of the two looks drawn alone; the
  edge's cost is the whole frame with the region, GPU p95, as `benchmarks/tasks/0164` reads it.
- **"Switching looks."** Every ordered pair of art@1 looks on the 2D film, timed by `film2d`'s `switches`.
- **Shared runs.** The three budgets share one series of five runs; each test judges its own value from them.
- **Frames.** 40 timed frames after 10 warm ones per call, not the benchmark's 300 after 30, to keep the folder inside
  the lane's cap; p95 of 40 is the second slowest frame.
- **A mixed result.** On a fit Mac with every run idle enough, a five-run reading neither all within nor all over the
  limit also reads INCONCLUSIVE, and these tests fail on it, as REQUIREMENTS.md rule 5 says: the criterion stays
  unproven, never PASS.

## What this suite does not prove

The goldens, the blank guard, the planted looks and the screenshots of #463's other criteria; peak memory; the merge
base's own readings. Not built or run by this job.
