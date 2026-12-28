# Acceptance tests for #212: step blocks

Written first, blind, from issue #212 as saved for this job (its opening paragraph, Scope, Fields, ten acceptance
criteria and Proof line), the seven design sections it links, the issues it names (#219, #245, #412, #387, #531, #532,
#172, #546, #211, #213, #135, #136) and base commit `58c845f6b6e8a351b5094779ce45dbf4486e3ddd`, by a job that never saw
an implementation; none existed. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to
a blind redraft of this job (design: Dogfooding). Lean: one test for each sentence a criterion makes, and one for each
wrong program it plants.

## Files

| File | Criterion | What it runs |
|---|---|---|
| `ac1-form.test.ts` (2 tests) | `#212.2e74d234` | `deep-logic about` against `spikes/245/record.json` and `spikes/245/rule.mjs`; `--planted form_disagrees_with_verdict` |
| `ac2-fixture.test.ts` (5, slow) | `#212.8e179ad7` | eight 600-step bakes of the 8,000-agent fixture (four in each form), its run in the web runner in headless Chrome, and the two planted steppers, two steps and one |
| `ac3-stray-writes.test.ts` (3) | `#212.49e5a098` | 8-step bakes of `weave` with a stray write, in both forms |
| `ac4-block-count.test.ts` (2) | `#212.c9042d2e` | 6-step bakes of `weave` on 1 thread and on 4, in both forms; `--planted block_count_from_threads` |
| `ac5-budget-threads.test.ts` (3) | `#212.2d7c9aa4` | `deep-logic bake` and `budget` of the 0.8M step; `deep-show run` for deep_kinds' `logic_threads`; `--planted logic_threads_publish_core_count` |
| `ac6-items.test.ts` (2) | `#212.a2b12840` | 120-step bakes of two items that read each other; `--planted second_item_reads_same_step` |
| `ac7-operators.test.ts` (2) | `#212.7cd7099a` | `deep-show run`: `registry`, `fixtures`, and `eval` on 1 and 8 worker threads; `--planted fixed_blocks_sum_in_finish_order` |
| `ac8-fuel-sum.test.ts` (2) | `#212.a2c4377c` | `deep-logic check`; `--planted check_caps_each_block_alone` |
| `ac9-merge.test.ts` (1, timed) | `#212.bc3751ef` | 20-step bakes of 1 MB of slices and of an item without `parallel`; the budget task; one reading on a release `deep-logic` |
| `ac9-copy-on-write.test.ts` (1, timed) | `#212.bc3751ef` | the budget task; 3-step bakes of the fixture in both forms; one reading on a release `deep-logic`, only under a stored `copy_on_write` |
| `ac10-block-fuel.test.ts` (4) | `#212.1a73f422` | 600-step bakes of two blocks of 400,000 fuel in both forms and in headless Chrome; the 600,000 block on all three; `--planted blocks_share_fuel_counter` |
| `programs.ts`, `programs.json`, `fixtures/steer.wat` | | the programs as WebAssembly text, their assembled bytes, and the run of each in Node's own engine |
| `assemble.mjs` | | no test: assembles `programs.ts`'s text into `programs.json` |
| `helpers.ts` | | the criteria's IDs, the binaries, the line drivers, headless Chrome, the readers of a bake and the judges two files share |
| `lane.json` | | the suite runs alone, and names its two timed files and its slow one |
| `BASE-FAILURE.txt` | | each file run at the base |

27 tests. No `twins.json`: every wrong program a criterion plants is a planted name a test runs itself (below).

## What was read

- The issue and the issues it names, for the words they hold. #245's files: `spikes/245/README.md` (the two forms,
  the fixture's fuel, the disclosed limits), `rule.mjs`, `record.json`'s `verdict`, `steer.wat`.
- `docs/canvas-primitives.md`: Logic: step blocks, Logic: work across steps, Logic: sandbox, Operator and read set,
  Check input: logic kinds, Logic `logic@1`, Logic: checkpoints and bake, Budget classes. `docs/technical-design.md`:
  Step blocks, The logic module (Logic; Sandbox and budgets; Logic bake and checks). AGENTS.md, CONTRIBUTING.md.
- At the base, for surfaces only: `crates/deep-logic/src/main.rs`, `planted.rs`, `lib.rs` (`handle`, `bake`,
  `budget`, `web_plan`), `piece.rs` (`LATER`, `FUEL`), `piece/checks.rs` (`declared`), `budget.rs` (`ceiling`,
  `budget`), `world.rs` (`Record`), `web/logic.mjs` (`call`, `bake`), `metering.json`;
  `crates/deep-canvas/src/budget.rs` (`Class`), `registry/mod.rs` (`Operator`, `Per`), `time.rs` (`step_length`);
  `crates/deep-show/src/kinds.rs` and `kinds/replies.rs` (the ops and planted names); `scripts/lanes.mjs`,
  `lanes-lists.mjs` (`laneLists`), `benchmark.mjs` (`judgeLimit`, `fingerprint`, `validateBudgets`),
  `comment-ratchet.mjs`, `wait-ratchet.mjs`, `preflight.mjs`; `benchmarks/canvas-world.mjs`, `budgets.json`; the
  suites `211/`, `213/`, `245/`, `387/`, `546/`, `857/`, `3529/`, `3530/` (READMEs, helpers, lane files) and
  `544/wat` (the assembler, read only).

**What the base does, which these tests don't credit.** `deep-logic` refuses a logic item's `parallel` by name
(`logic_refused`, `field: "parallel"`), and with it `bake`, `budget` and `web_plan` of such a piece; sandbox@1 lists
the trap kind `block_write`; an unknown `--planted` name or any other startup argument answers `bad_input` and exits
2, in `deep-logic` and in `deep-show run`; a `bake` ignores fields it doesn't know. Two items that read each other's
arrays step one after another, each reading what earlier steps left, and logic.budget holds each step's fuel to its
class's ceiling on each host. The registry's operators carry `thread_safe` and no `parallel`; `deep_kinds` has no
`logic_threads`. The spike, its record and its rule are in the base. Nothing runs a block.

## Run them

Node 24. Every file drives the debug `deep-logic`, and `ac5` and `ac7` the debug `deep-show`, from `DEEP_BIN_DIR`
when the proof run supplies it; else each file builds both before its tests,
`cargo build --locked --bin deep-logic --bin deep-show`, which compiles nothing when a build made with the lanes'
profile is fresh (the helpers default to `CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0`). The two timed files read a
release `deep-logic`, `cargo build --locked --release -p deep-logic --bin deep-logic`, and build it only on a
reference Mac at rest, after everything that holds on any machine has passed. `ac2` and `ac10` need headless Chrome
at `/Applications/Google Chrome.app/Contents/MacOS/Google Chrome`, or `CHROME_BIN`.

```sh
export CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0
node node_modules/vitest/vitest.mjs run --root tests/acceptance/212 ac1-form.test.ts --testTimeout=600000 --hookTimeout=600000
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/212/tsconfig.json
rm -rf tests/acceptance/212/node_modules    # the runner's cache under --root
```

One file at a time, each the same way. `lane.json` lists `ac2-fixture.test.ts` as slow on an estimate, eight
bakes of 600 steps of a 7M-fuel step in a debug build and one in Chrome: no run of it on the work exists. Under `--root` a file runs without the repository's own runner config, as
`benchmarks/canvas-world.mjs` runs the two timed ones. No file builds an assembler: `programs.json` holds each
program's bytes beside the SHA-256 of the text they were assembled from, and a program whose text no longer matches
stops its test `INVALID`. To assemble them again, build #544's assembler once and run the script:

```sh
CARGO_TARGET_DIR=target/acceptance-544-wat cargo build --locked --manifest-path tests/acceptance/544/wat/Cargo.toml
node tests/acceptance/212/assemble.mjs
```

No test sleeps: a timer only bounds a page that never answers. Each test carries its own limit (10 to 16 minutes;
the timed ones 40), each run of a binary its own (6 to 14 minutes), and every process a test starts is waited for or
stopped by its PID (Chrome by its own process group). Temporary folders (an evidence store root, a Chrome profile)
are made under the system temp folder and deleted. Gates, none of them a pass: a binary that can't be built or a
missing Chrome reads `BLOCKED`; a binary that doesn't answer in time, and a timing off a reference Mac at rest, read
`INCONCLUSIVE`; a program that doesn't match its bytes, or a fixture that couldn't show a block order, reads
`INVALID`; criterion 9's copy-on-write budget reads `BLOCKED` while the stored verdict is `one_instance` (below).

As readings at the base on this Mac (Mac17,10, 18 cores, one-minute loads of 12 to 34), each file fails within 2 s:
the base refuses `--verdict`, every planted name and `parallel` before any step runs (`BASE-FAILURE.txt`). No file's
time on the work is known. Against this job's throwaway stand-in for `deep-logic` (Node's engine behind the calls
below, kept outside the checkout and deleted), `ac2`'s four non-browser tests took 5 s and every other file under 2 s.

