# Redraft of #4371 criterion 4: copy-on-write page checkpoints

These tests were written first and blind, as a redraft of criterion 4 after the owner amended it. The job saw only issue #4371, the design and base commit `813bf1947`. It saw no implementation, branch or PR, and no earlier `tests/acceptance/4371/`. The implementing agent doesn't edit these files (AGENTS.md, Proof). A dispute goes to another blind redraft (design: Dogfooding).

## What was read

- Issue #4371's body as of December 3, 2026: Scope, the five acceptance criteria, Proof, and the Amendments section. Comments were not read.
- The design: `node scripts/design-section.mjs --issue 4371`, then Logic: checkpoints and bake in `docs/canvas-primitives.md`. That section's checkpoint fields say "the first and every eighth hold the whole memory, and the rest only the 64 KiB pages written since the checkpoint before". Its Semantics say a seek followed by play must equal a straight run, checked by deep hashes and continuation probes.
- The base, read for surfaces only, never for expected values:
  - `crates/deep-logic/src/world/world_impl.rs`: `World::new` (its `store` flag), `run`, `checkpoint`, `ring`, `checkpoint_steps`, `restore`, `deep_digests`.
  - `world.rs`: `Record`, `Record::deep`, `deferred`, `Stored::bytes`, `thin`.
  - `piece/checks.rs`: `budget.memory`, `checkpoint.every`, `checkpoint.budget`.
  - `planted.rs`: `Planted::and`.
  - `budget.rs`: `cpu_ns`.
  - For format: `tests/acceptance/4471/` and `tests/acceptance/2662/`.

## The criterion, as amended

> On a 16 MiB linear-memory logic piece modifying 4 pages/step over 1,200 checkpoints, CoW page-table checkpoints use <= 10% of the memory of full-memory copies, and the checkpoints of pages (every checkpoint but the first and every eighth, which hold the whole memory and check each unwritten page against live memory) use <= 20% of the CPU time of as many full-memory copies, while producing byte-identical full-state hashes on seek/rollback; a planted checkpoint that aliases mutable pages across steps fails the continuation probe

## Criteria and tests

| Criterion | Part | Test | At base |
| --- | --- | --- | --- |
| 4 `#4371.19d24ab0` | Ring shape: a checkpoint at each of steps 0 to 1,199. Checkpoint 0 and every eighth are whole. Each other checkpoint holds only the 4 pages the step before wrote. | `cow_checkpoints.rs` | Passes |
| 4 `#4371.19d24ab0` | Memory <= 10% of 1,200 × 16 MiB | `cow_checkpoints.rs` | **Fails**: 13.87% |
| 4 `#4371.19d24ab0` | CPU of the checkpoints of pages <= 20% of as many 16 MiB copies | `cow_checkpoints.rs` | Passes: 8.66% |
| 4 `#4371.19d24ab0` | Seeks to 1100, 1199, 600, 601, 7 and 0, each with a 60-step continuation probe, give the full-state hashes of a straight run without a ring | `cow_checkpoints.rs` | Passes |
| 4 `#4371.19d24ab0` | A planted checkpoint that aliases mutable pages across steps fails the seek and continuation probe, naming the checkpoint | `cow_planted.rs` | **Fails**: the twin `checkpoint_aliases_mutable_pages` doesn't exist |

## How the tests read it

**The piece.** One logic item has a 16 MiB memory (256 pages, `budget.memory` 16) and takes a checkpoint every step. Its ring budget is 1 TiB, so all 1,200 checkpoints are kept. Each step writes 4 distinct pages:

- page 0, which also holds the read and write regions the logic module itself marks every step;
- pages `1 + (3k + j) mod 255` for j = 0, 1, 2.

The values change every step through a running sum held in a mutable global.

**Memory.** A counting `#[global_allocator]` tracks live heap bytes, and the process's resident size is read with `task_info` on macOS or `/proc/self/statm` on Linux. Both are read across two runs to the 1,200th checkpoint:

- with the ring off (`World::new(.., store = false, ..)`), the baseline;
- with the ring on.

A checkpoint's cost is the larger of heap growth and resident growth, ring on minus ring off. It is compared with 1,200 × 16 MiB.

**CPU.** The time is the sum of the `ns` that `World::ring()` reports for each checkpoint with `whole: false`. Per the amendment, whole checkpoints are left out. That sum is compared with the thread CPU time (`deep_logic::budget::cpu_ns`) of as many `to_vec` copies of a 16 MiB buffer, timed in the same test. p50 and p95 of each are printed with the load.

If the CPU reading is over budget while the one-minute load exceeds the core count, the test panics with `INCONCLUSIVE:` instead of failing outright (AGENTS.md, Delivery). The memory reading has no such exit because load doesn't move it.

**Seeks.** Each seek restores the ring world's checkpoint into a fresh world (`World::restore`) and compares its `deep_digests` with a straight run's at that step. It then runs 60 steps. Every checkpoint's deep hash on the way must match the straight run's, and so must the full digest at the end.

**The plant.** The base has no twin for "a checkpoint that aliases mutable pages across steps". `cow_planted.rs` asks for it by the name `checkpoint_aliases_mutable_pages` through `Planted::and`. The implementer adds a twin by that name. Its checkpoints of pages must share live, still-mutable page buffers across steps instead of freezing them. The test asserts that at least one seek or probe hash differs, and reports which checkpoint.

## Run them

```sh
export PATH="$HOME/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH"
export CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0
node scripts/throttle.mjs build --wait 120 -- cargo test --locked -p deep-logic --test acceptance_4371_redraft_ac4_cow_checkpoints -- --nocapture
node scripts/throttle.mjs build --wait 120 -- cargo test --locked -p deep-logic --test acceptance_4371_redraft_ac4_cow_planted -- --nocapture
```

`cow_checkpoints.rs` peaks at about 2.8 GB on the base and should hold about 450 MB once pages are shared (an estimate: one 16 MiB memory plus 1,200 × 4 pages). It runs alone (`lane.json`).

## Wiring

The implementer adds this to `crates/deep-logic/Cargo.toml`. It is not in the base. No new dependency is needed: `libc`, `wat`, `base64`, `serde_json` and `deep-canvas-sandbox` are already dependencies of `deep-logic`.

```toml
# Issue #4371: criterion 4's acceptance tests, redrafted blind in tests/acceptance/4371-redraft-ac4.
[[test]]
name = "acceptance_4371_redraft_ac4_cow_checkpoints"
path = "../../tests/acceptance/4371-redraft-ac4/cow_checkpoints.rs"

[[test]]
name = "acceptance_4371_redraft_ac4_cow_planted"
path = "../../tests/acceptance/4371-redraft-ac4/cow_planted.rs"
```

## Base run

`BASE-FAILURE.txt` has the output of one run at the base with this wiring, which was then reverted. The 1-minute load was 62.70 before and 210.36 after, on 18 cores.
