# #2760's GPU budget, redrafted blind for #4609: the rings' cost judged on each run's idle cores

Drafted blind against the export of `main` at `8bb1ff2e8`, from issue #2760's body, issue #4609's body and the
criterion text alone. The issue's own suites were not read.

## What was read

`AGENTS.md`, `GLOSSARY.md`, `docs/technical-design.md` ("How we know version 0 works"), `docs/parallel-proof.md` (12a),
`scripts/benchmark.mjs` (`judgeLimit`, `fingerprint`, `idleMark`, `idleSince`, `references`), `scripts/loads-lint.mjs`,
`benchmarks/canvas.mjs` (`runs`, `release`, `once`, the `water-rings` mode), `benchmarks/water-rings.mjs`,
`benchmarks/canvas-judge.mjs` (`RUNS`, `loadsOf`, `idleOf`), `benchmarks/tasks/0103-canvas-water-rings.json`,
`docs/canvas-primitives.md` (camera `fov`), and for conventions `tests/acceptance/1832/README.md` (the line form),
`tests/acceptance/1830-redraft-4609/`, `tests/acceptance/4291-redraft-4609/` and `tests/acceptance/2674/scene.mjs`.

## How to run

```
npx vitest run tests/acceptance/2760-redraft-4688/
npx tsc -p tests/acceptance/2760-redraft-4688 --noEmit
```

It runs alone (`lane.json`). It needs cargo, a Metal GPU and a reference Mac to read PASS.

## Criterion and expected value

| ID | Criterion | Test | Expected |
|---|---|---|---|
| `#2760.6dfadd78` | Budget, on the reference Mac in the local preflight, compared with the merge base: 64 live rings on a pond that fills half a 1080p frame add under 0.3 ms of GPU | `budget.test.ts` | each of five runs' added GPU time is at most 0.3 ms, `judgeLimit` reads PASS |

## What the test does

1. Runs `node benchmarks/canvas.mjs water-rings` in a child with `--import pin.mjs`. That mode builds `deep-gpu`
   with `cargo build --locked --release -p deep-gpu-layer --bin deep-gpu` and #544's assembler, then draws a 12 m x 8 m
   pond of 128 x 128 cells from 16 m straight down (a 60 degree `fov` across the wider side, so the pond is half of the
   1920 x 1080 frame), its water's `rings` on a logic item's list of 64 touches every 122 steps (64 rings alive at the
   default 2 s span), against the same pond with plain water, 300 frames a side. One warm-up run and five runs, each
   a fresh `deep-gpu` process; a run's reading is the ringed side's median `gpu_ms` minus the bare side's.
2. Checks the report: task `canvas-water-rings`, a `release` build in the fingerprint, five finite readings.
3. Judges in a second child, `judge.mjs`, also under `--import pin.mjs`: `judgeLimit({ limit: 0.3, runs, fingerprint,
   loads, idle })` with each run's `loadStart`/`loadEnd` and `idle` as `canvas.mjs` recorded them, and a probe
   `judgeLimit({ limit: 1, runs: [0, 0, 0, 0, 0], fingerprint, loads: zeros, idle: 1000 each })` that asks only whether
   the judge's own fingerprint checks accept this machine.
4. Verdicts: FAIL or BLOCKED fails. PASS passes. INCONCLUSIVE on a machine the probe accepts, with every run's `idle`
   at 1000 or more, fails at the `expect` on the verdict. Any other INCONCLUSIVE skips with a message starting
   `INCONCLUSIVE`. When the benchmark itself can't run, an unfit machine skips the same way and a fit one fails.

## Idle span

Each run's `idle` is `idleSince(idleMark())` taken by `canvas.mjs`'s `runs()` around one whole `once()`: a fresh
release `deep-gpu` process that starts, compiles its pipelines and draws 600 frames at 1920 x 1080. That is seconds,
far over the 100 ms floor. A run whose `idle` still reads null skips as INCONCLUSIVE, never passes.

## Load pin

`pin.mjs` sets `os.loadavg` to return `8 x cores + 64` for all three averages and calls `syncBuiltinESMExports()`;
`os.cpus()` stays real. It is preloaded in the benchmark child (so every recorded `loadStart` and `loadEnd` is above
the cores) and in the judge child (so a judge that read `loadavg()` itself would see it too). The test asserts both:
the judge child's `loadavg()[0]` and every recorded load exceed `cpus().length`.

## Wrong program

`twins/decides-by-load/lines.json` edits `scripts/benchmark.mjs`'s `judgeLimit`: the three lines that set a run aside
on its `idle` become three that set it aside when its load at start or end is at or above `cpus().length`, and that
read INCONCLUSIVE when `loads` is missing. `idle` is then ignored. Under it, on a fit reference Mac with every run
leaving a core idle, the pinned loads make the verdict INCONCLUSIVE and the test fails at
`expect(verdict.status).toBe('PASS')`. The fit probe passes zero loads, so it still accepts the machine under the twin.

## Readings where the issue leaves a choice

- **"Compared with the merge base".** The merge base has no rings, so its pond is the plain-water pond. The test reads
  "add" as this build's ringed pond minus this build's bare pond in the same run, as the base's task
  `canvas-water-rings` does; the perf lane's own comparison of that task with the merge base (p50 and memory with
  its 50% margin) is the preflight's, not this test's. No merge-base binary is built here.
- **One limit, five runs.** 0.3 ms is judged by `judgeLimit` on five runs after one warm-up, as #4609 requires.
- **The stage is the base's benchmark.** `benchmarks/water-rings.mjs` is the surface the budget's task names. This
  test doesn't independently count the live rings or measure the pond's share of the frame in pixels; both are read
  from that file and the camera's `fov` rule, not asserted.

## Wall time

Estimate on a reference Mac: with a warm `target/`, about 2 to 4 minutes (two release builds that are no-ops, six
`deep-gpu` runs of 600 frames). From a cold `target/` the release `deep-gpu` build dominates; the child is bounded at
14 minutes and the test at 16, inside the lane's 20-minute cap.

## Not tested

- That exactly 64 rings are alive and that the pond fills half the frame are properties of the benchmark's stage,
  not checked by an assertion here.
- A merge-base build of `deep-gpu` (see the first reading above).
