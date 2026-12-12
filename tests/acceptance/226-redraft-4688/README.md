# Acceptance test for #226's budgets, redrafted blind under #4609's rule

Criterion `#226.6a40f5c8`: "Budgets, on the reference Mac in the local preflight, compared with the merge base: the axes
draw at the cost of the same ticks, labels and planes written as marks in 3D, under the frame-budget rule, and an item
that carries `mod.axes@1` maps through its three scales only in frames where it or a scale changes, so a still frame
gains no work; a planted modifier that maps every frame adds work to a still frame and fails, naming the item".

A first draft, written blind from issue #226's body, #4609's body (how a timing run's load is judged), the criterion and
the base export at main `98d8c9d0e`. No folder of #226's own suite was read. Not run: this job builds and runs nothing.

## What was read

- `AGENTS.md`, `GLOSSARY.md`; `docs/technical-design.md`, How we know version 0 works (Dogfooding, Wrong programs,
  Failing on an assertion, Criteria to tests); `docs/parallel-proof.md` (12a).
- `docs/canvas-primitives.md`: Marks in 3D: axes `axes3d@1` ("Cost: As its ticks, labels and planes, drawn as marks in
  3D; an item that carries `mod.axes@1` maps through three scales per change"), Frame budget (five runs after warm-up,
  pass when all five are within, fail when all five are over by more than the larger of 5% and the runs' spread).
- `scripts/benchmark.mjs`: `judgeLimit`, `fingerprint`, `references`, `idleMark`, `idleSince`, `measureOnce`.
- `benchmarks/canvas.mjs` (task `axes3d`, its `runs`, `release` and `once`), `benchmarks/axes3d.mjs` (the fixtures and
  readings `axes_over_marks` and `still_maps`), `benchmarks/canvas-judge.mjs`, `benchmarks/tasks/0147-canvas-axes3d.json`.
- `crates/deep-gpu-layer/src/main.rs`, `axes.rs`, `view3d.rs`, `fed.rs`: the `--planted axes_mod_maps_every_frame`
  wrong program and each `view3d` frame's `axes_mapped` (the IDs of the items mapped through `mod.axes@1` that frame)
  under `counts`.
- `tests/acceptance/1832/README.md` (the line form of a twin); `scripts/lanes-lists.mjs` (`lane.json`'s shape);
  `scripts/loads-lint.mjs`; `tests/acceptance/3256/ac7-budget.test.mjs` and `4689/` for node-test conventions.

## Run

```sh
node --test tests/acceptance/226-redraft-4688/budgets.test.mjs
```

From the repository root, alone on the machine (`lane.json`), on macOS with a GPU. It runs
`node --import ./load.mjs benchmarks/canvas.mjs axes3d`, which builds `deep-gpu` release (`cargo build --locked
--release -p deep-gpu-layer --bin deep-gpu`), then two more single runs of `benchmarks/axes3d.mjs`'s `axes3d` in the test
process through a `deep-gpu` it drives itself, the second with `--planted axes_mod_maps_every_frame`.

Run time: the release build (minutes warm, up to about an hour cold), then six measured runs, each two 300-frame 1080p
orbits and a 4-frame still view, and two more such runs: a few minutes after the build. Bounds: 200 min for the measuring
child, 20 min a `deep-gpu` process, 240 min for the test.

## The test

One test, `#226.6a40f5c8 the 3D axes draw at the cost of the same ticks, labels and planes as marks in 3D, and a still
frame maps no item through mod.axes@1`:

1. **The load is pinned.** `load.mjs` replaces `os.loadavg` with `4 × cores + 0.5` and calls
   `module.syncBuiltinESMExports()`, in the measuring child (`--import`) and in the test process that calls
   `judgeLimit`. `os.cpus()` stays real, so each run's `idle` (canvas.mjs's `runs`: `idleMark()` before, `idleSince()`
   after) is the machine's. The test asserts every run's `loadStart` and `loadEnd` read above the cores.
2. **A still frame gains no work** (a count, judged on any machine): every run's `still_maps` is 0, and a still view's
   frames 1 to 3 each map no item (`axes_mapped` empty).
3. **The plant fails, naming the item**: with `--planted axes_mod_maps_every_frame`, each still frame 1 to 3 maps every
   item of the still view that carries `mod.axes@1` (read from the document `axes3d.mjs` wrote), and `still_maps` is
   above 0; the failure line names the items (`still frame 1 mapped pt`, …).
4. **The cost**: `judgeLimit({ limit: 1.05, runs, fingerprint, loads, idle })`, imported from `scripts/benchmark.mjs`,
   on the five runs' `axes_over_marks` (the axes' p95 GPU frame over the same ticks, labels and plane drawn as
   `mark.line@1` and `mark.text@1`, in one process, alternating order), with each run's `{ start, end }` load and its
   `idle`, in run order. PASS passes. FAIL fails at an assertion starting `FAIL`; BLOCKED fails starting `BLOCKED`.
   INCONCLUSIVE on a fit reference Mac (`references` and the conditions `judgeLimit` names) with every run's `idle` at
   1000 or more, and runs that are all within the limit or all over it by more than the margin, fails at an assertion
   saying the judge read the load. Any other INCONCLUSIVE (not a reference Mac, a run under one idle core, runs that
   straddle the limit) is a skip whose message starts `INCONCLUSIVE`.

## Twin

`twins/judge-reads-load/lines.json` (mapped from `#226.6a40f5c8` in `twins.json`) replaces `judgeLimit`'s three `idle`
lines in `scripts/benchmark.mjs` with ones that read `loads`: a run whose start or end load is at or above
`cpus().length` is loaded, and `idle` is ignored. Under it the pinned load makes the verdict INCONCLUSIVE on a fit
reference Mac with cores idle, and the test fails at its "the judge read the load" assertion.

## Readings where the issue leaves a choice

- **"At the cost of … under the frame-budget rule"**: the ratio of the axes' p95 GPU frame to the marks', limit 1.05,
  judged by `judgeLimit`'s rule. 1.05 is the frame-budget rule's 5% read as the tolerance of "the same cost"; the task
  file `benchmarks/tasks/0147-canvas-axes3d.json` holds the same target.
- **"Compared with the merge base"**: the merge base of #226 has no `axes3d@1`, so the comparison is with the same
  picture written as marks in 3D, drawn by the same build in the same process. The perf lane's own p50 and peak-memory
  comparison with the merge base is not read here.
- **"Only in frames where it or a scale changes"**: read through its still case: under a still camera with nothing keyed,
  frames 1 to 3 map nothing. A frame where a scale changes is not driven here.
- **The surface**: `node benchmarks/canvas.mjs axes3d` for the timed runs (the task the perf lane runs), and
  `benchmarks/axes3d.mjs`'s exported `axes3d` with an injected `once` for the names of the mapped items, which the
  report gives only as a count. `canvas.mjs` exposes no `--planted` for this task.
- **`lane.json`'s `timed`** lists `budgets.test.mjs` relative to this folder: `scripts/lanes-lists.mjs` prefixes the
  folder and refuses any other form.
- **Off macOS or without a GPU**: `deep-gpu` exits non-zero and the test fails at its exit-status assertion; it never
  passes.

## Checks run by this job

`node --check` on `budgets.test.mjs`, `load.mjs`, and on `scripts/benchmark.mjs` with the twin's lines applied: all pass.
No type-check: the files are JavaScript. Nothing else was run.