## The surface under test

The issue names fields, exports, two forms, a trap kind, a published table and planted programs, and almost no call.
**Every call, field, reply field, host knob and planted name below that the issue or the design doesn't give is this
job's invention**, the smallest the criteria need, extending #531's, #532's, #546's and #211's `deep-logic`, #387's
and #857's `deep-show run` and #412's deep_kinds; their READMEs' surfaces stand as written. Each knob is a host's or
a test's, never a document's field. The implementer builds exactly these, or a dispute goes to a blind redraft.

### The verdict, and how a test reaches the other one

- **`about`** (`deep-logic`) gains `"step_blocks": {"verdict", "form"}`: `verdict` is the verdict the build read from
  `spikes/245/record.json` when it was built (`one_instance` or `copy_on_write`), and `form` the form the app runs a
  step's blocks in, which is that verdict.
- **`--verdict <one_instance | copy_on_write>`**, a startup argument of `deep-logic` and of `deep-show run`, beside
  `--planted` and in either order: a test's knob. The process answers as a build made under that verdict does: its
  `about.step_blocks` names it as verdict and form, a bake runs that form, each budget class has that verdict's logic
  threads, deep_kinds publishes that verdict's table and logic.budget counts its critical path on those threads.
  Without it the verdict is the one the build read. Another value answers `bad_input` and exits 2, as an unknown
  planted name does. No document, check input or app setting reaches it, and `spikes/245/` is never edited.
- **Both forms are built**, whichever the verdict: criteria 2, 3 and 10 run each through `--verdict`. Checks
  (`budget`, `determinism`) and the web runner always run `one_instance`.

