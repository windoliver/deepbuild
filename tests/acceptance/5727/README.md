# Acceptance tests for #5727: a presented document's class reaches its logic threads

Written blind at the base `b5f745b0a8`, from issue #5727, the design section it links (Logic: step blocks), AGENTS.md
and the base's code, by a job that never saw the fix. The implementing agent doesn't edit these files (AGENTS.md,
Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

## Criteria

| Criterion | ID | Test | What makes it fail |
|---|---|---|---|
| 1, the canvas | `#5727.6d86ce02` | `ac1-logic-threads.test.ts`, showpiece and figure, "the canvas of a presented …" | the steps the canvas runs use other than 4 threads (showpiece) or 1 (figure) under `worker_buffers`, or the logic state the canvas carries at steps 60, 120 and 240 hashes otherwise than under `one_instance` |
| 1, the replay | `#5727.6d86ce02` | `ac1-logic-threads.test.ts`, showpiece and figure, "the replay of a presented …" | the document's items replayed as the hub bakes them use other than 4 threads or 1, or one of 300 step hashes differs from `one_instance`'s |
| 2 | `#5727.ee2b9092` | `ac2-figure-cost.test.ts` (timed) | a presented figure steps in `worker_buffers`, and at rest on a reference Mac its step there takes longer at p50 or at p95 than in `one_instance` |
| 3 | `#5727.c676d444` | none | a docs edit: proven by reading the diff of `docs/adr/0045-step-blocks.md` |

Every document is presented: each run's first call is a `deep_show` whose reply's `outcome` must be `presented`. The
program is the 8,000-agent crowd of 8 blocks (`crowd.wat`, the text of `tests/acceptance/212-redraft-5376/crowd.wat`).

## How the threads are read

`deep-show run` says neither the form nor the threads it stepped on, so the suite reads its process. After the reply,
with stdin still open, `ps -M` gives each thread's CPU time; a thread that used any CPU (0.01 s, the least it prints) ran blocks: the others sit idle at 0. The calling
thread runs one share of the blocks, so 1 is the least. The document's transport spans 6 steps, so presenting it bakes
too little to count, and what the canvas steps (to step 240) or the replay steps (300) is what is read.

Two paths step a presented document, and each has its own test: the canvas (`eval`, `crates/deep-logic/src/module.rs`)
and the hub's own bake (`logic`, `crates/deep-play/src/logic.rs`). The issue names both as places the class is lost.

Whether a figure steps in one instance is read by counting the 4 MiB linear memories `vmmap` lists in the same
process: each `worker_buffers` thread keeps one beside the item's own. A figure with as many under `worker_buffers` as
under `one_instance` steps in one instance, and the timing is not read. Otherwise a release `deep-logic` bakes the same
crowd as a figure in both forms, 600 steps after 60 of warm-up. Off a reference Mac at rest (Mac15,7, Mac15,12 or
Mac17,10, mains power, Low Power Mode off, thermal state nominal, 1-minute load at most the core count at both ends)
that reading is `INCONCLUSIVE` with its numbers, whichever way it falls.

## Wrong programs

| Criterion | Wrong program | Found by |
|---|---|---|
| 1, showpiece | the base itself: both paths step on 1 thread | the two showpiece tests fail on the base (`BASE-FAILURE.txt`) |
| 1, figure | a presented figure replayed with `threads: 4`, a knob of the `logic` call | "a presented figure planted to step on 4 threads is refused, naming the 4" |
| 2, the branch | a showpiece, which steps in `worker_buffers` | `ac2-twins.test.ts`: it holds more linear memories than in `one_instance` |
| 2, the time | planted readings: slower at p50 alone, at p95 alone, and both ways off rest | `ac2-twins.test.ts`: refused, refused, `INCONCLUSIVE` |

What these can't show: the planted figure steps on 4 threads through the replay only, since `eval` takes no such knob,
so for the canvas it shows the reader counts 4 and not that a canvas once did; and the planted readings show the judge
and not the clock.

## Run them

Node 24, on a Mac. The suite builds a debug `deep-show` (or takes `DEEP_BIN_DIR`'s), and `ac2-figure-cost` a release
`deep-logic` when it has to time. Build the release first: its own build is a load that makes the reading
`INCONCLUSIVE`.

```sh
scripts/lease cargo build --locked -p deep-show --bin deep-show
scripts/lease cargo build --locked --release -p deep-logic --bin deep-logic
node node_modules/typescript/bin/tsc -p tests/acceptance/5727/tsconfig.json
NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/5727 --testTimeout=900000 --hookTimeout=900000
```

`assemble.mjs` assembles `crowd.wat` into `programs.json` with #544's assembler; a text that no longer matches its
bytes stops the tests `INVALID`.
