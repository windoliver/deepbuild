# 0045: Step blocks

Status: accepted (#212); worker buffers replace copy-on-write (#3975); the rewrite checks a block's writes (#3976); the logic threads are kept between steps and take the next free block (#5711); a live document steps under its own class (#5727).

## What `budget.fuel` bounds

`crates/deep-logic/src/world/step_blocks.rs`, `of` and `Parallel::sum`. `budget.fuel` stays what a step's `step` call runs on, and `join` runs on what `step` left. Each block runs on `parallel.fuel`, counted from zero. Check refuses an item whose `budget.fuel + blocks × parallel.fuel` passes 10,000,000. Issue #212's eighth criterion gives that sum (a step of 1,000,000 beside 64 blocks of 500,000 is 33,000,000). Its tenth criterion names an item with `budget.fuel` 10,000,000 beside two blocks, which this rule refuses; its suite declares 9,000,000. The other reading, `budget.fuel` as the whole step's bound, would hold the tenth criterion and lose the eighth's sum.

## The build reads the stored verdict

`crates/deep-logic/build.rs`. The build reads the `verdict` member `benchmarks/step-blocks.json` stores and fails when the record stores none or two. It doesn't run `benchmarks/step-blocks.mjs`'s `verdict`: a cargo build has no Node, and #3975's suite holds the stored verdict to the rule. `step_blocks::answer_as` lets `--verdict` start a process as a build made under the other verdict; it is a test's knob and no document or setting reaches it. Since #5711 the record stores `worker_buffers`: read at rest on a Mac17,10, a step of the 8,000-agent fixture took 0.265 ms at p50 and 0.272 ms at p95 on 4 threads against 0.628 and 0.660 ms in one instance, with 0.056 ms of sync at p95. So the app steps an item with `parallel` in worker buffers on 2, 4 and 4 logic threads for work product, showpiece and export, and in one instance for the classes that get one thread, figure among them.

## S is kept by the pages a step marks

`crates/deep-logic/src/world/step_blocks/run.rs`, `State`. In one instance, an item with `parallel` keeps a copy of its memory as `step(k)` left it, S, brought up to date before each step's blocks from the pages marked since the last one (`Live::mark`), so keeping it costs the pages written and not the memory's size. A rollback writes pages back without `Live::mark`, so it calls `Stepping::forget` and the next step copies the whole memory. An item without `parallel` holds no `State`. The web runner (`crates/deep-logic/web/logic.mjs`, `runBlocks`) copies its memory whole before each step's blocks.

## One instance

`one_instance` in the same file. Each block runs on the item's own instance with its scratch zeroed. After it, its slices are kept aside and its slices, scratch and mutable globals are put back from S. A block that trapped or wrote outside its slices has every page it wrote put back, so a lower-numbered block run after it still runs on S and the lowest-numbered trapping block is the one reported in any order.

## Worker buffers

`worker_buffers` and `sync` in the same file. Each logic thread keeps a `Worker`: an instance of the item's program (`deep_sandbox_wasmtime::Program::lent`) and the pages its memory is stale by. Every page `Live::mark` marks between steps, the `pages` bitmap's from `step(k)` included, joins each worker's stale set, so before its blocks a worker copies only those pages from the item's memory, which is S, and its mutable globals; a new worker or one after `Stepping::forget` copies the whole memory. A block's own writes are put back from the item's memory as in one instance, so they never make a worker stale. The merge, the join and the services then mark pages again; the step's `step(k)` pages that a worker has already copied, and the merge and the join didn't write again, are kept out of its next stale set. `sync_ns` is the time copying, summed over the workers, and `synced_pages` the pages each copied. Nothing is mapped or protected. Copy-on-write (#245, #212), a private mapping of a shared memory file laid over each block's instance, cost 0.6 to 3.4 ms a step in page faults and was removed.

Each worker, once synced, takes the next block in the step's order that none has taken, until none is left (#5711). Dealt ahead, two blocks to a thread, a step waited for the slowest thread's two: on a Mac17,10 the last thread woken can land on a Performance core, where a block takes about half as long again as on a Super core, for tens of steps in a row. Which worker runs a block shows in no bit of the result. It could show in a step that traps, whose record holds the blocks that ran, so every block runs and `drop_past_stops` then drops those that round-robin dealing would not have started: on each thread, the blocks past the lowest-numbered one that stopped. The record is the one it was, and `critical_path` still counts the blocks dealt round-robin.

## The rewrite checks a block's writes

`crates/deep-canvas-sandbox/src/rewrite.rs`, `bounds` and `reachable`, and `bound` in `run.rs`. In a logic program that exports `block`, each store, `memory.fill` and `memory.copy` in a function `block` reaches by `call`, or in any function once one of them has a `call_indirect`, first calls `bounds` with the span it is about to write. `bounds` passes a span that lies inside one of twelve from-to ranges, eight `out` slices and four scratch regions, and otherwise stores the span's first byte outside every range in `sandbox.write_at` and the store traps `block_write` before it writes. Before each `block(k, b)` call the logic module sets the ranges to block b's own and after it to all of memory, so `step`, `join` and the item's other exports, which share these functions, pass everything. The ranges are globals rather than constants because one rewritten program serves every block. A partly stray span names the end of the range it starts in, so the offset is the first byte the write would put outside, in wasmtime and in a browser alike. The checks charge no fuel, so a block's fuel is what it was. The page diff after a block (`first_stray`) stays only for a program rewritten without the checks, `--planted rewrite_skips_block_bounds`, which criterion 3 times against. Which block a step's trap names is unchanged: the lowest block that stopped.

## Runners on other threads

`crates/deep-sandbox-wasmtime/src/lib.rs`, `Lent` and `Runner::each`. A `Runner` holds its store behind an `Rc`, so it isn't `Send`. `Lent` wraps a runner `Program::lent` just made, whose `Rc` has one owner, and is `Send`. `Runner::each` runs jobs on several threads only when every runner's store has one owner, and in turn otherwise, so the planted runner that shares a store never crosses a thread.

`crates/deep-sandbox-wasmtime/src/crew.rs`, `each`. The first job runs on the calling thread and each other job on a thread kept from an earlier call, or a new one when none is idle (#5711). With a new thread for each worker on each step, the last worker began 31 to 52 µs after the call and the join took 14 to 27 µs, about a quarter of a 0.22 ms step; a kept thread starts in 8 µs and ends in 4. At most 64 threads are kept idle, each blocked on its channel and using no CPU. A job borrows from its caller, and a kept thread outlives the caller, so `each` sends nothing before it holds every thread it needs, and returns or passes on a panic only after every job has ended. Raising the kept threads to the caller's quality-of-service class made no difference at rest, so they run at the default class, as the new ones did.

## Which host a world steps under

`step_blocks::host_as` and `host`. The knobs a bake gives (`threads`, `block_order`, `item_order`) are held for the thread that handles the call, as `pages::configure` holds the page store's, and every other `deep-logic` call sets the checks' host: one instance, one thread, ascending, forward. A process that sets none, the app, steps under its document's class: on that class's logic threads in the verdict's form, or in one instance where the class gets one thread (#5727). On one thread the two forms tie: over 20 pairs of 600 steps of the 8,000-agent fixture in one timed grant on a Mac17,10, at load 23 to 30, worker buffers took 1.003 times the one-instance step at p50 and 1.009 times at p95, as medians, and was the faster in 10 pairs of 20 at each. The class comes from the document's `budget.class` (`play::budget_class`), for a live step, a replay and the document's checks alike, and a document that names none is a figure.

## A step is split at its call

`crates/deep-logic/src/world/world_impl.rs`, `step_reads` and `step_writes`; `step_blocks/stepping.rs`, `step_group`. Items due at one time may step on separate logic threads, so a step's reads are laid out first, its calls (`step`, its blocks, `join`) run, and its writes are taken after, in the piece's order. In turn, the three follow each other for one item as before.

## An operator's fixed blocks

`crates/deep-canvas/src/registry/operators.rs`, `Operator::fixed_blocks` and `block_ranges`; `crates/deep-canvas/src/schedule/view/fixed_blocks.rs`, `View::fixed_blocks`. The block count is the operator's, registered by its canvas module. The view runs the body's blocks on the host's pool and joins rows in block order; `FixedBlocks::sum` adds rows in that order. The element count a node split reaches its `eval` row through the member of an operator's call that a step uses for what it noted, which a node that isn't a step leaves empty. `crates/deep-canvas-graph/src/lib.rs`, `lay_tiled`: a treemap's outer tiles' weights are made in blocks and their total summed in block order, the order `squarify` summed them in, so no layout changes.

## Moved for the size ceilings

`Registrar::operator` moved from `registry/mod.rs` to `registry/operators.rs`, `NodeReport` from `crates/deep-canvas/src/schedule/mod.rs` to `schedule/report.rs`, and `cpu` from `crates/deep-logic/src/lib.rs` to `golden.rs`, each unchanged, so the files they left stay within their ceilings.