### A logic item's `parallel` (Logic: step blocks)

`parallel: {blocks, out: [{at, stride}], scratch: [{at, bytes}], fuel}`, every key given in these tests; `at` names
an immutable i32 global the program exports. The program exports `block(k: i64, b: i32)` and `join(k: i64)`. What the
tests hold a step to, each from the design's Semantics:

1. `step(k)` runs as any step does. S is the memory and mutable globals it left.
2. Each block b, 0 to `blocks` − 1, runs `block(k, b)` on S with every scratch region zeroed. It reads S wherever
   another block writes, its own scratch as it wrote it, and nothing of another block.
3. After a block, a byte of memory that differs from S outside slice b of each `out` region
   (`at + b × stride` to `at + (b + 1) × stride`) and outside the scratch regions traps `block_write`, naming the block
   and the lowest such address. The block's changes to mutable globals are dropped.
4. Each block counts its fuel from zero and traps `fuel` past `parallel.fuel`. When several blocks trap, the
   lowest-numbered is the one trap the step reports, in whatever order they ran.
5. With no trap, slice b of each `out` region is copied from block b into S, scratch and globals stay S's,
   `join(k)` runs, and the arrays are copied out. With a trap the item freezes as on any trap: its arrays keep the
   last good step's, its later rows read `failed`, and the piece's other items step on.

### What `budget.fuel` bounds: one rule

**An item declares `budget.fuel`, what `step` and `join` together may use in one step (`join` counts on from where
`step` stopped), and `parallel.fuel`, what each block may use, counted from zero. Check sums `budget.fuel` and
`blocks × parallel.fuel` and refuses an item whose sum passes 10,000,000, the most `budget.fuel` may be, naming the
item and the sum.** So `step`, `join` and every block together never pass 10,000,000, with no counter shared between
a block and anything else. Where each part comes from: `budget.fuel` is `step`'s today (Logic `logic@1`:
`budget: {fuel: per step = 1,000,000}`, "at most 10,000,000"; the base runs `step(k)` on it); `parallel.fuel` is "per
step block = 500,000", and "each block counts its own fuel from zero" (Fields, Scope); the sum is criterion 8's, "64
blocks of 500,000 fuel beside a step of 1,000,000, against budget.fuel's 10,000,000 … the sum, 33,000,000", which is
1,000,000 + 64 × 500,000 held to `budget.fuel`'s most; and "`step`, `join` and every block together stay within
`budget.fuel`, at most 10,000,000" (Fields) is read as within that most. No field is added.

**The one value this rule can't hold as written** is criterion 10's "budget.fuel 10,000,000" beside "2 blocks of
parallel.fuel 500,000": 10,000,000 + 2 × 500,000 is 11,000,000, which the rule refuses at check. Criterion 10's item
declares `budget.fuel: 9,000,000`, the most beside those two blocks, and every other value of the criterion stands
(2 blocks, `parallel.fuel` 500,000, 400,000 and 600,000 burnt, 600 steps, block 1 at the first step). The other
reading, `budget.fuel` as the whole step's bound with `step` and `join` on what the blocks' caps leave, holds
criterion 10 as written and loses criterion 8's "a step of 1,000,000" and its sum, which would read 32,000,000.

Under the rule the spike's fixture **as it stands can't be admitted**: its header declares `parallel.fuel:
2,000,000`, and 8 blocks of that pass 10,000,000 alone. Over the criterion's 600 steps its `step` and `join` burn
1,571,936 fuel together and its busiest block 606,966 (read in Node's engine on the base's rewritten bytes), so this
suite's copy declares `budget.fuel: 1,600,000` and `parallel.fuel: 700,000`, 7,200,000 together.

