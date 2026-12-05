# Blind redraft of #212's acceptance tests for #3976

#3976 changes how a step block's stray write is found. Under #212 the module compared the pages a block wrote with S
after the block ran, and `block_write` named the lowest address that differed. Under #3976 the sandbox rewrite puts a
bounds check against `out[b]` and `scratch` on each store reachable from `block(k, b)`. The store that leaves them
traps `block_write` at once, at its exact offset. Of the files in `tests/acceptance/212-redraft-3975/`, only
`ac3-stray-writes` reads a `block_write` offset, and only its first test writes the stray bytes in an order where the
first stray store is not the lowest address. This job redrafts that file blind, from the inputs below. The redraft
keeps #212's criterion ID `#212.49e5a098`, the three titles, and every assertion but the one offset.

Landing that redraft also makes `ac1-form` wrong. Its last assertion needs none of
`tests/acceptance/212-redraft-3975/` to run by hand, but the base's lane rule (`scripts/loads-lint.mjs`: "an original
whose blind redraft has landed (scripts/lanes.mjs `redrafted`) runs by hand only") puts the replaced file there. So
`ac1-form` is redrafted too, with the same criterion ID `#212.2e74d234`, the same titles, and every expectation but the
lane one unchanged. Every other file of `tests/acceptance/212-redraft-3975/` stays as it is, along with `ac6-items`,
`ac7-operators` and `ac8-fuel-sum` in `tests/acceptance/212/`.

## What was read

Issue #3976 as saved for this job, and the bodies of issues #212 and #3975. The design sections
`node scripts/design-section.mjs --issue 3976` prints (Step blocks, Logic: step blocks, Logic: sandbox), plus the line
#3976 adds. AGENTS.md, CONTRIBUTING.md and GLOSSARY.md. Every file of `tests/acceptance/212/` and
`tests/acceptance/212-redraft-3975/`, and `tests/acceptance/3975/README.md`. To learn surface names only:
`crates/deep-logic/src/planted.rs` and `crates/deep-logic/web/logic.mjs`. Not read:
`crates/deep-logic/src/world/step_blocks*`, `crates/deep-canvas-sandbox/src/rewrite.rs`, `tests/acceptance/3976/` and
`tests/acceptance/3976-oracle/`.

## Which file this folder replaces

For `scripts/lanes-lists.mjs`, put both originals below in `redrafted`, mapped to
`tests/acceptance/212-redraft-3976/`, and in `byHand`, in the shape of the `redrafted3975` entries:

```js
const redrafted3976 = ['ac1-form', 'ac3-stray-writes'].map((name) => `tests/acceptance/212-redraft-3975/${name}.test.ts`);
Object.assign(redrafted, Object.fromEntries(redrafted3976.map((path) => [path, 'tests/acceptance/212-redraft-3976/'])));
byHand.push(...redrafted3976);
```

`lane.json` puts this folder in `alone`, and `tests/acceptance/212-redraft-3975/` stays there through its own. No file
of this folder goes in `byHand`. It has no timed or slow file.

| This folder | Replaces | What changed |
|---|---|---|
| `ac3-stray-writes.test.ts` | `tests/acceptance/212-redraft-3975/ac3-stray-writes.test.ts` | `weave_neighbour`'s trap must name offset 4,361, the address of block 3's first store outside its slice, not 4,358, the lowest address it changed. The heap and two-block expectations are the same values as before (65,536 and 4,290), now read as each block's first stray store. |
| `ac1-form.test.ts` | `tests/acceptance/212-redraft-3975/ac1-form.test.ts` | The lane assertion. `scripts/lanes.mjs` must run `tests/acceptance/212-redraft-3975/` and `tests/acceptance/212-redraft-3976/` in the unit lane's alone block, none of `212-redraft-3976/` by hand, and by hand, of `212-redraft-3975/`, exactly `ac1-form.test.ts` and `ac3-stray-writes.test.ts`, the files this folder replaces. Before, none of `212-redraft-3975/` could be by hand. The record, rule, `about`, `--verdict` and planted checks are unchanged. |
| `helpers.ts` | (none) | It re-exports the names both files use from `../212-redraft-3975/helpers.ts`. |

`ac3-stray-writes` still reads `../212/programs.ts` and `programs.json` as they are: the programs don't change.

## Files

| File | Criterion | What it runs |
|---|---|---|
| `ac1-form.test.ts` (2) | `#212.2e74d234` | `deep-logic about` against `benchmarks/step-blocks.json` and `benchmarks/step-blocks.mjs`, `--verdict` both ways, `scripts/lanes.mjs`, and `--planted form_disagrees_with_verdict` |
| `ac3-stray-writes.test.ts` (3) | `#212.49e5a098` | 8-step bakes of `weave` with a stray write, in both forms (`one_instance` on 1 thread, `worker_buffers` on 4) |

`ac1-form` titles, each starting `AC1 #212.2e74d234`, unchanged from `212-redraft-3975`:

- `a build's form is the verdict the benchmark recorded` (describe)
- `the build's form is the verdict benchmarks/step-blocks.json stores by its rule, in a file the local preflight's unit lane runs`
- `a build whose form disagrees with the verdict fails, naming the verdict and the form`

