# Acceptance tests for #4471: checkpoint merge after memory.grow, rollback occurrences, v128 in state hashes

These were written first and blind. The job saw only issue #4471, the design and base commit `b5dae8039`, and no
implementation existed. The implementing agent doesn't edit these files (AGENTS.md, Proof). A dispute goes to a
blind redraft of this job (design: Dogfooding).

## What was read

- Issue #4471 as of December 2, 2026: its three findings, Scope, four acceptance criteria and Proof. It has one
  comment, from the implementing side on main `36b555535`, recommending the issue be closed as not reproducible. It is
  cited below as context. No expected value comes from it.
- The design: `node scripts/design-section.mjs --issue 4471 --all`, which returns Logic `logic@1`, Logic:
  occurrences, Logic: sandbox, and Logic: checkpoints and bake. Also Net: rollback in `docs/canvas-primitives.md`,
  and AGENTS.md.
- The base, read for surfaces and never for expected values:
  - `crates/deep-logic/src/world.rs`: `merge`, `Live::thin`, `Live::encoded`, `Record::occurrences`,
    `occurrences_after`.
  - `world/rollback.rs`: `Ring`, `roll_back`, `Record::drop_from`.
  - `world/world_impl.rs`: `World::new`, `run_through`, `deep_hashes`.
  - `piece/checks.rs` and `piece/emits.rs`.
  - `crates/deep-canvas-sandbox/src/check.rs`.
  - `crates/deep-play/src/net.rs`.
  - For format: `tests/acceptance/4430` and the Rust pattern in `tests/acceptance/2662`.

## Run them

```sh
npm ci
npm run build --workspaces
JAVA=<a java 11+> TLA2TOOLS=<path to tla2tools.jar> node node_modules/vitest/vitest.mjs run tests/acceptance/4471
node node_modules/typescript/bin/tsc -p tests/acceptance/4471/tsconfig.json
cargo test --locked -p deep-logic --lib acceptance_4471
cargo test --locked -p deep-logic --test acceptance_4471_rollback_occurrences --test acceptance_4471_v128_hash
```

Without `JAVA` and `TLA2TOOLS`, `model.test.ts` throws `BLOCKED:`. The Rust tests run only after the wiring below.

## Wiring the Rust tests

The implementer adds this wiring. It is not in the base.

- `merge_grow.rs` reaches the private `world::merge`, `Memory` and `PAGE`. It must sit inside the module. Add this at
  the end of `crates/deep-logic/src/world.rs`:

  ```rust
  #[cfg(test)]
  #[path = "../../../tests/acceptance/4471/merge_grow.rs"]
  mod acceptance_4471_merge_grow;
  ```

- `rollback_occurrences.rs` and `v128_hash.rs` use only the public API, with `common.rs` beside them. Add to
  `crates/deep-logic/Cargo.toml`:

  ```toml
  [[test]]
  name = "acceptance_4471_rollback_occurrences"
  path = "../../tests/acceptance/4471/rollback_occurrences.rs"

  [[test]]
  name = "acceptance_4471_v128_hash"
  path = "../../tests/acceptance/4471/v128_hash.rs"
  ```

## Criteria and tests

| Criterion | Test | At base |
| --- | --- | --- |
| 1 `#4471.913a57ed` | `model.test.ts`: TLC checks `formal/tla-perf/RollbackAndDeterministicSim.tla` with its `.cfg` and finds 0 violations of `SafeCheckpointMergeOnGrow`, `NoPhantomRollbackOccurrences`, `CompleteStateHashing` | Fails: the `.tla` does not exist |
| 2 `#4471.e7ef9eb0` | `merge_grow.rs`: a page written after memory.grow merges into an earlier whole memory without a panic and restores bit-exact | Fails: `merge` panics at `world.rs:440` |
| 3 `#4471.14985d4b` | `rollback_occurrences.rs`: rolling back from step 12 to step 10 and running 10 to 11 leaves no occurrence from abandoned step 12 | Passes. Its twin fails |
| 4 `#4471.9b50b971` | `v128_hash.rs`: two states differing only in a v128 global have distinct step and deep hashes | Fails: check refuses v128 |

### Criterion 2: BLOCKED as written

The design rules out a logic item that runs `memory.grow(1)`:

- Logic: sandbox says the subset has "one memory, maximum = minimum ≤ budget.memory".
- Its rewrite is `grow: trap`.
- The check "refuses one that ... declares a memory or a table that can grow".

So no logic item can grow its memory, write page 1 and reach `Live::thin()`. The test runs at the smallest real
surface where the issue's case can occur: `world::merge`, the function `thin` calls. It merges a later checkpoint's
`Memory::Pages` holding page 1 into an earlier one-page `Memory::Whole`. It asserts 0 panics, two pages, and each page
bit-exact.

The criterion's "planted `merge()` without resize" is the base `merge` itself, and it panics here. No separate twin is
listed. The end-to-end form, a running item that grows, cannot be built until the design admits a growable memory.

### Criterion 3: passes at base

`rollback_occurrences.rs` drives the real rollback ring (`world::rollback::Ring`), as a net copy does, on a one-item
piece. The item emits one `hit` a step.

1. Steps 0 to 12 run, with a match-step snapshot before each.
2. The ring rolls back to step 10.
3. Steps 10 and 11 run again on the new timeline.

The test asserts 0 rows at step 12 and the list `[0..11]`. At base, `roll_back` calls `Record::drop_from`, which
already drops the replaced steps' rows, so the test passes. It was not weakened.

Planted twin `rollback-keeps-replaced-rows` makes `drop_from` keep each replaced step's arrays (`twins.json`). It was
run once at base and fails, listing step 12. The `occurrences_after` function the issue names is reached only by a
bake's `seeks`, which replays the same steps. The issue's comment makes the same point.

### Criterion 4: BLOCKED as written

The design rules out a state holding a `v128` global:

- Logic: sandbox allows "exactly WebAssembly 2.0 without vector instructions".
- The check refuses a program that "uses a vector ... instruction".
- The runner builds wasmtime with `wasm_simd(false)`.

So the public surface refuses the test's program at check (`subset_refused`, proposal `simd`). That is the base
failure recorded. It does not show two equal hashes.

This criterion becomes testable once #4403 or #3977 admits SIMD128. The test then needs no change. Until then it
cannot pass, so the criterion stays open.

Its twin is `encoded` keeping `_ => {}` for V128, which is the base code. No twin is listed while check refuses v128.
The half "all deep-logic suites pass unchanged" is for the implementation's verification run, not for a test here.

## Readings

See `BASE-FAILURE.txt`: one run at base, 1-minute load 31.