`logic.budget`'s `fuel_share` compares a step's whole fuel with the item's sum, `budget.fuel + blocks ×
parallel.fuel`; every call here passes `fuel_share: 1`, which no step can pass.

### `deep-logic`: what this suite adds

| Call or field | Meaning |
|---|---|
| `bake` gains `"threads"?: 1 to 64` | the logic threads this bake runs on, in place of the piece's class's under the verdict. In `copy_on_write` a step's blocks are dealt to them round-robin in the order they are started; in `one_instance` a step's blocks always run one after another, and the threads only take items stepping at one time |
| `bake` gains `"block_order"?: "ascending" \| "descending" \| {"shuffle": u32}` | the order a step's blocks are started in: 0 up (the default), `blocks` − 1 down, or an order drawn for each step from the seed and the step, each block once |
| `bake` gains `"item_order"?: "forward" \| "reverse" \| "concurrent"` | how items due at one time are stepped: one after another in the piece's order (the default), one after another in the reverse order, or at once, dealt to the logic threads round-robin in the piece's order |
| a bake's `host` | `{"verdict", "form", "threads", "block_order", "item_order"}`: what the bake ran under, the knobs as given or their defaults |
| step records' `items[id].thread` | the logic thread the item's step ran on, from 0; 0 for every item under `forward` and `reverse` |
| step records' `items[id].fuel` | for an item with `parallel`, the step's whole fuel: `step`, every block and `join` |
| step records' `items[id].blocks` | each block's fuel, by block number (the bake keeps each block's fuel) |
| step records' `items[id].order` | the block numbers in the order the step started them |
| step records' `items[id].wall_ns`, `merge_ns`, `merge_bytes`, `map_ns` | readings, never part of a run: the wall time from the start of `step` to the end of `join`; the CPU time copying the blocks' slices into memory; the bytes of slices copied (each `out` region's `blocks × stride`); and, under `copy_on_write`, the time mapping the step's state for each block and taking its page faults, summed over the blocks (0 under `one_instance`, which maps nothing) |
| an item without `parallel` | carries none of `blocks`, `order`, `wall_ns`, `merge_ns`, `merge_bytes`, `map_ns`, and is charged the fuel it was |
| `traps[]` of kind `block_write` | #531's trap plus `block` and, in `offset`, the address in memory of the first byte the block wrote outside its slices and scratch; `function` is null, since the write is found after the block ran |
| `traps[]` of kind `fuel` in a block | #531's trap, its `function` and `offset` where the block stopped, plus `block`; a trap in `step` or `join` has `block: null` |
| a `check` refusal of the sum | `{"ok": false, "code": "logic_refused", "item", "refusals": [{…, "sum": n, "most": 10000000}]}` |
| `budget` (logic.budget) | counts, for each host in `on`, a step's fuel as that host holds it: on `app` its critical path, the step's whole fuel less its blocks' plus the busiest thread's blocks when block b goes to thread b mod the class's logic threads; on `web` its whole fuel. A `ceiling` failure's `fuel` is that count. The `frame` rule on `app` sums the same counts. `report.items[id]` gains `"counted": {<host>: fuel}`, the busiest step's count on each host |
| `web_plan` and the web runner | carry `parallel`. The web runner runs a step's blocks one after another on its one thread, in ascending order; its step records hold `fuel`, `blocks` and `order` as the app's do, and its traps `block` |

### `deep-show run`: what this suite adds

- **deep_kinds `logic_threads`**: `{"call": "deep_kinds", "op": "logic_threads"}` takes no other field and answers
  `{"logic_threads": {<budget class>: threads}, "verdict"}`: under `copy_on_write` figure 1, work product 2,
  showpiece 4 and export 4; under `one_instance` 1 for every class it lists. The reply may carry the fields every
  deep_kinds reply carries.
- **The registry** (`{"call": "registry"}`, #387's): each entry of `operators` gains `"parallel": "none" |
  "fixed_blocks"` and, with `fixed_blocks`, `"blocks"`, the block count its canvas module registers.
- **A first-party CPU operator declared `fixed_blocks` with 16 blocks**, in the shipped `full` build, which one is
  the implementer's choice. Its canvas module registers a fixture named `fixed-blocks` (`{"call": "fixtures"}`) in
  which the operator has a node that runs, over at least 16 elements, with a float reduction whose bits change with
  the order its blocks' sums are added in.
- **`eval`** (#387's, with #857's `threads`): each node of a `fixed_blocks` operator that ran gains `"blocks": [[first,
  count], …]`, each block's range of the node's elements in block order: 16 ranges, each after the one before, the
  same on any worker threads. `result` is the node's output hash. The scenario's `threads` are the worker threads.

### Planted wrong programs

Each is one criterion's wrong program, reachable only through its name, and changes nothing else; the judge that
passes the work must fail on it. `deep-logic --planted <name>`, or `deep-show run --planted <name>`.

| Name | Criterion | The wrong program |
|---|---|---|
| `form_disagrees_with_verdict` (`deep-logic`) | 1 | the build's form is the other one: `about.step_blocks.form` reads `copy_on_write` when the verdict the build read is `one_instance`, and the reverse; `verdict` reads what the build read |
| `blocks_run_without_restore` (`deep-logic`) | 2 | the one-instance stepper runs each block on the memory and globals the block run before it left: scratch is zeroed before the first block run and never again, no slice, scratch or global is put back to S between blocks or after the last, and its write check compares a block's pages with memory as that block found it, so nothing traps. Copy-on-write is the work's |
| `cow_blocks_share_scratch` (`deep-logic`) | 2 | under copy-on-write, blocks 0 and 1 of each step run on one mapping of the scratch regions' pages: block 0 runs first, and block 1 starts on the scratch as block 0 left it, not zeroed. One instance is the work's |
| `block_count_from_threads` (`deep-logic`) | 4 | the stepper runs `block(k, b)` for b from 0 to the bake's logic threads − 1, which stand for the machine's cores, in place of the document's `blocks`, and merges and records those blocks only |
| `logic_threads_publish_core_count` (`deep-show run`) | 5 | `logic_threads` answers the machine's core count (`std::thread::available_parallelism`) for every class, under either verdict |
| `second_item_reads_same_step` (`deep-logic`) | 6 | an item stepped after another at one time reads that item's arrays as this step left them, not as earlier steps did |
| `fixed_blocks_sum_in_finish_order` (`deep-show run`) | 7 | a `fixed_blocks` operator's reduction adds each block's floats to its total as the block finishes, and on more than one worker thread the scheduler finishes a node's blocks last block first; on one thread it is the shipped program |
| `check_caps_each_block_alone` (`deep-logic`) | 8 | check holds `budget.fuel` alone and `parallel.fuel` alone to 10,000,000 and never their sum |
| `blocks_share_fuel_counter` (`deep-logic`) | 10 | the one-instance stepper counts a step's blocks on one counter against `parallel.fuel`: each block starts with the fuel the blocks run before it left. Copy-on-write is the work's |

## Programs

`programs.ts` holds each program's text; `programs.json` its bytes. None reads its read region.

- **`steer`** (`fixtures/steer.wat`): the spike's 8,000-agent fixture, `spikes/245/steer.wat`, with three changes and
  its comments left out. `init` takes the seed logic@1 gives it. Each agent's block reads its scratch cell before
  writing it and adds the value read to the agent's velocity: a zeroed scratch adds 0, as the spike's does, and a
  scratch another block left adds that block's near counts, so a stepper that restores nothing, or shares a scratch
  page, writes other bytes. The spike's blocks write the same out bytes whatever their order, even under such a
  stepper, which no order comparison could tell from the work. And its fuel is declared under the rule above. As an
  item: `writes: {pos: vec2 × 8000}` at `writes_at` (the first out region), `parallel {blocks: 8, out: [{npos_at,
  16000}, {nvel_at, 16000}], scratch: [{scratch_at, 8192}], fuel: 700000}`, `budget.fuel: 1600000`, class showpiece.
- **`weave`**: 8 blocks, one out region of 8 slices of 64 bytes at `out_at`, 256 bytes of scratch at `scratch_at`, a
  4-word tail after the slices; `writes: {cells: i32 × 128, tail: i32 × 4}`. `step` writes a pattern of k into every
  slice, a word of k into the scratch and a mutable global. Each block reads the first word of both neighbours'
  slices, its scratch's first word and the global, changes the global and its scratch, and writes 16 words mixing
  what it read into its slice. `join` writes the tail: a sum over every slice, the global, the scratch's first word
  and a word `step` left. So its arrays show whether a block read S or another block's writes, a zeroed scratch,
  globals dropped, scratch dropped and slices merged before `join`. `weave_neighbour` also has block 3 flip two
  bytes of block 4's slice at step 5, the higher address first; `weave_heap` has block 6 take 16 bytes from a bump
  allocator at step 3, whose pointer is the word at `heap_at` (65,536), page 1; `weave_two` has block 2 flip a byte
  of block 3's slice and block 5 a byte of the tail at step 4.
- **`burn_heavy`**, **`burn_400`**, **`burn_600`**, **`fill_1mb`**: `step`, each block and `join` turn a loop a
  fixed number of times, 14 fuel a turn; `writes: {work: i32 × 2}`. `burn_heavy`: a step of 800,005 fuel, blocks of
  799,997 and a join of 100,005. `burn_400`: blocks of 400,003. `burn_600`: blocks of 399,998, and from step 2 block
  1 asks for 600,002. `fill_1mb`: each of 8 blocks fills its slice of 125,000 bytes. The fuels are the base's own
  counts of the same instructions, read on the base's rewritten bytes.
- **`ping`**, **`pong`**: no blocks. Each writes `x: i32 × 4`, three times the other's `x` plus the step, the index
  and its own constant.

## The bytes a step must leave

The implementation is never the source. `runBlockByBlockInNode` runs each program as written, never rewritten, in
Node's own WebAssembly engine, by the five rules above: `step`, then each block on a copy of the state `step` left
with its scratch zeroed, then the slices merged and `join`. The fixture's out regions after 600 steps, `weave`'s
arrays at every step and its last good step's before a trap are compared with it. `runWithNothingRestoredInNode`
runs the blocks on one memory in a given order; the fixture's test stops `INVALID` unless that gives other bytes in
ascending and in descending order, and other bytes than block by block. `ping` and `pong` are checked against plain
arithmetic.

## Criteria to tests

IDs are `scripts/budget-window.mjs`'s `criterionId`, computed from the issue's body. Each test's title starts
`AC<n> #212.<id>`.

