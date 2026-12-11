# #429.04be27ea: operator budgets on the reference Mac (blind redraft)

Criterion, from issue #429: "Budgets, on the reference Mac in the local preflight, compared with the merge base: a composed operator checks and compiles in under 20 ms off the UI thread, its GPU time stays within its class (the data-view class up to 4 ms for a showpiece), and a composed operator in a core view is refused, and a still canvas dispatches no operator".

## How it runs

```
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/429-redraft-budgets-refmacs --reporter=verbose
```

Each file's `beforeAll` builds `deep-gpu` (`deep-gpu-layer`) and `deep-show` in release, under `node scripts/throttle.mjs build -- cargo build --locked --release …`, and runs them from `target/release`. The suite runs alone (`lane.json`): two files time things.

## Surfaces

- `deep-gpu run`, call `check_operator` (the GPU layer's operator check, compile and one run): `outcome`, and `timing.check_ms`, `timing.compile_ms`, `timing.thread` and `timing.ui_thread`.
- `deep-gpu run`, call `live` with `report: ["passes"]`: each frame's passes, each with the `operator` it runs and its GPU `start_ns` and `end_ns` from timestamp queries.
- `deep-show run`, call `deep_show` with `include: ["issues"]`: the canvas check's outcome and issues.
- The class fixtures in `benchmarks/canvas/` (`core_view`, `data_view`, `showpiece`), with the effects module added to their `requires`.
- `scripts/benchmark.mjs`: `fingerprint`, `idleMark`, `idleSince` and `judgeLimit`, the repo's timing judge; `scripts/throttle.mjs`: `gpuMark` and `gpuOthersSince`, the GPU's other users during a run.
- `crates/deep-show/reference-macs.json`, read at run time: a model not on it reads INCONCLUSIVE.
- `fixtures/look.json` is a copy of `tests/acceptance/379/fixtures/look.json`, the look `benchmarks/canvas.mjs` gives its live runs.

## Tests

| File | Test | Timed |
|---|---|---|
| check-compile.test.ts | a composed pass is accepted, checked and compiled off the UI thread, and the reply times both | no |
| check-compile.test.ts | under 20 ms (check_ms + compile_ms), five fresh processes after a warm-up one, judged by `judgeLimit` | yes |
| check-compile.test.ts | planted `skips_operator_check`: the real core refuses an operator carrying WGSL, the planted one accepts it with no check timing, and the reading refuses it | no |
| gpu-time.test.ts | the measure: the data view's composed pass has its own timed pass in every frame | no |
| gpu-time.test.ts | data view, half resolution: p95 of 300 frames after 30 of warm-up, five fresh processes after a warm-up one, within 0.5 ms | yes |
| gpu-time.test.ts | showpiece, full resolution: the same, within 4 ms | yes |
| gpu-time.test.ts | the measure sees the operator's work: a full-resolution pass reads over 1.5 times a quarter-resolution one in the same frames | no |
| core-view.test.ts | a composed pass in a core view is refused with `operator_budget_class` at `items/tint` | no |
| core-view.test.ts | the same pass in a data view, and the core view alone, raise no `operator_budget_class` | no |
| still.test.ts | a still canvas draws its composed pass when it first shows, then dispatches no operator from frame 4 to 59 | no |
| still.test.ts | the count sees dispatches: a pass reading `t` on the same canvas dispatches in each of frames 4 to 59 | no |
| still.test.ts | planted `encodes_every_frame`: the operator is dispatched after the canvas shows, so the count fails | no |

## Verdicts

A timed test passes only when `judgeLimit` reads PASS: five runs, all within the limit, on a reference Mac on mains power with Low Power Mode off, thermal state nominal, at least one core idle through each run and, for GPU time, no other process's GPU work over its line. Anything else is a failure that says `INCONCLUSIVE` or `BLOCKED` and why; no test skips. Off macOS, or a build that fails, reads `BLOCKED`. A pass without timestamps reads `INCONCLUSIVE`.

## Not covered here

- "Compared with the merge base": these tests judge the limits on the code under test. Comparing with the merge base is the perf lane's job (`judgeTask` in `scripts/benchmark.mjs`, the `canvas-operator-data-view` task in `benchmarks/tasks/`), since it needs a second release build at the merge base. These tests don't run that build.
- The core-view refusal has no planted switch in the product. Its twin is a control instead: the same pass in a data view.
- The GPU-time twin is a control too, a full-resolution pass against a quarter-resolution one, since no planted switch slows a composed pass.