`ac3-stray-writes` titles, each starting `AC3 #212.49e5a098`:

- `a block that writes outside its slices and scratch traps block_write, and the rest of the piece plays on` (describe)
- `a block that writes its neighbour's slice traps block_write, naming block 3 and the first offset, the item's arrays keep the last good step's and the other item plays on, in both forms`
- `a block that allocates from the shared heap traps the same way, naming the allocator's page`
- `with blocks 2 and 5 both writing outside their slices the trap names block 2 in both forms, whichever runs first`

## Readings where the issues leave a choice

- **"The first offset"** (#212 criterion 3) now means the exact offset #3976 names: the address of the first store
  that leaves `out[b]` and `scratch`. `weave_neighbour`'s block 3 flips byte 4,361 first and then byte 4,358, so the
  trap names 4,361. The comparison of written pages that named 4,358 is now the wrong program this test catches.
  The title keeps "first offset", which is still true.
- **`offset` stays a byte address in memory**, as in #212's `block_write`, not a code offset. #3976 says "the exact
  byte offset" and the field is still `block_write {block, offset}`. The test doesn't read `function`.
- **The heap and the two-block case keep their values.** `weave_heap`'s first stray store is the allocator's
  pointer at 65,536, which is also the lowest address it changed, so the trap still names the allocator's page.
  `weave_two`'s blocks each flip one byte (4,290 and 4,609). #3976 keeps the rule that the lowest-numbered block is
  reported, so blocks run descending still report block 2.
- **Mutable globals are still dropped, not trapped.** #3976 says a block can never "mutate … shared globals", but
  its scope instruments only stores (`*.store*`, `memory.copy`, `memory.fill`). #212's rule that a block's
  `global.set` is dropped meets that rule. If `global.set` trapped, `weave`'s block would trap every step, and
  `ac3`, `ac4` and #212's design ("its mutable-global changes are dropped") would all break. No file is redrafted for
  this reading.
- **The inserted checks charge no fuel.** #3976 states overhead in wall time (criterion 3, 15%) and says nothing
  about fuel. Like the rewrite's own counters and `pages` bitmap, the checks are not the program's instructions. So
  `ac5`'s 7,299,986, `ac10`'s 400,003 and `ac9-merge`'s 157 stand, and those files aren't redrafted. The opposite
  reading would change those exact fuels, and #3976 gives no new values for them.
- **Files that don't change.** In `ac2-fixture`, `ac4-block-count`, `ac9-*` and `ac10-block-fuel`, every block
  writes only its own slices and scratch, so neither way of finding a stray write traps. `ac2`'s planted
  `blocks_run_without_restore` is described in #212 as comparing a block's pages with memory as the block found it.
  Its test reads only bits, so it holds under rewrite checks as well. #3976's own criteria (the web player,
  `memory.fill` and `memory.copy` stray writes, 100 runs on 4 threads, the 15% overhead and the planted scalar-only
  pass) belong to `tests/acceptance/3976/`, not to #212's criterion 3.

- **"In a file the local preflight's unit lane runs"** (`ac1-form`): that file is this one, in
  `tests/acceptance/212-redraft-3976/`, which must be in the alone block and not by hand. The `212-redraft-3975`
  folder also stays in the alone block, since its other six files still run there. Only the two files this folder
  replaces move to by hand.

## Run them

Node 24 and a debug `deep-logic` from `DEEP_BIN_DIR`, or built as #212's helpers build it.

```sh
node node_modules/typescript/bin/tsc -p tests/acceptance/212-redraft-3976/tsconfig.json
NO_COLOR=1 node node_modules/vitest/vitest.mjs run --root tests/acceptance/212-redraft-3976 --testTimeout=600000 --hookTimeout=600000
rm -rf tests/acceptance/212-redraft-3976/node_modules
```

## What this job ran, and what it didn't

This job ran the type check, which passed. The diff of `ac3-stray-writes.test.ts` against
`tests/acceptance/212-redraft-3975/ac3-stray-writes.test.ts` is the offset table and its one use, and nothing else.
The diff of `ac1-form.test.ts` against `tests/acceptance/212-redraft-3975/ac1-form.test.ts` is the two path constants
and the lane assertion, and nothing else. This job also read `scripts/lanes.mjs` at the base with this folder in
place: `alone` holds both folders (through their `lane.json` files), and `byHand` holds no file of either. So, with
the wiring above not yet added, `ac1-form`'s first test must fail at the base on its lane assertion, because `byHand`
holds neither replaced file. That is a reading of the lists, not a run of the test.

No test here was run, at the base or anywhere else, so there is no `BASE-FAILURE.txt`. The base `deep-logic` build
(`scripts/lease cargo build --locked -p deep-logic`, with `CARGO_TARGET_DIR` inside the worktree) got no build grant
within the lease's 30 minutes and exited 3 without starting (`INCONCLUSIVE no grant`). My expectation at the base,
which no run checks: `ac3-stray-writes`' first test fails with its traps naming offset 4,358, not 4,361. Its other two tests should read
the same as under `212-redraft-3975`, and `ac1-form`'s second test the same as its original.