| ID | Tests | What they hold | Wrong programs they fail |
|---|---|---|---|
| 1 `#212.2e74d234` | `ac1-form` (2) | `about.step_blocks`' verdict and form are the verdict `record.json` stores, which is the one `rule.mjs` gives from its numbers; under `--verdict` both read that verdict; the folder is in the unit lane's alone block and none of it is run by hand. Planted: the judge fails, its first finding naming the verdict and the form | `form_disagrees_with_verdict`; the base (no form); a build whose form is hard-coded, once the record's verdict changes |
| 2 `#212.8e179ad7` | `ac2-fixture` (5) | One instance on 1 thread, on 4, descending and shuffled; copy-on-write on 1 thread, on 4, descending and shuffled; the web runner in headless Chrome: each bake says what it ran under, every step's record holds 8 blocks' fuel and the order asked, nothing traps, and every step hash over 600 steps and every deep hash (a checkpoint every 60 steps) equals one instance's on 1 thread, whose out regions after step 599 are the bytes Node leaves block by block. `blocks_run_without_restore`: ascending against shuffled fails, naming the step and the first byte of memory that differs. `cow_blocks_share_scratch`: against one instance fails, naming the byte and block 1's slice | both planted names; a stepper that runs no block or fewer; slices merged from the wrong block; a form or an order that changes a bit |
| 3 `#212.49e5a098` | `ac3-stray-writes` (3) | In both forms: `weave_neighbour` gives one trap, `block_write`, step 5, block 3, offset 4,358; `weave_heap` one, step 3, block 6, offset 65,536, in the allocator's page; `weave_two` one, step 4, block 2, offset 4,290, with blocks ascending and descending. In each, `weave`'s arrays are Node's block by block up to the last good step and keep them after, its rows read `failed` from the trap's step, and the other item steps and writes new values at every step | see Wrong programs for criteria 3 and 9 |
| 4 `#212.c9042d2e` | `ac4-block-count` (2) | In both forms, on 1 thread and on 4: 8 blocks' fuel in every step's record, `weave`'s arrays Node's block by block at every step, and the same step and deep hashes. `block_count_from_threads`: another deep hash after step 0, and the comparison fails naming step 0 | `block_count_from_threads`; blocks that read each other's writes, see a dirty scratch or keep a global |
| 5 `#212.2d7c9aa4` | `ac5-budget-threads` (3) | `burn_heavy` at 240 Hz in a showpiece: every step's record holds 7,299,986 fuel and 8 blocks of 799,997. Under `--verdict copy_on_write`: on [app] PASS with no failure, the ceiling 3,000,000 and 2,500,004 counted; on [app, web] FAIL, one ceiling failure a step naming the item, the step, the host web, the web ceiling and 7,299,986, none naming app. Under `--verdict one_instance` on [app]: FAIL, each step's 7,299,986 against 3,000,000. `logic_threads` under each `--verdict`, and with none under the stored one: 1, 2, 4, 4, or 1 for all. Planted table: the machine's cores for each class, and the judge fails naming the class | `logic_threads_publish_core_count`; a budget that counts whole fuel in the app, or a critical path on the web; a critical path on threads the class doesn't have |
| 6 `#212.a2b12840` | `ac6-items` (2) | `ping` and `pong`, 120 steps, forward, reverse and concurrent on 2 threads: each bake says what it ran under, both arrays equal plain arithmetic at every step, every step and deep hash equals forward's, and concurrent's items run on threads 0 and 1. Planted: forward against reverse fails, naming the array `ping.x` and step 0 | `second_item_reads_same_step`; the base (no knob honoured) |
| 7 `#212.7cd7099a` | `ac7-operators` (2) | Each first-party operator the registry lists as `fixed_blocks` with 16 blocks, one at least: its module's fixture `fixed-blocks` is presented and evaluated on 1 and on 8 worker threads, its nodes run in 16 ranges of elements and give one output hash on both. Planted on 8 threads against the shipped program on 1: the judge fails, naming the operator | `fixed_blocks_sum_in_finish_order`; a block count taken from the pool; a reduction in thread order |
| 8 `#212.a2c4377c` | `ac8-fuel-sum` (2) | `budget.fuel` 1,000,000 with 64 blocks of 500,000 is refused, naming the item and a refusal's `sum` 33,000,000 against `most` 10,000,000; 19 blocks, 10,500,000, likewise; 18 blocks, 10,000,000, are admitted. Planted: check admits the 64 blocks and the judge fails, naming the item | `check_caps_each_block_alone`; the base (a refusal with no sum); a check that refuses at the bound |
| 9 `#212.bc3751ef` | `ac9-merge` (1), `ac9-copy-on-write` (1) | Below | see Wrong programs for criteria 3 and 9 |
| 10 `#212.1a73f422` | `ac10-block-fuel` (4) | `burn_400`, `budget.fuel` 9,000,000 and 2 blocks of `parallel.fuel` 500,000: 600 steps in each form and in headless Chrome with no trap, each step's blocks at 400,003 fuel. `burn_600`: each of the three gives one trap, `fuel`, step 2, block 1, with one function and offset between them. Planted: the judge fails, naming block 1 at step 0 | `blocks_share_fuel_counter`; a block capped by `budget.fuel`; a trap that names no block or another place on one host |

