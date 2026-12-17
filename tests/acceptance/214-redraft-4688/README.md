# #214 budget criterion, blind redraft under #4609

The criterion, `#214.571429f4`: "Budgets, on the reference Mac in the local preflight, compared with the merge base:
rebuilding and uploading one 12,000-vertex chunk takes under 0.1 ms; a frame with no changed chunk uploads nothing; and
a scene without a mesh from logic gains no work per frame."

## What this draft read

Issue #214's body, issue #4609's body (the timing rule), the criterion text, `AGENTS.md`, `GLOSSARY.md`,
`docs/technical-design.md` (How we know version 0 works, Mesh from logic, The logic module) and `docs/parallel-proof.md`,
and source in the export: `scripts/benchmark.mjs` (`judgeLimit`, `idleMark`, `idleSince`, `fingerprint`),
`scripts/budget-tasks.mjs`, `scripts/loads-lint.mjs`, `benchmarks/canvas-world.mjs`, `benchmarks/tasks/`,
`crates/deep-canvas-scene3d/src/logic_mesh.rs` and `scene/chunked.rs`, `crates/deep-gpu-layer/src/fed.rs`, `view3d.rs`
and `view3d/parse.rs`, `crates/deep-scene3d-render/src/mesh.rs`, `crates/deep-logic` (the logic program's exports and
region layout, the changed ranges a step records), and other suites' conventions (`tests/acceptance/307`, `1636`,
`1830-redraft-4609`, `4609`, the line form in `tests/acceptance/1832/README.md`). No folder of #214's own suite.

## How to run

```
npx vitest run tests/acceptance/214-redraft-4688
```

It runs alone (`lane.json`): the file builds `deep-gpu` for release from this checkout (`cargo build --locked --release
--bin deep-gpu`, the binary copied out of the target folder), then times it.

## The surface

`deep-gpu run` with one `view3d` call, `counts: true` and `timings: true`, 320 × 240 px at 60 frames a second. Each
frame reports `chunk_uploads` (per mesh item, the chunks uploaded that frame), `bounds_passes` (per mesh item, the
chunks whose bounds were taken again) and `chunk_ms` (the frame's time on meshes from logic: finding the changed chunk,
rebuilding it, its bounds and its upload).

## The fixture

A logic item `sheets` (a WebAssembly program assembled byte by byte in `helpers.ts`, stepped at 60 Hz) writes `pos` and
`nrm` (vec3, 2 × 12,000), `idx` (i32, 2 × 18,000) and `cnt` (i32, 4). The `mesh.logic@1` item `mesh` reads them as two
chunks of at most 12,000 vertices and 18,000 indices: each chunk a flat sheet of 3,000 quads (60 × 50 quads of 0.5 m,
four vertices and six indices a quad), so each chunk holds exactly 12,000 vertices with their normals given. Chunk 0 never
changes. Chunk 1 rises 0.01 m a step, every one of its vertices, through step 40, and holds still after it. Before the
GPU is used the test runs the same program in Node's own WebAssembly and checks every value it writes at steps 0, 7, 40
and 45 against the model in `helpers.ts`. The second document has no logic item and no mesh from logic, only a box.

## Expected values

- `benchmarks/budgets.json` (with `benchmarks/tasks/`) holds a task naming `#214.571429f4` whose targets hold 0.1 ms:
  that record is what puts the budget in the local preflight beside the merge base.
- The scene without a mesh from logic, frames 0 to 15: `chunk_uploads` is `{}`, `bounds_passes` is `{}` and
  `chunk_ms` is exactly 0 in every frame.
- The sheets, frames 0 to 63, in each of the six runs: frame 0 uploads and bounds chunks `[0, 1]`; frames 1 to 40 upload
  and bound chunk `[1]` alone; frames 41 to 63, where no chunk changed, upload `[]`, bound `[]` and spend exactly 0 ms.
- One warm-up run and five runs; each run's reading is the median `chunk_ms` of frames 10 to 40 (each one 12,000-vertex
  chunk rebuilt and uploaded). The five readings are judged against 0.1 ms by `judgeLimit` from `scripts/benchmark.mjs`
  (imported, never copied), with each run's `idle` from `idleMark()` before the `deep-gpu` process and `idleSince(mark)`
  after it, and each run's `loads` read at its start and end.

## The timing rule (#4609)

- Each timed run is a whole `deep-gpu` process drawing 64 frames, several seconds, so every run lasts well over the
  100 ms the idle counters need.
- The load is pinned: before `scripts/benchmark.mjs` is imported, the test process's `os.loadavg` answers `2 × cores + 1`
  (the `node:os` module object patched and `syncBuiltinESMExports()` called), while `os.cpus()` stays the kernel's. So
  every `loads` reading the judge is given sits above the core count, and only a judge that reads `idle` can PASS.
- FAIL fails the test. PASS passes. Any other verdict: the test asks the same judge whether this machine can judge now,
  with the same `fingerprint()` and the same five `idle` readings, `loads` of 0 and five runs of 0 ms against 1 ms. If
  that reads PASS and every run's `idle` is at least 1,000, the machine was a fit reference Mac with a core to spare
  over every run, and the budget's INCONCLUSIVE fails the test. Otherwise the test skips with a message starting
  `INCONCLUSIVE`. A `view3d` answer of `unsupported_platform` or `gpu_unavailable` also skips, `INCONCLUSIVE`.

## Wrong program

`twins/decides-by-load/lines.json` edits `scripts/benchmark.mjs` so `judgeLimit` calls a run loaded when its one-minute
load at start or end is at or above `cpus().length`, and no longer reads `idle`. Under it, the pinned load makes the
five runs read INCONCLUSIVE while the machine probe (load 0) reads PASS, so on a fit reference Mac the test fails at its
`expect` on the verdict.

## Readings where the issue leaves a choice

- "Compared with the merge base": this draft does not build the merge base's `deep-gpu`. The merge-base comparison is
  the perf lane's, through the budgets record the test checks; the test itself proves the absolute numbers on this
  checkout. A wrong program that only slows a scene without a mesh, without doing mesh work it reports, is not caught
  here.
- "Gains no work per frame" is read as the work a frame reports for meshes from logic: no chunk uploaded, no bounds pass
  and 0 ms spent, in every frame. It is a counter, not a timing.
- "Uploads nothing" is read for the mesh from logic: no chunk upload, no bounds pass and 0 ms on meshes from logic in a
  frame whose step changed no chunk. Other uploads a frame makes (uniforms, the frame's own targets) are not counted.
- On a fit reference Mac at rest, five runs split around 0.1 ms read INCONCLUSIVE from the judge and fail this test, as
  #4609's rule for these drafts says, with the runs printed.
- The test runs as one `it`: every part of the criterion must hold before the timing is judged, and the one verdict
  assertion is the one the wrong program fails at.
