# Blind redraft of #307's budgets for #4609: 100,000 cycled walkers within 10 ms of frame GPU, judged with each run's cores idle

Criterion `#307.3fbf67ca`: "Budgets, on the reference Mac in the local preflight, compared with the merge base: 100,000
cycled walkers with impostor bands stay within the showpiece class's 10 ms of frame GPU at 1080p; and a still scene
draws nothing". `budget.test.ts` holds one test with that ID in its name. It is a first draft written from issue #307's
body, issue #4609's body, the design and the base commit `98d8c9d0e`. The base's `tests/acceptance/307/` was removed
from this job's export, so this draft doesn't depend on it.

## What was read

- AGENTS.md, GLOSSARY.md; `docs/technical-design.md` (How we know version 0 works: Dogfooding, Wrong programs, Failing
  on an assertion, Criteria to tests); `docs/parallel-proof.md` (12a).
- `docs/canvas-primitives.md`: Instance `instance@1`, its cycles and logic columns, Mesh sequence `mesh.sequence@1`, and
  Level of detail with its proxies. `docs/adr/0038-cycles-on-instancers.md`.
- `scripts/benchmark.mjs`: `judgeLimit`, `fingerprint`, `idleMark`, `idleSince`, `measureOnce` and `references`.
  `scripts/budget-tasks.mjs` (`budgetsText`) and `benchmarks/tasks/0197-canvas-cycled-walkers.json`.
  `benchmarks/canvas-world.mjs`, `benchmarks/canvas-judge.mjs` and `benchmarks/canvas.mjs` (the ground workload's
  still-scene count).
- `crates/deep-canvas-scene3d/src/cycle.rs` (`sequence`, `Spec::read`), `lod.rs` (`bands_of`), `gltf.rs` (normals made
  from faces), and `crates/deep-gpu-layer/src/view3d.rs` and `view3d/parse.rs` (the `view3d` call's `from`, `frames`,
  `fps`, `assets`, `counts` and `timings`, and the frame's `gpu_ms`, `draws`, `encoded`, `instances_written`,
  `element_uploads` and `meshes_built`).
- The conventions of `tests/acceptance/1832/README.md` (line twins), `311-redraft-4609/`, `214/`, `419/`, `1636/` and
  `1729/`. Nothing from them is imported.

## How to run

On a reference Mac (as `judgeLimit` names them), on mains power, Low Power Mode off, thermal state nominal, with nothing
else running:

```sh
npm ci   # once, if node_modules is missing
NO_COLOR=1 node node_modules/vitest/vitest.mjs run --root tests/acceptance/307-redraft-4688 --testTimeout=7200000 --no-file-parallelism --disable-console-intercept --reporter=verbose
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/307-redraft-4688/tsconfig.json
```

The test builds `deep-gpu` for release itself (`cargo build --locked --release --bin deep-gpu`, honouring
`CARGO_TARGET_DIR`). Expect 10 to 40 minutes for a cold build, then a few seconds per `deep-gpu` process: one still run,
one warm-up and five timed runs, about one to two minutes in all once the build is warm. With `--root`, Vitest writes
`node_modules/.vite/` in this folder; delete it after a run.

## What the test does, and the expected values

1. **The record compared with the merge base.** `benchmarks/budgets.json`, composed with `benchmarks/tasks/` by
   `budgetsText`, holds a task whose `criteria` name `#307.3fbf67ca` and whose `targets.frame_gpu_ms` is 10. The budget
   window compares that task with the merge base. The test doesn't check the task's `command`, which names the first
   draft's file.
2. **Off macOS** the test is skipped with a message starting `INCONCLUSIVE` after the record check.
3. **Build.** If the release build fails, the test throws `BLOCKED`, which is not a pass.
4. **The walker.** A 48-vertex walker: six boxes (torso, head, two legs, two arms), 72 triangles. The legs and arms swing
   ±30° by sin(2π f / 16). There are 16 frames, each a JSON glTF with an inline buffer, stored as `<sha256>.gltf` and
   named by SHA-256 in the `view3d` call's `assets`.
5. **The cycled crowd** (`crowd-307`, budget class `showpiece`, 1920 × 1080, seed 307). It has a prototype `walker` of
   kind `mesh.sequence@1` with `frames` set to the 16 hashes, `frame_rate` 16 (span 1 s), `interpolate: linear`,
   `visible: false`, material `cloth`. The impostor band is
   `lod: {bands: [{below_px: 48, show: proxy, params: {ratio: 0.5, impostor: {views: 8, size: 64}}}]}`. An
   `instance@1` named `crowd` holds 100,000 elements (ids 0 to 99,999, all of proto 0) on a 317-wide grid 1.5 m apart,
   yaw (k × 137.5°) mod 360, with `cycle: {phase: hashed, rate: [0.8, 1.25]}`. The scene also has a ground `plate@1`
   600 m square, a sky and a sun. The camera sits at (0, 12, −15) looking at (0, 0, 120), fov 50°, so near walkers draw
   full and far ones draw in the proxy band.
