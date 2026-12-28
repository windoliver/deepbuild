# Blind redraft of #3976's overhead criterion for #5723

Written blind for #5723 at the base `02d51e66c0` (main, holding the fuel units of ADR 0094, 0095 and 0096), for one
criterion of #3976:

- `#3976.788f04e9`: rewrite-checked valid stores add at most 15% overhead over unchecked stores on the 8,000-agent
  fixture. It is a timing criterion.

The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job.

## What was read

Issue #5723's body and issue #3976's body (not their comments or PRs); ADR 0094 to 0096; AGENTS.md and GLOSSARY.md; and
the source: `crates/deep-logic` (`planted.rs`, `main.rs`, `world/step_blocks/stepping.rs`) and
`crates/deep-canvas-sandbox/src/rewrite.rs` (the block bounds check, `bounded` and `bounds`). For the fixture and
conventions: `tests/acceptance/212-redraft-5376` (`crowd.wat`, `programs.json`, `README.md`, `RUNS.txt`, `helpers.ts`,
`ac9-budget.test.ts`, `lane.json`, its twins) and `tests/acceptance/212/helpers.ts`. Nothing under
`tests/acceptance/3975*/` or `tests/acceptance/3976*/` other than this folder was opened.

## The fixture

`tests/acceptance/212-redraft-5376/crowd.wat`, read through its `programs.json` (the test stops if the text's SHA-256 no
longer matches): 8,000 agents in 8 blocks, `budget.fuel` 1,500,000 and `parallel.fuel` 1,000,000, the budgets that
folder's README sizes for the current fuel units. Its README reads a whole step at 6,931,841 to 7,093,489 fuel,
`step` + `join` 806,046 to 815,237, each block 759,970 to 790,541. This job could start no `deep-logic` itself (the
machine rule); the test prints both bakes' step fuel ranges in its reading, and `RUNS.txt` quotes them.

## File

| File | Criterion | What it runs |
|---|---|---|
| `store-check-overhead.test.ts` (timed) | `#3976.788f04e9` | two 660-step bakes on a release `deep-logic`, `--verdict one_instance` on 1 thread, blocks ascending: first with `--planted rewrite_skips_block_bounds` (the same rewrite without the block bounds checks), then as built. Each must bake with no trap, and both must give the same step hash at every step. After 60 warm-up steps, the median of the 600 timed steps' `wall_ns` is compared: checked over unchecked, minus 1, at most 0.15 |

## Readings where the issue leaves a choice

- **Unchecked stores.** `--planted rewrite_skips_block_bounds` is the product's switch that leaves out the stores'
  bounds checks and nothing else; the same step hashes show both bakes ran the same stores.
- **Overhead.** A step's wall time, its record's `wall_ns` (step, blocks and join), at the median of 600 timed steps.
  One instance on one thread, so the checks' cost isn't hidden by threads waiting on each other.
- **Under load.** AGENTS.md: a timing criterion takes one reading, recorded with the load. The 1-minute load is read
  before and after the two bakes; past the core count at either end the run reads `INCONCLUSIVE`, met or not. At rest a
  miss fails. Each reading is printed whole as a JSON line.

## Planted twin

`twins.json` maps the criterion to its twin, laid as wrong lines in `twins/<name>/lines.json`.

| Twin | Wrong program | Fails |
|---|---|---|
| `bounds-check-runs-64-times` | `crates/deep-canvas-sandbox/src/rewrite.rs` emits each store's block bounds check 64 times over; the result and any trap are the same, as is the fuel charged | the overhead test, on a checked median far past 15% over unchecked; `INCONCLUSIVE` under load, which is not a pass |

## Run it

```sh
node node_modules/typescript/bin/tsc -p tests/acceptance/3976-redraft-5723/tsconfig.json
NO_COLOR=1 node scripts/throttle.mjs test --wait 120 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/3976-redraft-5723 --testTimeout=600000 --hookTimeout=600000
```

A failed release build is `BLOCKED`. What ran is in `RUNS.txt`.