**Criterion 9**, two timed files of one test each, as `benchmarks/canvas-world.mjs` runs a budget's file:

- `ac9-merge.test.ts`. On any machine: under each verdict every step of `fill_1mb` reads `merge_bytes` 1,000,000
  and a `merge_ns` above 0; an item without `parallel` (`burn_400` with none declared) is charged 157 fuel a step,
  its instructions' count, and its records carry none of the fields step blocks add. Then the budget task
  `logic-step-blocks` (below). Then, on a reference Mac at rest only: a release build, a warm-up and five readings
  for each verdict, each the median `merge_ns` of steps 10 to 199, judged against 0.1 ms by `judgeLimit` with the
  load at each reading's start and end: FAIL fails, anything but PASS fails as `INCONCLUSIVE` with its readings.
- `ac9-copy-on-write.test.ts`. The budget task `logic-step-blocks-copy-on-write`. On any machine: a copy-on-write
  step of the fixture on 4 threads reads a `wall_ns` and a `map_ns` above 0, a one-instance step a `wall_ns` above 0
  and `map_ns` 0. Then the stored verdict: **while it is `one_instance` the test fails `BLOCKED`**, since the app
  runs no copy-on-write step and the budget has no step to hold; nothing unrun reads as a pass, and the one unblock
  is a spike record that stores `copy_on_write`. Under a stored `copy_on_write`, on a reference Mac at rest: five
  readings, each the median `wall_ns` of the copy-on-write step on 4 threads over the one-instance step's (steps 60
  to 299), against 0.5, and the median `map_ns` against 0.3 ms.

### Wrong programs for criteria 3 and 9, which plant none

