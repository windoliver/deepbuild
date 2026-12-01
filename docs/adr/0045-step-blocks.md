# 0045: Step blocks

Status: accepted (#212).

## What `budget.fuel` bounds

`crates/deep-logic/src/world/step_blocks.rs`, `of` and `Parallel::sum`. `budget.fuel` stays what a step's `step` call runs on, and `join` runs on what `step` left. Each block runs on `parallel.fuel`, counted from zero. Check refuses an item whose `budget.fuel + blocks × parallel.fuel` passes 10,000,000. Issue #212's eighth criterion gives that sum (a step of 1,000,000 beside 64 blocks of 500,000 is 33,000,000). Its tenth criterion names an item with `budget.fuel` 10,000,000 beside two blocks, which this rule refuses; its suite declares 9,000,000. The other reading, `budget.fuel` as the whole step's bound, would hold the tenth criterion and lose the eighth's sum.

## The build reads the stored verdict

`crates/deep-logic/build.rs`. The build reads the `verdict` member `spikes/245/record.json` stores and fails when the record stores none or two. It doesn't run `spikes/245/rule.mjs`: a cargo build has no Node, and #245's suite holds the stored verdict to the rule. `step_blocks::answer_as` lets `--verdict` start a process as a build made under the other verdict; it is a test's knob and no document or setting reaches it.

## S is kept by the pages a step marks

`crates/deep-logic/src/world/step_blocks/run.rs`, `State`. An item with `parallel` keeps a copy of its memory as `step(k)` left it, S, brought up to date before each step's blocks from the pages marked since the last one (`Live::mark`), so keeping it costs the pages written and not the memory's size. A rollback writes pages back without `Live::mark`, so it calls `Stepping::forget` and the next step copies the whole memory. An item without `parallel` holds no `State`. The web runner (`crates/deep-logic/web/logic.mjs`, `runBlocks`) copies its memory whole before each step's blocks.

## One instance

`one_instance` in the same file. Each block runs on the item's own instance with its scratch zeroed. After it, its slices are kept aside and its slices, scratch and mutable globals are put back from S. A block that trapped or wrote outside its slices has every page it wrote put back, so a lower-numbered block run after it still runs on S and the lowest-numbered trapping block is the one reported in any order.

## Copy-on-write

`copy_on_write` and `mapped_block` in the same file, and `step_blocks/mapped.rs`, `File`. S lives in an unlinked file in the temp folder, mapped shared; macOS refuses a private mapping of a POSIX shared-memory object (#245). Each logic thread has an instance of the item's program (`deep_sandbox_wasmtime::Program::lent`), and before each block a private mapping of the file is laid over that instance's memory with `MAP_FIXED`, which wasmtime allocated as an anonymous mapping of the same size and unmaps whole when the instance drops. The engine is built without `memory-init-cow` and without the pooling allocator, which this relies on. `map_ns` is that mapping and a touch of each page the block owns.

## Runners on other threads

`crates/deep-sandbox-wasmtime/src/lib.rs`, `Lent` and `Runner::each`. A `Runner` holds its store behind an `Rc`, so it isn't `Send`. `Lent` wraps a runner `Program::lent` just made, whose `Rc` has one owner, and is `Send`. `Runner::each` runs jobs on scoped threads only when every runner's store has one owner, and in turn otherwise, so the planted runner that shares a store never crosses a thread.

## Which host a world steps under

`step_blocks::host_as` and `host`. The knobs a bake gives (`threads`, `block_order`, `item_order`) are held for the thread that handles the call, as `pages::configure` holds the page store's, and every other `deep-logic` call sets the checks' host: one instance, one thread, ascending, forward. A process that sets none, the app, steps under the verdict's form and its class's logic threads.

## A step is split at its call

`crates/deep-logic/src/world/world_impl.rs`, `step_reads` and `step_writes`; `step_blocks/stepping.rs`, `step_group`. Items due at one time may step on separate logic threads, so a step's reads are laid out first, its calls (`step`, its blocks, `join`) run, and its writes are taken after, in the piece's order. In turn, the three follow each other for one item as before.

## An operator's fixed blocks

`crates/deep-canvas/src/registry/operators.rs`, `Operator::fixed_blocks` and `block_ranges`; `crates/deep-canvas/src/schedule/view/fixed_blocks.rs`, `View::fixed_blocks`. The block count is the operator's, registered by its canvas module. The view runs the body's blocks on the host's pool and joins rows in block order; `FixedBlocks::sum` adds rows in that order. The element count a node split reaches its `eval` row through the member of an operator's call that a step uses for what it noted, which a node that isn't a step leaves empty. `crates/deep-canvas-graph/src/lib.rs`, `lay_tiled`: a treemap's outer tiles' weights are made in blocks and their total summed in block order, the order `squarify` summed them in, so no layout changes.

## Moved for the size ceilings

`Registrar::operator` moved from `registry/mod.rs` to `registry/operators.rs`, `NodeReport` from `schedule/mod.rs` to `schedule/report.rs`, and `cpu` from `crates/deep-logic/src/lib.rs` to `golden.rs`, each unchanged, so the files they left stay within their ceilings.
