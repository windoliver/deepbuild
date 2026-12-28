# Blind redraft of two #3975 criteria for #5723

Written blind for #5723 at the base `02d51e66c0` (main, holding the fuel units of ADR 0094, 0095 and 0096), for:

- `#5723.8ce77f18`: `worker_buffers` on 2, 4 and 8 threads keeps the 1-thread run's step hash and block fuel at every step, no trap.
- `#5723.16b7e691`: a running test fails `--planted sync_skips_dirty_page` on that fixture, naming step 1.
- `#3975.ee809b76`: over 600 steps, `worker_buffers` gives bit-identical step and deep hashes across 1, 2 and 4 threads,
  reversed and shuffled block order, `one_instance` and headless Chrome.
- `#3975.1b9e42e3`: a sync planted to skip a page `step(k)` dirtied fails `#3975.ee809b76`'s judge on step 1's hash.

The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job.

## What was read

Issue #5723's body and #3975's body; the design section #5723 links (Logic: step blocks); AGENTS.md; and the source:
`crates/deep-logic` (`main.rs`'s `--verdict` and `--planted`, `planted.rs`, `world/step_blocks.rs`,
`world/step_blocks/run.rs` and `stepping.rs`, `lib.rs`'s calls, `web/logic.mjs`'s checkpoints). From
`tests/acceptance/212-redraft-5376/` only the fixture: `crowd.wat`, `programs.json`, `assemble.mjs` and its README's
fuel table and declared budgets. `tests/acceptance/212/helpers.ts` is reused for its runners, bakes, judges and the
headless Chrome page. Nothing under `tests/acceptance/3975*/` or `3976*/`, and no test or helper of
`212-redraft-5376/`, was opened.

## The fixture

`212-redraft-5376/crowd.wat`, read in place with its `programs.json` (a text whose SHA-256 no longer matches stops the
file `INVALID`): 8,000 agents in 8 blocks of 1,000, one `out` region `agents_at` of stride 16,000 bytes, scratch
`scratch_at` of 16,004 bytes (16,000 bytes of new states and the 4-byte contact count at 474,752), `writes.pos` 8,000
`vec2`, a checkpoint every 60 steps, baked 600 steps. Budgets as that README declares them for ADR 0094 to 0096's
units: `budget.fuel` 1,500,000 and `parallel.fuel` 1,000,000 (9,500,000 in all, within 10,000,000). Its README reads
`step` + `join` at 806,046 to 815,237 and each block at 759,970 to 790,541; this suite holds the block fuel of each
run to the 1-thread run's, step by step, and every run to no trap. The fuel itself was not measured again here.

## Files

| File | Criterion | What it runs |
|---|---|---|
| `worker-buffers-same-bits.test.ts` (slow) | all four | a release `deep-logic`: `--verdict worker_buffers` bakes on 1, 2, 4 and 8 threads ascending and on 4 threads descending and shuffled (seed 5723), in one process; `--verdict one_instance` on 1 thread ascending as the reference; the web player's run in headless Chrome; and `--verdict worker_buffers --planted sync_skips_dirty_page` on 4 threads |

Tests, each titled with its criteria:

- `#5723.8ce77f18`: every `worker_buffers` run on 2, 4 and 8 threads holds, at each of 600 steps, the 1-thread run's
  step hash and `blocks` (each block's fuel); every run (1 thread too) has no trap, echoes its form, threads and block
  order, and keeps 8 blocks' fuel above 0 each step.
- `#3975.ee809b76`: `worker_buffers` on 1, 2 and 4 threads ascending, on 4 descending and shuffled, and the web player,
  each hold the `one_instance` reference's step hash at every step and its deep hash at each checkpoint, with no trap.
- `#5723.16b7e691 #3975.1b9e42e3`: the same judge, run on the planted bake against the reference, must fail, its first
  finding naming step 1's step hash.

## Readings where the issues leave a choice

- `#5723.8ce77f18` compares like with like: the 1-thread `worker_buffers` run is the reference, as the criterion names it.
- `#3975.ee809b76`'s reference is `one_instance` on 1 thread, which the web player also runs; reversed and shuffled
  orders are run under `worker_buffers`, the form the criterion is about, on 4 threads.
- The planted sync runs on 4 threads: at step 0 each worker copies the whole memory, so step 1 is the first step whose
  sync can skip a page; the judge must name step 1.

## Planted twins

`twins.json` maps each criterion to its twins; each is its wrong lines in `twins/<name>/lines.json`, laid over
`crates/deep-logic/src/world/step_blocks/run.rs`.

| Twin | Criteria | Wrong program | Fails |
|---|---|---|---|
| `workers-past-the-first-miss-dirty-pages` | `#5723.8ce77f18`, `#3975.ee809b76` | every worker but the first never marks a page stale, so on 2 or more threads those workers keep last step's pages | both same-bits tests, from step 1 on 2, 4 and 8 threads |
| `block-fuel-counts-on-across-a-workers-blocks` | `#5723.8ce77f18` | each block's recorded fuel is the running sum over the blocks its worker ran before it | the 2, 4 and 8-thread runs' block fuel against 1 thread's |
| `sync-plant-skips-nothing` | `#5723.16b7e691`, `#3975.1b9e42e3` | `--planted sync_skips_dirty_page` skips no page | the planted test, its judge finding nothing |

## Run it

Node 24, a release `deep-logic` in this checkout's `target/`, Chrome at `CHROME_BIN`; a missing Chrome or a failed
build is `BLOCKED`.

```sh
node node_modules/typescript/bin/tsc -p tests/acceptance/3975-redraft-5723/tsconfig.json
NO_COLOR=1 CHROME_BIN=/usr/bin/google-chrome node scripts/throttle.mjs test --wait 120 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/3975-redraft-5723 --testTimeout=3600000 --hookTimeout=3600000
```

What ran, with each result, is in `RUNS.txt`.
