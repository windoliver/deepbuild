# Blind redraft of two #3975 tests whose premises were false

Two tests in `tests/acceptance/3975/` stopped `INVALID` or failed because what they assumed about the program was
wrong, not because the build was wrong. This job redrafts them blind. It read the inputs `tests/acceptance/3975/README.md`
lists, the two disputes, `tests/acceptance/3975/` and `tests/acceptance/212/`, and not
`crates/deep-logic/src/world/step_blocks*`. The criterion IDs, titles and assertions stay as close to the originals as
the fix allows.

## Which original test each redraft replaces

For `scripts/lanes-lists.mjs`: both originals below go in `redrafted`, mapped to
`tests/acceptance/3975-redraft-premises/`, and in `byHand`. This folder goes in `alone`. It has no timed or slow file.

| This folder | Replaces (file, test title) | What changed |
|---|---|---|
| `ac3-dirty-pages.test.ts` | `tests/acceptance/3975/ac3-dirty-pages.test.ts`, all three tests: `AC3 #3975.d8f20aa6 the item's step(k) dirties exactly 4 of its 64 memory pages a step, 4 MiB of memory, read in Node's own engine`; `AC3 #3975.d8f20aa6 under worker_buffers on 2 and 4 threads, every step after the first reads synced_pages of at most 4 per worker, never the whole 4 MiB, with one_instance's bits`; `AC3 #3975.d8f20aa6 a planted sync that copies the whole memory into each worker fails, naming step 1, the worker and the 4 MiB` | The program's read region moves from page 0 into page 40, one of the four pages its step dirties anyway. The Node check now counts a whole step, including the seed the module writes into the read region. The second and third tests are unchanged except that they bake the new program. |
| `ac4-planted-sync.test.ts` | `tests/acceptance/3975/ac4-planted-sync.test.ts`, both tests: `AC4 #3975.1b9e42e3 the fixture's step(1) dirties page 10, its highest, and blocks that read that page as step 0 left it write other bytes, read in Node's own engine`; `AC4 #3975.1b9e42e3 a planted worker_buffers sync that leaves out the highest page step(k) dirtied (sync_skips_dirty_page) fails the comparison with one_instance, naming step 1's hash` | The first test's Node model runs whole steps (the seed into the read region, `step`, the blocks with their slices merged in block order, `join`), both for the pages `step(1)` dirties and for the stale-page run. The second test is the original's, unchanged. It is copied here so the whole file can move to this folder. |

The ac3 file is replaced whole because all three of its tests bake one program, and that program changed. The ac4
file is replaced whole so that no original file runs with only some of its tests still standing.

## Files

| File | What it is |
|---|---|
| `ac3-dirty-pages.test.ts` (3) | `dirty_4_of_64` with its read region in page 40: whole steps in Node; 12-step bakes under `worker_buffers` on 2 and 4 threads and under `one_instance`; `--planted sync_copies_whole_memory` |
| `ac4-planted-sync.test.ts` (2) | the fixture's first two whole steps in Node, once as is and once with a stale page 10; 3-step bakes, `one_instance` and `worker_buffers --planted sync_skips_dirty_page` on 4 threads |
| `engine.ts` | `runWholeStepsInNode`: whole steps in Node's engine, with the pages each part of the step changed |
| `programs.ts`, `programs.json`, `assemble.mjs` | the program's text (`../3975/programs.ts`'s `dirtyWat()` with `reads_at` set to `40 × 65,536 + 4,096`) and its assembled bytes |

## How the Node model counts a whole step

`runWholeStepsInNode` runs `init(seed of step 0)`, then, for each step k:

1. It writes the step's seed as a little-endian `i64` at the start of the read region (`reads_at`). The value is
   `seedOf(k)`, a stand-in that differs at every step. The design's seed is hash(the document's seed, the logic ID,
   k), which this job can't compute without the implementation. Any value that changes every step changes the same
   page, so a stand-in is enough to count pages. This item reads no control, reading or array, so the seed is all its
   read region holds. The module zeroes no emit or fire count, because the item declares none.
2. `step(k)`.
3. Blocks 0 to 7. Each starts from the memory `step(k)` left, with scratch zeroed. Each block's `out` slice is kept.
4. It restores the memory `step(k)` left and copies the slices in block order.
5. `join(k)`.

It records the pages that changed in each part, and in the whole step (from the memory before step 1 to the memory
after step 5). For `dirty_4_of_64` with its read region in page 40, every step reads: the seed changes page 40, `step`
changes 10, 20, 30 and 40, each block writes 10 and 20, the merge writes 10, and `join` writes 30. Over the whole step
that is exactly pages 10, 20, 30 and 40. With the original `reads_at 0`, the same model reads pages 0, 10, 20, 30 and
40, so the redrafted first test stops `INVALID` on the original program.

For the fixture, a whole step 0 moves the agents, so `step(1)` changes pages 7, 8, 9 and 10, and 10 is the highest. A
run where every block reads page 10 as step 0's whole step left it, the rest as `step(1)` left it, writes different
`out` bytes at step 1. A stale page 9 does not, so the check detects page 10 specifically.

## Run them

Node 24 and a debug `deep-logic` from `DEEP_BIN_DIR`, or built as #212's helpers build it.

```sh
node node_modules/typescript/bin/tsc -p tests/acceptance/3975-redraft-premises/tsconfig.json
NO_COLOR=1 node node_modules/vitest/vitest.mjs run --root tests/acceptance/3975-redraft-premises --testTimeout=600000 --hookTimeout=600000
rm -rf tests/acceptance/3975-redraft-premises/node_modules
```

`programs.json` holds the program's bytes beside the SHA-256 of its text. If the text no longer matches, the tests
stop `INVALID`. To assemble it again:

```sh
CARGO_TARGET_DIR=target/acceptance-544-wat cargo build --locked --manifest-path tests/acceptance/544/wat/Cargo.toml
node tests/acceptance/3975-redraft-premises/assemble.mjs
```

## What this job ran

- Built #544's assembler and assembled `programs.json` with it.
- Ran the type check, which passed.
- Ran both files against the implementer's debug build. All five tests passed.
- In Node, ran the whole-step model on the original `reads_at 0` program, which changed pages 0, 10, 20, 30 and 40
  every step, and on the fixture with a stale page 9, which left step 1's `out` bytes unchanged.
- Did not run anything at the merge base.
