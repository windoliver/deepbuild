# Acceptance tests for #3976: rewrite-enforced block_write bounds checks

Written first, blind, from issue #3976 as saved for this job (Scope, Fields, the design line it adds, four acceptance
criteria, Proof and its Oracle line), the design sections `node scripts/design-section.mjs --issue 3976` prints (Step
blocks, Logic: step blocks, Logic: sandbox), its Oracle page, AGENTS.md, CONTRIBUTING.md, GLOSSARY.md and base commit
`4542887cee01b0083fe39ece0d48431c4c19fcee` (the head of #3975's PR), by a job that never read an implementation; none
existed. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this
job (design: Dogfooding). The oracle port of criterion 1 is in `tests/acceptance/3976-oracle/`.

## What was read

The issue and its Oracle page `doneright/oracles/issues/3976.md`, and the upstream file it pins; at the base,
`tests/acceptance/212/` (helpers, programs, `assemble.mjs`, `ac3-stray-writes.test.ts`, `lane.json`),
`tests/acceptance/3975/` (README, helpers, fixture, `ac1-budget`, `ac2-same-bits`, `ac4-planted-sync`, `lane.json`),
`tests/acceptance/3975-oracle/`, `tests/acceptance/212-redraft-3975/`, `crates/deep-logic/src/planted.rs` and
`main.rs` (for how `--planted` names are named and refused), `scripts/budget-window.mjs` (`criterionId`),
`scripts/benchmark.mjs` (`judgeLimit`) and `scripts/lanes-lists.mjs`, and the web runner's step-block loop in
`crates/deep-logic/web/logic.mjs` (to see a trap's fields). Not read: `crates/deep-logic/src/world/step_blocks*` and
`crates/deep-canvas-sandbox/src/rewrite.rs`.

## Files

| File | Criterion | What it runs |
|---|---|---|
| `ac1-out-of-slice.test.ts` (4) | `#3976.e10d79c8` | `edge_store`, `edge_fill` and `edge_copy` in Node's engine; 4-step bakes of each under `worker_buffers` on 4 threads and `one_instance`, and the web player in headless Chrome |
| `ac2-lowest-block.test.ts` (2) | `#3976.a108ae79` | `edge_two` in Node's engine; 100 consecutive 4-step bakes under `worker_buffers` on 4 threads, in ascending, descending and two seeded shuffled block orders |
| `ac3-overhead.test.ts` (2, timed) | `#3976.788f04e9` | `--planted rewrite_skips_block_bounds` on `edge_store` and on 3 steps of #212's 8,000-agent fixture; then 360-step release bakes of the fixture, checked and unchecked, in both forms, judged by `judgeLimit` on a reference Mac at rest, else one reading, printed, and `INCONCLUSIVE` |
| `ac4-planted-copy.test.ts` (2) | `#3976.3a3fefbe` | `--planted block_bounds_skip_memory_copy` on `edge_store` and `edge_copy`, both forms |
| `helpers.ts` | | the criteria's IDs, the piece, a bake runner over #3975's `--verdict` runner, the trap reader |
| `programs.ts`, `programs.json`, `assemble.mjs` | | the four programs' text and their assembled bytes |
| `BASE-FAILURE.txt` | | every file's run at the base |

Every title starts `AC<n> #3976.<id>`; the IDs are `criterionId` of each checkbox (`scripts/budget-window.mjs`).

## The programs

One page of memory, 8 blocks, `out_at` 4096 with stride 64 (so `out[3]` is 4288 to 4351 and `out[4]` starts at 4352),
scratch 256 bytes at 8192 (ending at 8448, where `heap_at`, the shared heap, starts), and a shared word at 1024 that
`step` writes and every block reads. Every block writes its slice past its first 16 bytes. Block 3 writes right up to
the edge at step 1, which must not trap, and strays at step 2:

| Program | Step 2's stray in block 3 | Expected trap |
|---|---|---|
| `edge_store` | `i32.store` at 4349: 3 bytes in `out[3]`, one byte, 4352, in `out[4]` | block 3, offset 4352 |
| `edge_fill` | `memory.fill` of 32 bytes at 8432: 16 in scratch, 16 over the heap | block 3, offset 8448 |
| `edge_copy` | `memory.copy` of 32 bytes to 4336: 16 in `out[3]`, 16 in `out[4]` | block 3, offset 4352 |
| `edge_two` | block 2 spins 20,000 turns, then writes byte 4304 (block 3's slice); block 5 writes shared byte 1030 at once | block 2 |

After its stray write, each stray block also flips byte 1024, outside its slices and lower than the stray. A check that
traps at the instruction names the stray's first out-of-slice byte; a diff after the block ends names 1024.

## Planted names to add

`deep-logic` gains these `--planted` names (`crates/deep-logic/src/planted.rs`):

| Name | Wrong program | Fails |
|---|---|---|
| `block_bounds_skip_memory_copy` | the rewrite inserts block bounds checks before scalar stores and `memory.fill` but not before `memory.copy` | `ac4-planted-copy.test.ts`: criterion 1's bulk-copy case under it doesn't name block 3 and offset 4352 |
| `rewrite_skips_block_bounds` | the rewrite inserts no block bounds checks at all; the logic module otherwise runs as it does, its post-block diff included | `ac3-overhead.test.ts`'s first test, by design: it is the unchecked side criterion 3 times against |

## Surfaces assumed

- `deep-logic --verdict worker_buffers|one_instance`, and `--planted <name>`, as at the base; an unknown name is refused.
- A bake's `traps` hold `{item, kind, step, block, offset}`; a `block_write` trap's `offset` is the byte address the
  issue's Fields name (`offset: u32`), the first byte of the stray write outside the block's slices and scratch.
- A bake's `threads` and `block_order` (`ascending`, `descending`, `{shuffle: seed}`), as #212's and #3975's are.
- `web_runner` and `web_plan`, as #212's helpers use them, for the web player in headless Chrome.
- A step's record holds `wall_ns`, as #212's and #3975's do; the release build is `cargo build --release -p deep-logic`.

## Readings where the issue leaves a choice

- "The exact byte offset" is the first byte the stray instruction writes outside `out[b]` and scratch: for a store or
  a bulk write that starts inside and runs out, the first byte past the edge. The issue says the check traps
  "immediately", in the rewritten bytecode, so the block's later writes never run; that is why each stray program writes
  a lower byte afterwards. #212's diff names "the lowest address that differs from S", which here reads 1024; the base
  does exactly that, and so would a rewrite that skips the stray's instruction class, which is what makes criterion 4's
  twin fail on the offset rather than on whether a trap happens at all. The trap's `function`, `fuel` or position are
  not compared: the issue names the block and the offset only.
- "Overlapping shared heap" is a fill that starts in the block's scratch and runs into `heap_at`'s region; its exact
  offset is the heap's first byte, 8448. A store wholly outside both regions is covered by the oracle port and #212's
  heap case.
- Criterion 2 fixes both strays at step 2; block 2 spins first so that on 4 threads block 5's write usually comes
  first in wall time. The 100 runs are 100 bakes of the same program, 25 in each of four block orders, all named by
  block 2 and its own first out-of-slice byte, 4304.
- Criterion 3's "unchecked stores" is the rewrite without block bounds checks, `rewrite_skips_block_bounds`, on the same
  fixture with the same document; the fixture's stores are all valid, so both sides must give the same bits. The ratio
  is p50 `wall_ns` over steps 60 to 359, checked over unchecked, under `worker_buffers` on 4 threads and under
  `one_instance`, each at most 1.15. On a busy machine or off a reference Mac the test takes one reading, prints it as a
  JSON line and reports `INCONCLUSIVE`.
- Criterion 4's twin keeps scalar stores checked (its first test proves so on `edge_store`), and must fail
  criterion 1's bulk-copy expectation in both native forms. The web player isn't run under it: `--planted` changes
  `deep-logic`, and the twin's rewrite is what `web_plan` would serve, but the issue names only the failing test.

## Run them

Node 24. Every file drives a debug `deep-logic` from `DEEP_BIN_DIR`, or builds it first as #212's helpers do.
`ac3-overhead.test.ts` builds a release `deep-logic`. `ac1-out-of-slice.test.ts` needs headless Chrome at
`/Applications/Google Chrome.app/Contents/MacOS/Google Chrome`, or `CHROME_BIN`. A missing binary or Chrome is
`BLOCKED`.

```sh
node node_modules/typescript/bin/tsc -p tests/acceptance/3976/tsconfig.json
NO_COLOR=1 node node_modules/vitest/vitest.mjs run --root tests/acceptance/3976 --testTimeout=600000 --hookTimeout=600000
rm -rf tests/acceptance/3976/node_modules
```

`programs.json` holds each program's bytes beside the SHA-256 of its text; a text that no longer matches stops its test
`INVALID`. To assemble it again, build #544's assembler once and run the script:

```sh
CARGO_TARGET_DIR=target/acceptance-544-wat cargo build --locked --manifest-path tests/acceptance/544/wat/Cargo.toml
node tests/acceptance/3976/assemble.mjs
```

## What this job ran, and what it didn't

- Ran the type check of this folder and of `3976-oracle/` (both clean), and `node scripts/repo-rules.mjs`: it fails on
  home paths in `packages/record/test/fixtures/`, main's, and names nothing here.
- `programs.json` was assembled with wabt 1.0.39 (the npm package, installed outside the checkout, `parseWat` with
  bulk memory on), because #544's assembler isn't built here; `assemble.mjs` is the #544 route the other suites use.
- This job's `scripts/lease cargo build --bin deep-logic` got no build grant in 30 minutes. Every binary test ran
  instead against a debug `deep-logic` built at the base commit in a clean checkout of it, copied out
  (`BASE-FAILURE.txt`): each fails for the expected reason. The three Node-engine tests pass; each base trap names
  block 3 (or 2) and offset 1024, the post-block diff's lowest changed byte, where the tests want 4352, 8448 and 4304;
  both planted names are refused. 100 bakes of `edge_two` named block 2 every time at the base too, by its diff.
- Didn't run the timed test of `ac3-overhead.test.ts`, build a release `deep-logic`, or see any test pass: there is no
  implementation.