6. **A still scene draws nothing.** The same 100,000 elements have their prototype as a `mesh.asset@1` of frame 0's glTF,
   with no cycle, the same band and a still camera. They are drawn by `view3d` for 6 frames from frame 0 with
   `counts: true`. Frame 0 must do some work. Frames 1 to 5 must each sum to 0 over `meshes_built`, `instances_written`,
   `encoded`, `element_uploads` and `terrain_tiles_selected`, as `benchmarks/canvas.mjs`'s ground workload counts still
   steps. Otherwise the test fails at an assertion starting `FAIL`, listing the frames.
7. **Fitness.** The test reads `fingerprint()` and asks `judgeLimit` about five 0 ms runs with loads 0 and 5,000
   thousandths of a core idle each. Anything but PASS means this is not a fit reference Mac. The test is then skipped
   with a message starting `INCONCLUSIVE` before anything is timed (BLOCKED is thrown).
8. **Warm-up.** One `view3d` run of the crowd with `counts` and `timings`, from frame 120 (2 s at 60 frames a second),
   24 frames. Its `draws` must include a draw of `crowd`, so a crowd that isn't drawn can't time as fast.
9. **The pinned load.** In the test's own process, `os.loadavg` is replaced by one that answers 2 × cores + 1 for all
   three averages, and `module.syncBuiltinESMExports()` is called. `os.cpus()` stays real. Both are restored after the
   runs and in `finally`.
10. **Five timed runs.** Each is one `deep-gpu run` process with `timings: true`, from frame 120 for 24 frames. A run's
    reading is the median `gpu_ms` of its last 20 frames (the mean of the 10th and 11th sorted). Around each process the
    test reads `loads` (the planted `os.loadavg()[0]` at its start and end) and `idle` (`idleSince(idleMark())` from
    `scripts/benchmark.mjs`). A frame with no finite `gpu_ms` throws `BLOCKED`.
11. **Judging.** Everything goes through `judgeLimit({ limit: 10, runs, fingerprint, loads, idle })`, imported from
    `scripts/benchmark.mjs`:
    - A run with `idle` null or under 1,000 is skipped with a message starting `INCONCLUSIVE` (a loaded run).
    - The test asks `judgeLimit` about five 0 ms runs with the measured `loads` (planted above the cores) and the
      measured `idle` (all ≥ 1,000) on this fit Mac. If that isn't PASS, the test fails at an assertion starting
      `FAIL the judge read the load`.
    - The verdict on the five readings: PASS passes. FAIL fails at an assertion starting `FAIL`. Any other INCONCLUSIVE
      (the readings neither all within 10 ms nor all over it by more than the margin) is a skip starting `INCONCLUSIVE`.
      BLOCKED is thrown.

## The twin

`twins/judge-reads-load/lines.json` (line form, `tests/acceptance/1832/README.md`) replaces the three lines in
`judgeLimit` that read `idle` with lines that read `loads`. A run whose load at its start or end is at or above
`cpus().length` is loaded, and `idle` is ignored. `twins.json` maps `#307.3fbf67ca` to it. On a fit reference Mac with
every run leaving a core or more idle, the twin calls the 0 ms probe INCONCLUSIVE beside the planted load, so the test
fails at the `FAIL the judge read the load` assertion. On any other machine it skips as on the change.

## Readings where the issue leaves a choice

- **No logic item in the budget scene.** The criterion names "100,000 cycled walkers with impostor bands". The logic-fed
  crowd belongs to the first criterion. Here phase and rate come from the hash (`phase: hashed`, `rate: [0.8, 1.25]`),
  which the design allows. The walker is 48 vertices of 16 frames over 1 s, a size the base's task record describes.
- **The impostor band** is a proxy band with `impostor` params. ADR 0038 says such a band draws a mesh of fewer
  triangles. `below_px: 48`, ratio 0.5, views 8 and size 64 are drafted numbers. No shadows (the sun has none), no
  film effects and a plain look are used, so the reading is the crowd's own cost.
- **"Frame GPU"** is the `view3d` frame's `gpu_ms` with `timings: true` at 1920 × 1080. A run's reading is the median of
  the last 20 of 24 frames drawn from 2 s at 60 frames a second, so the first frames' uploads are excluded. Five runs
  follow one warm-up, on a release build.
- **"A still scene"** is the same crowd with nothing that moves: a plain mesh prototype with no cycle and a still camera.
  "Draws nothing" is no work in frames 1 to 5 on the counters above (ADR 0038 redraws the sun's cascades at every frame
  only when a scene holds a cycle).
- **"Compared with the merge base"** is read as the budget record the budget window compares (step 1). This test doesn't
  build or time the merge base.
- **`lane.json` lists `timed` as `budget.test.ts`**, relative to this folder, not as a repo path. `scripts/lanes-lists.mjs`
  (`laneLists`) prefixes each name with the folder and refuses the whole lane file when a name doesn't resolve that way,
  and every other suite's lane file is written so.
- **Fitness by the judge.** A fit reference Mac is decided by `judgeLimit` itself, on 0 ms runs with zero loads and ample
  idle. Whether the judge reads the load is decided by the same 0 ms runs beside the measured loads and idle. Both
  probes give the same answer under a judge that reads `idle`, whatever the crowd measures.

## Checks run while drafting

`node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/307-redraft-4688/tsconfig.json` exited 0. The JSON
files parse. The twin's `find` matches exactly one place in `scripts/benchmark.mjs`, and the file with the twin laid
passes `node --check`. Nothing was built and no test was run.
