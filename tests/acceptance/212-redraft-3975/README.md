# Blind redraft of #212's acceptance tests for #3975

#3975 replaces #212's copy-on-write form with `worker_buffers`, and the verdict now comes from
`benchmarks/step-blocks.json` by `benchmarks/step-blocks.mjs`, not from `spikes/245/`. The #212 files that name
`copy_on_write`, its planted names, its 0.3 ms budget or the spike's record could no longer pass, so this job redrafts
them blind. It reads only the inputs `tests/acceptance/3975/README.md` lists. The redraft keeps #212's criterion IDs
and keeps each title and assertion as close to the original as the change allows. `ac6-items`, `ac7-operators` and
`ac8-fuel-sum` name neither form and stay as they are in `tests/acceptance/212/`.

## What was read

Issue #212 and its ten criteria, issue #3975, the design sections for #3975, and every file of
`tests/acceptance/212/`. The other inputs are those `tests/acceptance/3975/README.md` lists.

## Which #212 file each file replaces

For `scripts/lanes-lists.mjs`: each original below goes in `redrafted`, mapped to `tests/acceptance/212-redraft-3975/`,
and in `byHand`. This folder goes in `alone`, and its two timed files in `timed`.

| This folder | Replaces | What changed |
|---|---|---|
| `ac1-form.test.ts` | `tests/acceptance/212/ac1-form.test.ts` | The form must be the verdict `benchmarks/step-blocks.json` stores by its rule, and its rule must give that verdict, in place of `spikes/245/record.json` and `rule.mjs`. The lane check names this folder. |
| `ac2-fixture.test.ts` | `tests/acceptance/212/ac2-fixture.test.ts` | The forms are `one_instance` and `worker_buffers`, and `cow_blocks_share_scratch` becomes `worker_buffers_share_scratch`. |
| `ac3-stray-writes.test.ts` | `tests/acceptance/212/ac3-stray-writes.test.ts` | `worker_buffers` on 4 threads in place of `copy_on_write`. |
| `ac4-block-count.test.ts` | `tests/acceptance/212/ac4-block-count.test.ts` | The same; the planted stepper runs under `worker_buffers`. |
| `ac5-budget-threads.test.ts` | `tests/acceptance/212/ac5-budget-threads.test.ts` | The table reads 1, 2, 4 and 4 under `worker_buffers`, and 1 for every class under `one_instance`. |
| `ac9-worker-buffers.test.ts` | `tests/acceptance/212/ac9-copy-on-write.test.ts` | The step budget is at most 0.5x `one_instance` on 4 threads, with sync under 0.2 ms and `map_ns` reading 0. The 0.3 ms figure for mapping and faults is gone. |
| `ac9-merge.test.ts` | `tests/acceptance/212/ac9-merge.test.ts` | It runs under the new verdicts, names this file as its task's file, and adds `sync_ns` and `synced_pages` to the readings an item without parallel must not carry. |
| `ac10-block-fuel.test.ts` | `tests/acceptance/212/ac10-block-fuel.test.ts` | `worker_buffers` in place of `copy_on_write`. |
| `helpers.ts` | (none) | It re-exports `../212/helpers.ts`, with the verdict, the record reader and the `--verdict` runner taken from `../3975/helpers.ts`. |

Every file reads `../212/programs.ts`, `programs.json` and `fixtures/` as they are.

## Files

| File | Criterion | What it runs |
|---|---|---|
| `ac1-form.test.ts` (2) | `#212.2e74d234` | `deep-logic about` against `benchmarks/step-blocks.json` and `benchmarks/step-blocks.mjs`, `--verdict` both ways, `scripts/lanes.mjs`, and `--planted form_disagrees_with_verdict` |
| `ac2-fixture.test.ts` (5, slow) | `#212.8e179ad7` | eight 600-step bakes of the 8,000-agent fixture (four in each form), the web player in headless Chrome, `--planted blocks_run_without_restore` and `--planted worker_buffers_share_scratch` |
| `ac3-stray-writes.test.ts` (3) | `#212.49e5a098` | 8-step bakes of `weave` with a stray write, in both forms |
| `ac4-block-count.test.ts` (2) | `#212.c9042d2e` | 6-step bakes of `weave` on 1 thread and on 4, in both forms, and `--planted block_count_from_threads` |
| `ac5-budget-threads.test.ts` (3) | `#212.2d7c9aa4` | `bake` and `budget` of the 0.8M step; `deep-show run` for `deep_kinds`' `logic_threads`; `--planted logic_threads_publish_core_count` |
| `ac9-worker-buffers.test.ts` (1, timed) | `#212.bc3751ef` | the budget task `logic-step-blocks-worker-buffers`, 3-step debug bakes in both forms, then five 300-step readings on a release build on a reference Mac at rest, judged by `judgeLimit` |
| `ac9-merge.test.ts` (1, timed) | `#212.bc3751ef` | the task `logic-step-blocks`, 1 MB of slices in both forms, and an item without parallel |
| `ac10-block-fuel.test.ts` (4) | `#212.1a73f422` | 600-step bakes of 2 blocks of 400,000 fuel in both forms and in the web player, a 600,000-fuel block, and `--planted blocks_share_fuel_counter` |

## Planted names to add

`worker_buffers_share_scratch` replaces `cow_blocks_share_scratch`: under `worker_buffers`, two blocks share one
scratch buffer, so block 1's slice differs from `one_instance`'s. The other names stay as #212 has them:
`form_disagrees_with_verdict`, `blocks_run_without_restore`, `block_count_from_threads`,
`logic_threads_publish_core_count` and `blocks_share_fuel_counter`.

## What the implementer adds outside this folder

- In `benchmarks/budgets.json`, replace the task `logic-step-blocks-copy-on-write` with
  `logic-step-blocks-worker-buffers`:
  - `command`: `node benchmarks/canvas-world.mjs tests/acceptance/212-redraft-3975/ac9-worker-buffers.test.ts`
  - `margin`: 0.5
  - `targets`: `{step_times_one_instance: 0.5, sync_ms: 0.2}`
  - `criteria`: `#212.bc3751ef`
  - an `initialReason` that names #212
- Point `logic-step-blocks`' command at `tests/acceptance/212-redraft-3975/ac9-merge.test.ts`.
- Make `benchmarks/canvas-world.mjs` name both files.
- Make `scripts/lanes.mjs` list both files in `timed`, as `budgetTaskProblems` checks.

## Run them

Node 24, a debug `deep-logic` and `deep-show` from `DEEP_BIN_DIR` or built as #212's helpers build them, and a
release `deep-logic` for the two timed files on a reference Mac at rest. `ac2` and `ac10` need headless Chrome.

```sh
node node_modules/typescript/bin/tsc -p tests/acceptance/212-redraft-3975/tsconfig.json
NO_COLOR=1 node node_modules/vitest/vitest.mjs run --root tests/acceptance/212-redraft-3975 --testTimeout=600000 --hookTimeout=600000
rm -rf tests/acceptance/212-redraft-3975/node_modules
```

## What this job ran, and what it didn't

This job ran the type check. Every test here drives a binary, so none was run, at the base or elsewhere. The diff of
each file against its original is the change the table names, and nothing else.
