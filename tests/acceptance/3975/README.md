# Acceptance tests for #3975: worker_buffers

Written first, blind, from issue #3975 as saved for this job (Scope, Fields, the design line it adds, four acceptance
criteria, Proof and its Oracle line), the design sections `node scripts/design-section.mjs --issue 3975` prints, its
Oracle page, AGENTS.md, CONTRIBUTING.md, GLOSSARY.md and base commit `247c11e945932419ee6471360f5cfbec09cf1ede`, by a
job that never read an implementation. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute
goes to a blind redraft of this job (design: Dogfooding). The oracle port of criterion 2 is in
`tests/acceptance/3975-oracle/`, and #212's tests as #3975 changes them in `tests/acceptance/212-redraft-3975/`.

## What was read

Issues #3975, #212 and #245 as saved for this job; the design sections for #3975 (Step blocks, Logic: step blocks,
Budgets, Dogfooding); the Oracle page `doneright/oracles/issues/3975.md` and the two upstream files it pins; and, at
the base, `tests/acceptance/212/` (its helpers, programs and tests), `tests/acceptance/245/`,
`tests/acceptance/1500-oracle/`, `tests/acceptance/172-oracle/`, `scripts/benchmark.mjs` (`judgeLimit`,
`fingerprint`), `scripts/lanes-lists.mjs`, `benchmarks/budgets.json`, and `crates/deep-logic`'s `main.rs`,
`planted.rs`, `build.rs` and `web/logic.mjs`. Not read: `crates/deep-logic/src/world/step_blocks*`.

## Files

| File | Criterion | What it runs |
|---|---|---|
| `ac1-verdict-rule.test.ts` (2) | `#3975.8bce6a80` | `verdict(record)` from `benchmarks/step-blocks.mjs` on 68 planted records: both sides of 0.5x and of 0.2 ms, p50 against p95, off-reference hosts, missing and malformed fields, and a stored `verdict` that lies; no binary |
| `ac1-record.test.ts` (2) | `#3975.8bce6a80` | `benchmarks/step-blocks.json` against its rule and the test's copy of it; `deep-logic about`, and `about` under `--verdict worker_buffers` and `--verdict one_instance` |
| `ac1-budget.test.ts` (1, timed) | `#3975.8bce6a80` | 3-step debug bakes of the fixture in both forms (`wall_ns`, `sync_ns`, `map_ns`, `synced_pages`), then on a reference Mac at rest five readings of 300 steps after a 60-step warm-up on a release `deep-logic`, judged by `judgeLimit`; else one reading, printed, and `INCONCLUSIVE` |
| `ac2-same-bits.test.ts` (2, slow) | `#3975.ee809b76` | 600-step bakes of #212's 8,000-agent fixture with 8 blocks: `one_instance` on 1 thread; `worker_buffers` on 1, 2 and 4 threads, and on 4 descending and shuffled (seed 3975002); and the web player in headless Chrome |
| `ac3-dirty-pages.test.ts` (3) | `#3975.d8f20aa6` | the program `dirty_4_of_64` run in Node; 12-step bakes of it under `worker_buffers` on 2 and 4 threads and under `one_instance`; `--planted sync_copies_whole_memory` |
| `ac4-planted-sync.test.ts` (2) | `#3975.1b9e42e3` | the fixture's first two steps in Node with a stale page; 3-step bakes, `one_instance` and `worker_buffers --planted sync_skips_dirty_page` on 4 threads |
| `helpers.ts`, `fixture.ts` | | the criteria's IDs, the verdict rule as the design words it, the record readers, a `--verdict` runner over #212's, and the fixture piece |
| `programs.ts`, `programs.json`, `assemble.mjs` | | `dirty_4_of_64`'s text and its assembled bytes |

Every title starts `AC<n> #3975.<id>`; the IDs are `criterionId` of each checkbox (`scripts/budget-window.mjs`).

## Planted names to add

`deep-logic` gains these `--planted` names (`crates/deep-logic/src/planted.rs`):

| Name | Wrong program | Fails |
|---|---|---|
| `sync_skips_dirty_page` | `worker_buffers`' sync leaves out the highest-numbered page `step(k)` dirtied, so a worker reads that page as the step before left it | `ac4-planted-sync.test.ts` on step 1's step hash; `3975-oracle` on step 1 |
| `sync_copies_whole_memory` | `worker_buffers`' sync copies every page of memory into each worker every step | `ac3-dirty-pages.test.ts`: step 1, worker 0, 64 pages, the whole 4 MiB |

