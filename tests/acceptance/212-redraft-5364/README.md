# #212's criterion `#212.2d7c9aa4`, redrafted blind for #5364

Written blind from issue #212's body, the design (`docs/canvas-primitives.md`: Logic: step blocks, Logic: work across
steps, Check input: logic kinds) and the base commit `efc5a2416d64` (ADR 0107's units; metering record Mac18,1, 0.197
ns per fuel unit in the app and 0.199 on the web; `benchmarks/step-blocks.json` storing the `worker_buffers` verdict).
No earlier test of this criterion was read. The driver is `../546-redraft-5364/deep.ts`.

## Criteria to tests

| Criterion | Test | What it asserts |
|---|---|---|
| `#212.2d7c9aa4` | `blocks.test.ts`, first test | A showpiece item at 120 Hz with `parallel` of 8 blocks (`budget.fuel` 1,000,000, `parallel.fuel` 900,000) whose step 1 uses 0.8M in `step`, about 0.85M in each block and 0.1M in `join`: the bake records 8 blocks near 850,000 and a whole step near 7,700,000; logic.budget on `[app, web]` counts the app's critical path on 4 threads (whole less the blocks plus the busiest thread's two blocks, about 2.6M, under 7,614,213) and the web's whole fuel, and its one failure is a ceiling failure naming the item, step 1, host web, the whole fuel and 7,537,688. |
| `#212.2d7c9aa4` | `blocks.test.ts`, second test | `deep_kinds` `logic_threads` answers figure 1, work product 2, showpiece 4 and export 4 under the build's `worker_buffers` verdict, and 1 for every class under `deep-show run --verdict one_instance`. The criterion's planted table, this machine's core count for every class, is judged in the test and fails naming a class. |

## The case the base's table forces

The criterion's figures (critical path 2.5M against 3M in the app, 7.3M against 1.5M on the web) are the design's
estimates at 1 and 2 ns per fuel unit. On the base's record the showpiece class's ceilings at 60 Hz are both the cap,
10,000,000, and no step with blocks may pass it (`budget.fuel` plus the blocks' `parallel.fuel` is at most 10,000,000), so
nothing fails on the web at 60 Hz. At 120 Hz they are 7,614,213 (app) and 7,537,688 (web). The criterion's 0.8M blocks
give 7.3M, under the web's ceiling, so the test keeps the step (0.8M), the join (0.1M) and the 8 blocks and raises each
block to 0.85M: 7.7M on the web, past 7,537,688, and 2.6M on the app's 4 threads, under 7,614,213. The criterion's
copy-on-write verdict is `worker_buffers` at the base, which replaced it (design: Logic: step blocks).

## Planted twins (`twins.json`, line form)

| Twin | Where | What fails |
|---|---|---|
| `web-counts-critical-path` | `crates/deep-logic/src/budget.rs`, `counted`: the web counts the critical path too | the first test: the web's counted fuel and the missing web failure |
| `logic-threads-machine-cores` | `crates/deep-logic/src/world/step_blocks.rs`, `logic_threads_table`: each class's threads are the machine's cores | the second test, naming the class (needs `deep-show` rebuilt) |

## Run

```sh
cargo build --locked --bin deep-logic --bin deep-show
npx vitest run tests/acceptance/212-redraft-5364
```

## Runs

On the Spark (linux/arm64), debug builds of `deep-logic` and `deep-show` at the base, each file alone under `scripts/throttle.mjs test`. Run `r5364a` (2026-12-19 20:38 to 21:46 UTC): the cold build, the first pass and a probe of the sense library's fuel by eye range and spread (not kept). Run `r5364b` (21:47 to 23:14 UTC): `tsc --noEmit` and `twins-lint --listed` pass; every file below passes at the base; then each twin's lines laid alone on the base, `deep-logic` rebuilt (and `deep-show` where the table says), the file run and the source restored.

| File | Base | Twin: where it fails |
|---|---|---|
| `blocks.test.ts` | 2 pass (step 1: blocks 850,000 each, whole 7,700,029, app critical path 2,600,011) | `web-counts-critical-path`: first test, counted `{app: 2600011, web: 2600011}` not `{app: 2600011, web: 7700029}`; second passes. `logic-threads-machine-cores` (`deep-show` rebuilt): second test at the worker_buffers table, naming the classes; first passes |