| Clause | The work with one fault | The test that fails, and what its message names |
|---|---|---|
| 3: a neighbour's slice | a write check that holds a block to the whole of its out regions, any slice | `ac3` first test: "the bake's traps are [], not one block_write naming block 3 and offset 4358 at step 5" |
| 3: the first offset | a write check that names the first byte the block wrote, not the lowest | the same test: its traps name offset 4361 |
| 3: the last good step's arrays | a trapping step whose slices are merged before the trap is raised | the same test: "weave.cells[…] is …, and the program run block by block in Node's own engine leaves …" at step 5 |
| 3: the rest plays on | a block's trap that stops every item | the same test: "the piece's other item didn't step" at step 5 |
| 3: the shared heap | a write check that compares only the pages its out regions and scratch lie in | `ac3` second test: its traps are [], not block 6 and offset 65536 |
| 3: blocks 2 and 5 | a stepper that reports the first trap it reaches | `ac3` third test, blocks descending: its traps name block 5 and offset 4609, not block 2 |
| 9: at most half, under 0.3 ms | the app under a stored `copy_on_write` running the spike's form as it measured, 0.82 times the one-instance step with 3.4 ms of mapping and faults | `ac9-copy-on-write` on a reference Mac at rest: "step_times_one_instance: […], …" and "mapping_and_faults_ms: […]" |
| 9: merging 1 MB | a merge that copies each out region whole for every block | `ac9-merge`: "a step merges 8000000 bytes of slices, not 1000000", and its time on a reference Mac at rest |
| 9: no work without `parallel` | a module that takes a step's wall time and keeps a block list for every item | `ac9-merge`: "the item without parallel, step 0: its record carries blocks, order, wall_ns, which only an item with parallel has" |

## Readings where the issue leaves a choice

- **"Fails the local preflight"** (criterion 1): the local preflight's unit lane runs this folder (its `lane.json`
  puts it in the alone block), so a build whose `about` names another form than the record's verdict fails it there,
  by `ac1-form`'s first test. No script or lane is added. The planted build is the criterion's.
- **"On 1 thread, on 4 threads"** is the bake's `threads`. One instance runs a step's blocks one after another on
  any threads, so its descending and shuffled runs are on 1; copy-on-write's are on 4. **"A seeded shuffled order"**
  is `block_order: {shuffle: 212002}`; the test reads each step's `order` and needs every block once and at least
  one step out of ascending order. **"Identical step hashes and deep hashes over 600 steps"**: every step's hash and
  every checkpoint's deep hash, a checkpoint every 60 steps. **"Naming the step and the first byte"**: the first step
  whose step hash or deep hash differs, and the lowest address in the out regions, else in the scratch region, whose
  byte differs, read by `peek` after two steps of each order: two, so that a shuffle that starts in ascending order
  still shows. **"Naming the block and the byte"**: that byte and the block whose slice holds it, after one step,
  before the agents of other blocks have read what the dirty scratch changed.
- **"In the web player"** is the logic module's web runner in headless Chrome on `web_plan`'s request, as #532's,
  #211's and #3530's suites read it. The page drops each step's arrays before it posts its reply: 600 steps of 8,000
  positions aren't read from there, and the hashes cover them.
- **"The first offset"** (criterion 3) is the lowest address the block changed outside its slices and scratch, as a
  comparison of pages with S finds it; `weave_neighbour` writes the higher address first. A write of the byte S
  holds isn't found, so each stray write flips a byte. **"The allocator's page"** is the page of the allocator's
  pointer, `heap_at`'s; the trap names its first byte, 65,536. **"In both forms"** is each `--verdict`; the two
  blocks are also run descending, where block 5 is reached first.
- **"The machine's cores"** (criterion 4): a test can't change the machine, so the planted stepper takes its count
  from the bake's logic threads, which a host sets from its cores under `copy_on_write`.
- **"In the showpiece class in the app on 4 threads"** (criterion 5) is `--verdict copy_on_write`, under which a
  showpiece has 4 logic threads; under the stored `one_instance` the same piece fails in the app, which the test
  also holds. **"The 3M ceiling"**: the item steps at 240 Hz, where the showpiece's app ceiling by #546's formula and
  the base's `metering.json` (0.25 ns a fuel unit) is exactly 3,000,000; at 60 Hz it is 12,000,000 and the web's
  7,672,634, past the 7.3M step, so the criterion's sentence would be false there. **"7.3M against 1.5M" is the one
  value of criterion 5 not held as written**: the web's ceiling at 240 Hz is 1,918,158 at the measured 0.391 ns, and
  the test holds the failure to the formula's value, not to 1,500,000. The fuels are 800,005, 799,997 and 100,005,
  each within 1,000 of the criterion's.
- **Criterion 5's classes**: the table may list more classes than the four the issue names; under `one_instance`
  every one it lists reads 1. On a machine of one core the planted table equals the `one_instance` one, and the
  test fails there.
- **"Run concurrently"** (criterion 6) is `item_order: concurrent` on 2 logic threads, under the stored verdict.
  **"Naming the array and the step"**: the first step, then the first array in the piece's order, whose values
  differ between the forward and the reverse bake.