The redraft folder adds `worker_buffers_share_scratch` (its README).

## Surfaces assumed

- `benchmarks/step-blocks.mjs` exports `verdict(record)`, which reads only its argument and leaves it as it was;
  `benchmarks/step-blocks.json` has the design's shape.
- `deep-logic --verdict worker_buffers|one_instance`; `about.step_blocks: {verdict, form}`, `form` the verdict.
- A bake's `host` echoes `{verdict, form, threads, block_order}`, as #212's does.
- A `worker_buffers` step's record holds `wall_ns`, `sync_ns`, `map_ns` reading 0, and `synced_pages`, an array of
  whole numbers, one for each of the bake's threads.
- `budget.memory: 4` (MiB) lets an item hold 64 pages, as #212's `fill_1mb` does with 16.

## Readings where the issue leaves a choice

- Criterion 3 judges every step after the first. At step 0 nothing has been synced yet, so a worker's first copy may
  be its whole memory; the issue's "rather than the full 4 MiB" is about the steady state.
- "At most 4 pages" holds even though the design also lets a worker copy what its own last blocks wrote: in
  `dirty_4_of_64` every page a block writes (its `out` slice page 10 and scratch page 20) is one `step(k)` dirties.
- `dirty_4_of_64` writes pages 10, 20, 30 and 40 of 64 at every step: `step` writes a word in page 10 (outside the
  slices), page 20 (outside scratch), page 30 (the writes region) and fills page 40, which every block reads; `join`
  writes only page 30. The first test proves that in Node's engine and stops `INVALID` if it isn't so.
- Criterion 4 plants "skips a page" as the highest page `step(k)` dirtied. In the fixture that is page 10, which holds
  the cell counts the blocks read; the Node test proves a stale page 10 changes step 1's out regions. Step 0 is
  synced whole, so the first hash that can differ is step 1's.
- Criterion 1's ratio is judged at p50 and p95 of `wall_ns`, and the sync at p95 of `sync_ns`, as the record's rule
  judges them. Under load the test still takes one reading, prints it as a JSON line, and reports `INCONCLUSIVE`.
- The rule test reads a `threads` other than 1 for `one_instance` or 4 for `worker_buffers` as off the rule
  (`one_instance`). The design writes them as literals in the record's shape but doesn't say so in the rule.

## Run them

Node 24. Every file but `ac1-verdict-rule.test.ts` drives a debug `deep-logic` from `DEEP_BIN_DIR`, or builds it
first as #212's helpers do. `ac1-budget.test.ts` builds a release `deep-logic`. `ac2-same-bits.test.ts` needs headless
Chrome at `/Applications/Google Chrome.app/Contents/MacOS/Google Chrome`, or `CHROME_BIN`. A missing binary or
Chrome is `BLOCKED`.

```sh
node node_modules/typescript/bin/tsc -p tests/acceptance/3975/tsconfig.json
NO_COLOR=1 node node_modules/vitest/vitest.mjs run --root tests/acceptance/3975 --testTimeout=600000 --hookTimeout=600000
rm -rf tests/acceptance/3975/node_modules
```

`programs.json` holds `dirty_4_of_64`'s bytes beside the SHA-256 of its text; a text that no longer matches stops its
test `INVALID`. To assemble it again, build #544's assembler once and run the script:

```sh
CARGO_TARGET_DIR=target/acceptance-544-wat cargo build --locked --manifest-path tests/acceptance/544/wat/Cargo.toml
node tests/acceptance/3975/assemble.mjs
```

## What this job ran, and what it didn't

- Ran the type check of each folder, and `ac1-verdict-rule.test.ts` at the base (`BASE-FAILURE.txt`: both tests
  fail, no `benchmarks/step-blocks.mjs`). Against a throwaway rule outside the checkout it passed. Four planted wrong
  rules each failed it: p50 only, sync at most 0.2, reading the stored verdict, and ignoring thermal state.
- Ran `dirty_4_of_64` and the fixture's first two steps in Node's engine, as the first tests of `ac3` and `ac4` do.
  `programs.json` was assembled with wabt 1.0.39 outside the checkout, because #544's assembler isn't built here.
- Didn't build Rust, run a bake, start Chrome, or time anything.
