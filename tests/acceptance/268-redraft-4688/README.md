# Acceptance test for #268 `#268.b2dd7e77`: the shore's GPU budget, judged by idle cores (blind redraft 4688)

A blind first draft for one criterion of issue #268 ("Water that meets its shore"), written from the issue's body,
issue #4609's body (how a timing run's load is judged) and the repository at base `98d8c9d0e`. No implementation was
read for its behaviour beyond the surfaces named below. The implementing agent doesn't edit these files (AGENTS.md,
Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

The criterion, `#268.b2dd7e77`:

> Budgets, on the reference Mac in the local preflight, compared with the merge base: a lake filling half a 1080p frame
> with `shore` on still adds under 0.5 ms of GPU beside its mirror's own pass, as #166's budget holds, and the field's
> bake time is recorded as a reading

## What was read

- `issue-268.md`, `issue-4609.md`, `criterion.txt`.
- `AGENTS.md`; `docs/technical-design.md` (How we know version 0 works: Dogfooding, Wrong programs, Failing on an
  assertion, Criteria to tests); `docs/parallel-proof.md` 12a; `tests/acceptance/1832/README.md` (line-form twins).
- `scripts/benchmark.mjs`: `references`, `fingerprint`, `idleMark`, `idleSince`, `measureOnce`, `judgeLimit`.
- The perf lane's surfaces for this budget: `benchmarks/tasks/0101-canvas-water-shore.json` (task `canvas-water-shore`,
  command `node benchmarks/canvas.mjs water-shore`, target `shore_lake_gpu_ms: 0.5`, margin 0.5);
  `benchmarks/canvas.mjs` (`runs`, which reads each run's `loadStart`, `loadEnd` and `idle` with `idleMark`/`idleSince`;
  `release`; `once`; the `water-shore` workload); `benchmarks/stages.mjs` (`waterShore`, `shoreStage`: the 400 m lake in
  the lower half of a 1920 x 1080 frame with twelve piles, a quay and a floating deck as its shore, against the same
  plate and items as a plain mirror, 300 frames a side, one warm-up and five runs, each a fresh `deep-gpu`; the
  difference of the sides' median `gpu_ms`; the field's bake time from the frame row's `shore.bake_ms`);
  `benchmarks/canvas-judge.mjs`; `scripts/budget-tasks.mjs` (`budgetsText`); `scripts/lanes-lists.mjs` (`lane.json`).
- For conventions: `tests/acceptance/166/` and `166-redraft-1830/` (#166's budgets), `262-redraft-1830/budgets.test.ts`
  (`ctx.skip` with INCONCLUSIVE), `1015-redraft-4644a/` (lane.json, twins), `1555-redraft-4609/`.

## Run it

```sh
npm ci                                                                                    # once, in a fresh checkout
node scripts/throttle.mjs build -- cargo build --locked --release -p deep-gpu-layer --bin deep-gpu   # so the bench's own build is a no-op
NO_COLOR=1 node node_modules/vitest/vitest.mjs run tests/acceptance/268-redraft-4688/ --no-file-parallelism
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/268-redraft-4688/tsconfig.json
```

The file times the GPU, so it runs alone (`lane.json`, `timed: ["budgets.test.ts"]`). It needs macOS with a Metal GPU
on a reference Mac; elsewhere it skips before timing anything. Run time: a few seconds off a fit reference Mac; on one,
the bench's release build check (a no-op after the build above) and six runs of three `view3d` calls (300 + 300 + 1
frames at 1080p), about one to three minutes. The test allows an hour, the bench child 50 minutes.

## The test

`budgets.test.ts`, one test:

`#268.b2dd7e77 a 1080p lake half filling the frame with shore on adds under 0.5 ms of GPU beside its mirror's own pass, five runs judged by idle cores with the load planted above the cores, and the field's bake time is recorded as a reading`

1. **Compared with the merge base.** `benchmarks/budgets.json` (as `budgetsText` composes it) holds the task
   `canvas-water-shore`, command `node benchmarks/canvas.mjs water-shore`, targets `{ shore_lake_gpu_ms: 0.5 }`, margin
   0.5: the perf lane runs that command on the change and on the merge base in the local preflight.
2. **Fit machine first.** `fingerprint()` is held to `references` (model, chip, memory), mains power, Low Power Mode
   off, thermal state nominal, a macOS build. An unfit machine skips with a message starting `INCONCLUSIVE`.
3. **The load is planted.** The bench runs as `node --import plant-load.mjs benchmarks/canvas.mjs water-shore`: the
   preload sets `os.loadavg` to `3 x cores + 8` and calls `module.syncBuiltinESMExports()`, so every run's `loadStart`
   and `loadEnd` read above the core count, while `os.cpus()` stays real, so each run's `idle` (from `idleMark` and
   `idleSince` in the bench's `runs`) is the machine's own. The test asserts the planted load reached every run. The
   same plant is laid in the test's own process while it calls `judgeLimit`, and taken away after.
4. **The bake time is a reading.** Each run's `bake_ms` is printed and must be a finite number of 0 or more (`null`
   means the shore drew no field: a failure).
5. **The judge.** `judgeLimit({ limit: 0.5, runs, fingerprint, loads, idle })` from `scripts/benchmark.mjs`, with the
   five runs' `shore_lake_gpu_ms`, the bench's fingerprint, and each run's `{ start, end }` load and `idle` in the runs'
   order. Each run lasts far over 100 ms (601 frames at 1080p), so its `idle` is read.
   - PASS passes. FAIL fails at an assertion starting `FAIL`. BLOCKED (runs not five finite readings) fails `BLOCKED`.
   - INCONCLUSIVE on a fit reference Mac (by the bench's fingerprint) with every run's `idle` at 1000 or more fails at
     an assertion starting `the judge read the load`, the judge's reason attached.
   - INCONCLUSIVE with the machine unfit or a run's `idle` under 1000 (or unread) skips, its message starting
     `INCONCLUSIVE`.

A missing build, a bench that exits non-zero, a report without five runs or without bake times fails; nothing unrun
passes.

## The twin

`twins.json` maps `#268.b2dd7e77` to `["load-decides"]`. `twins/load-decides/lines.json` edits `scripts/benchmark.mjs`'s
`judgeLimit`: its three lines that read `idle` (the unread-cores check and the under-one-core check) become a check of
`loads` against `cpus().length`, INCONCLUSIVE when any run's load at its start or end is at or above the cores or can't
be read, and `idle` is ignored. Under it the planted load makes every judgement INCONCLUSIVE, so on a fit reference Mac
with a core or more idle in every run the test fails at `the judge read the load`. The `find` matches one place in the
base file; the edited file passes `node --check`.

## Readings where the issue leaves a choice

- "Compared with the merge base" is read as the perf lane's comparison: the task in `benchmarks/budgets.json` with its
  margin, which the local preflight runs on the change and on the merge base. The test checks the task and judges the
  issue's 0.5 ms itself; it does not run the merge base.
- The scene is the perf task's own (`benchmarks/stages.mjs`'s `waterShore`), run through its command, so the test and
  the lane time the same thing.
- "Recorded as a reading": each run's `bake_ms` is printed with the criterion ID and must be present; it has no limit.
- An INCONCLUSIVE that comes from five runs straddling the limit on a fit, idle machine also fails at `the judge read
  the load` (the brief makes every INCONCLUSIVE there a failure); the judge's reason in the message tells the two apart.
- `lane.json`'s `timed` names `budgets.test.ts` relative to this folder, as `scripts/lanes-lists.mjs` resolves it.
