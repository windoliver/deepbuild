# Blind redraft of two #212 criteria for #5376

Written blind for #5376, at the base `2f4303fcdd2d14c30d3b4cdb4dc99be3d96e1e46` (main, holding the fuel units of ADR 0094,
0095 and 0096), for two criteria of #212:

- `#212.8e179ad7` (AC2), the whole criterion: both forms, the web player and its two planted wrong programs.
- `#212.bc3751ef` (budgets), only its clause on a step of the 8,000-agent fixture on 4 threads against the one-instance
  form. Its merge-slices and no-parallel clauses have running tests elsewhere and are left out.

The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job
(design: Dogfooding).

## What was read

Issue #5376's body and issue #212's body (not their comments, PRs or other issues); the design sections #5376 links
(Logic: sandbox, Dogfooding) and those #212 links (Step blocks, The logic module, Logic: work across steps, Logic: step
blocks, Operator and read set, Check input: logic kinds), printed one by one with `node scripts/design-section.mjs
<doc>#<anchor>` since #212 is closed; ADR 0094, 0095 and 0096; AGENTS.md and GLOSSARY.md; and the source:
`crates/deep-logic` (`lib.rs`'s calls, `planted.rs`, `main.rs`, `build.rs`, `world/step_blocks*`, `web/logic.mjs`),
`deep-sandbox-wasmtime`'s `Runner::each`, `benchmarks/step-blocks.mjs` and `.json`, and `scripts/benchmark.mjs`
(`fingerprint`). Other suites were read for conventions only: `tests/acceptance/3530` (the headless Chrome page),
`3975` (its README, lane and assembler) and `5402` (a `lines.json` twin). Nothing under `tests/acceptance/212/` or
`tests/acceptance/212-*/` was opened, `benchmarks/step-blocks.mjs`' own fixture path there included.

## The fixture

`crowd.wat`, assembled into `programs.json` by `assemble.mjs`: 8,000 agents in 8 blocks of 1,000, baked 600 steps,
in a 4 MiB memory (64 pages, the default `budget.memory`). Each agent is 16 bytes of integers, `x`, `y`, `vx`, `vy`, on
a 65,536-unit torus, all in one `out` region, `agents_at`, with a stride of 16,000 bytes a block.

- `init(seed)` places the agents by a hash of their index and the seed.
- `step(k)` clears a 64 × 64 grid and puts each agent in its cell, at most 3 a cell, in index order.
- `block(k, b)` steers agents `1000b` to `1000b + 999`. Each reads, from S, the agents in the 2 × 2 cells nearest it,
  other blocks' agents included, and pushes away from those within 512 units. It turns about the centre and adds a
  jitter of −8 to 7 units from a contact count the block keeps in scratch, which starts at 0 as scratch is zeroed. It
  writes its agents' new states into scratch, then copies them into its slice.
- `join(k)` writes each agent's position as `pos`, 8,000 `vec2`, in world units of 256 of its units.

A block reads other blocks' slices and keeps a count in scratch, so a block that sees another block's writes, or a
scratch that wasn't zeroed, changes the bits.

### Its fuel at ADR 0094 to 0096's units, read on this base

Read on a release `deep-logic` at the base, `one_instance` on 1 thread, from the step records of a 600-step bake
(`fuel` and `blocks`). Step and join were split at step 0 by the least `budget.fuel` that lets each of `init`,
`step` and `join` run through, a trap naming the function where it doesn't. `join` has no branch, so its fuel is the
same at every step.

| Part | Fuel |
|---|---|
| `init`, once | 376,008 |
| `step` | 398,039 at step 0; 398,039 to 407,230 over 600 steps |
| `join` | 408,007 |
| `step` + `join` | 806,046 to 815,237 |
| each block | 759,970 to 790,541; by block, 0 to 7: 765,018–790,277, 761,421–785,885, 759,970–788,699, 765,698–787,074, 765,711–786,655, 768,403–787,600, 763,008–785,214, 765,343–790,541 |
| a whole step | 6,931,841 to 7,093,489 |

Declared: `budget.fuel` 1,500,000 (step and join take at most 54% of it) and `parallel.fuel` 1,000,000 (a block takes
at most 79% of it). `budget.fuel` + 8 × `parallel.fuel` = 9,500,000, within the 10,000,000 cap. No step traps on any
path. The design's estimate for such a crowd is about 0.8M in `step` and 6.4M in blocks; this one runs about 0.8M in
`step` and `join` together and 6.2M in blocks.

## Files

| File | Criterion | What it runs |
|---|---|---|
| `ac2-same-bits.test.ts` (2, slow) | `#212.8e179ad7` | 600-step bakes of the fixture on a release `deep-logic`: the reference, `--verdict one_instance` on 1 thread with blocks ascending, against `one_instance` on 4 threads ascending, in reverse and shuffled (seed 5376), and `--verdict worker_buffers` on 1 thread ascending and on 4 threads ascending, in reverse and shuffled; then the web player's run in headless Chrome against the reference |
| `ac9-budget.test.ts` (1, timed) | `#212.bc3751ef` | after 60 warm-up steps, 600 timed steps under `--verdict one_instance` on 1 thread and `--verdict worker_buffers` on 4, judged at p50 and p95 of each step's `wall_ns`, and p95 of its `sync_ns` |
| `helpers.ts` | | the fixture piece, the release build, the `deep-logic` and headless Chrome runners, and the comparison that names a run's first parting step and first differing byte |
| `crowd.wat`, `programs.json`, `assemble.mjs` | | the fixture's text, its bytes beside the SHA-256 of the text, and the script that assembles them |

Every title starts with its criterion's ID.

## Readings where the issue leaves a choice

- **Both forms.** The design replaced `copy_on_write` with `worker_buffers` (#3975), so both forms are `one_instance`
  and `worker_buffers`, run by `deep-logic --verdict`, the build-time verdict's test knob. Each bake's `host` must echo
  the form, the threads and the block order asked for, and each step's `order` must read ascending, 7 to 0, or a
  shuffled order in most steps.
- **Identical hashes.** Each step's step hash and each checkpoint's deep hash (steps 0, 60, …, 600) must equal the
  reference's. A run that parts is named with its first parting step, or checkpoint, and with the first byte of the
  item's memory that differs there, read by baking both runs that far again with a `peek` of all 4 MiB. The byte is
  named by its address, its region and the agent and block it belongs to.
- **The planted stepper and the planted shared scratch.** The product has both switches (`--planted
  blocks_run_without_restore`, `--planted worker_buffers_share_scratch`). Each is laid as a twin that turns it on in
  every bake, and the same-bits test must fail on it naming what the criterion names. "A planted copy-on-write form
  that shares one scratch page" is read as the form that replaced it, `worker_buffers`, sharing block 0's scratch with
  block 1.
- **Under the worker_buffers verdict.** `benchmarks/step-blocks.json` stores `one_instance`, so the app never runs
  `worker_buffers` as built. The clause is measured with `--verdict worker_buffers`, which starts a build as if made
  under that verdict, rather than read as never due.
- **The clause as the design now states it.** At most half the one-instance step's wall time on 4 threads at p50 and
  at p95, and under 0.2 ms of dirty-page sync a step at p95, where 0.3 ms of mapping and faults was copy-on-write's.
  `sync_ns` is the step record's, summed over the workers. A step's wall time is its record's `wall_ns`.
- **On the reference Mac.** The test reads the machine as `benchmarks/step-blocks.mjs`' verdict does: a Mac15,7,
  Mac15,12 or Mac17,10 on mains power, Low Power Mode off, thermal state nominal, with a 1-minute load of at most its
  core count at both ends. A reading that meets the budget passes on any machine, since load only slows the
  4-thread form; one that misses it fails at rest and is `INCONCLUSIVE` off rest, printed whole as a JSON line.
- **Compared with the merge base.** For this clause the comparison is between the two forms in one build; the merge
  base enters #212's budget criterion through its no-parallel clause, which is out of scope here.

## Planted twins

`twins.json` maps each criterion to its twins; each twin is its wrong lines in `twins/<name>/lines.json`, laid over
`crates/deep-logic/src/world/step_blocks/stepping.rs` where a step's block run takes its plants.

| Twin | Criterion | Wrong program | Fails |
|---|---|---|---|
| `blocks-run-without-restore` | `#212.8e179ad7` | `one_instance` runs blocks one after another without restoring S between them (and `worker_buffers` the same on each worker) | the same-bits test, naming step 0 and the first differing byte for 6 of the 7 runs, the reversed and shuffled ones among them (`one_instance` on 4 threads ascending runs as the planted reference does); and the web-player test, as the web player doesn't take the plant |
| `worker-buffers-share-scratch` | `#212.8e179ad7` | `worker_buffers` lays block 0's scratch into block 1's instead of zeroing it | the same-bits test, naming for each `worker_buffers` run step 0, the first differing byte and block 1 |
| `sync-copies-whole-memory` | `#212.bc3751ef` | `worker_buffers` copies every page of memory into each worker every step | the budget test, on its dirty-page sync (p95 0.53 ms against the base's 0.04 ms); `INCONCLUSIVE` off a reference Mac at rest, as every miss there is |

## Run them

Node 24. Both files build a release `deep-logic` in this checkout's `target/` first (about 8 minutes from cold).
`ac2-same-bits.test.ts` needs Chrome at `/Applications/Google Chrome.app/Contents/MacOS/Google Chrome`, or
`CHROME_BIN`; a missing Chrome or a failed build is `BLOCKED`.

```sh
node node_modules/typescript/bin/tsc -p tests/acceptance/212-redraft-5376/tsconfig.json
NO_COLOR=1 node scripts/throttle.mjs test --wait 120 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/212-redraft-5376 --testTimeout=600000 --hookTimeout=600000
rm -rf tests/acceptance/212-redraft-5376/node_modules
```

`programs.json` holds `crowd.wat`'s bytes beside the SHA-256 of its text; a text that no longer matches stops the
tests `INVALID`. To assemble it again, build #544's assembler once and run the script:

```sh
CARGO_TARGET_DIR=target/acceptance-544-wat scripts/lease cargo build --locked --manifest-path tests/acceptance/544/wat/Cargo.toml
node tests/acceptance/212-redraft-5376/assemble.mjs
```

What ran, with each result and each twin's failure as read, is in `RUNS.txt`.