- **"A first-party CPU operator"** (criterion 7): any operator of a canvas module of the shipped `full` build, or
  the core's; the test takes every one the registry lists with 16 blocks and needs one. **"The same output hash"**
  is the node's `result`. **"Naming the operator"**: the judge's finding names `<module>.<operator>`.
- **"Refused at check, naming the item and the sum"** (criterion 8): the refusal's `item` and a refusal's `sum`.
- **Criterion 9's "compared with the merge base"** is the budget window's run of the two tasks; the tests run no git.
  **"1 MB of slices"** is 1,000,000 bytes, 8 slices of 125,000. **"Gains no work per step"** is the fields a record
  doesn't carry and the fuel it is charged, beside the task's merge-base comparison.
- **"Traps fuel at the same function and offset"** (criterion 10): the three hosts' traps are compared with each
  other. The heavy block is block 1 at step 2, so the block and the step it names are neither the first.

## Not tested

- The Oracle line's upstream tests for 3 of 10 criteria: the list is outside this job's inputs, so no oracle lane
  is here, and that lane stays `BLOCKED` with its one ask (#136).
- That `copy_on_write` maps anything: a module that runs one instance under that name gives every bit these tests
  compare. Only `map_ns` above 0 and the timed budget tell them apart.
- The field ranges (`blocks` 2 to 64, 8 `out` regions, 4 scratch regions), `parallel.fuel`'s default, a program
  with no `join`, an `out` region that passes memory or overlaps another region, and a `parallel` whose program
  lacks `block`.
- That `join` counts on from where `step` stopped; a trap in `join`; a `stack` trap in a block.
- `logic.determinism`, checkpoints restored, seeks, saves and rollbacks of an item with `parallel`; the stored
  bake's own record of each block's fuel beyond a step record's `blocks`.
- Items run concurrently under `--verdict copy_on_write`, or more than two; the planted scheduler under `concurrent`.
- Which worker thread ran an operator's block, and a `fixed_blocks` operator of a pack.
- deep_kinds' table for core view and data view, which the issue doesn't give; a pipelined item with `parallel`;
  logic.budget's timed run in the web player (#1044), so `[app, web]` with no failure isn't asserted.
- Linux, and every browser but headless Chrome.

## What the implementer adds outside this folder

- `crates/deep-logic/src/main.rs` and `planted.rs`: `--verdict`, and the seven `deep-logic` planted names.
  `crates/deep-show`: `run --verdict`, and `logic_threads_publish_core_count` and
  `fixed_blocks_sum_in_finish_order`.
- A fixture named `fixed-blocks` in the canvas module of each first-party operator declared `fixed_blocks`.
- `benchmarks/budgets.json`, two tasks, each with `"margin": 0.5`, `"limits": {}`, an `initialReason` naming `#212`
  and `"criteria": ["#212.bc3751ef"]`:
  `{"id": "logic-step-blocks", "command": ["node", "benchmarks/canvas-world.mjs", "tests/acceptance/212/ac9-merge.test.ts"], "targets": {"merge_1mb_ms": 0.1, "idle_work": 0}}`
  and
  `{"id": "logic-step-blocks-copy-on-write", "command": ["node", "benchmarks/canvas-world.mjs", "tests/acceptance/212/ac9-copy-on-write.test.ts"], "targets": {"step_times_one_instance": 0.5, "mapping_and_faults_ms": 0.3}}`.
- `benchmarks/canvas-world.mjs`: its `TESTS` gain `'tests/acceptance/212/ac9-merge.test.ts': '#212.bc3751ef'` and
  `'tests/acceptance/212/ac9-copy-on-write.test.ts': '#212.bc3751ef'`.
- Nothing in `scripts/lanes-lists.mjs`: `lane.json` is here already. Nothing in a `Cargo.toml`: the suite holds no
  Rust test. Nothing under `spikes/245/`.

## What this job ran, and what it didn't

- Ran, each through the throttle, one file at a time: every test file once at the base, and `ac2-fixture.test.ts`
  again after the steps of its two planted tests changed (`BASE-FAILURE.txt`); the type check; and one build
  beside the base's `deep-logic` and `deep-show`, #544's assembler, into `target/acceptance-544-wat/`.
- Ran, to see that the tests can pass and can fail: a throwaway stand-in for the two binaries, kept outside the
  checkout and deleted, which answered this README's calls with Node's engine on the base's rewritten bytes and
  held the seven `deep-logic` planted names. Against it every test passed but the three that start the web runner
  with `parallel` (`web_plan` there was the base's, which refuses it) and the two timed ones, which stopped at the
  budget tasks the implementer adds. It proves the judges and the programs agree with each other, nothing about a
  real module.
- Ran: the helpers' headless Chrome page on an item without `parallel`, whose step and deep hashes equalled the
  app's.
- Not run: any test on the work; the web runner with `parallel`; a release build and every timing (this Mac was at
  a load above its cores, and no release build was allowed); `ac9-copy-on-write` past its `BLOCKED`; Linux.

## What the base does

`BASE-FAILURE.txt` has each file's run at the base, the checkout written as `<checkout>`. All 27 tests fail there,
each at an assertion of this suite: `deep-logic` and `deep-show run` exit 2 with `bad_input` on `--verdict` and on
every planted name; `about` names no form; `web_plan` and `check` refuse `parallel` with no sum; a bake of the two
items names nothing it ran under; the registry lists no `fixed_blocks` operator; and no budget task names the
criterion.
