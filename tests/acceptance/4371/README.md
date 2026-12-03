# Acceptance tests for #4371: a tiered sandbox@1 engine

Written first, from issue #4371 (its scope and five acceptance criteria), the design sections
`node scripts/design-section.mjs --issue 4371` prints, and base commit `ee9e0bc53` (origin/main), by a job that never
saw an implementation. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind
redraft of this job (design: Dogfooding).

What was read at the base: `crates/deep-sandbox-wasmtime/src/lib.rs` (`Program::{new, kept}`, `Runner::{new, sized,
call, global, set, memory, write, exports}`, `Faults`, `compiles`, `WASMTIME`) and `src/service.rs` (`Sandbox::run`,
`Budget::of`, `Offsets`, `Ran`); `crates/deep-canvas-sandbox/src/rewrite.rs` (`rewrite`, `rewrite_as`, `Mode`, `Faults`,
`FUEL`, `TRAP`, `PAGES`) and `trap.rs`; `crates/deep-logic/src/world.rs` and `world/world_impl.rs` (`World::{new, run,
seek, deep_hashes, checkpoint_steps, ring, failed}`, `checkpoint`, `Stored`, `Memory`, `merge`), `planted.rs`,
`budget.rs` (`cpu_ns`), `piece/checks.rs` (`budget.memory`, `checkpoint.every`, `checkpoint.budget`); the fixtures of
`tests/acceptance/238/`; and `tests/acceptance/2662/` (the form of this suite).

## Run them

Seven files are Rust integration tests of `deep-sandbox-wasmtime` and two of `deep-logic`, the crates the issue
changes. **The implementer adds these entries** (this job may write only here):

```toml
# crates/deep-sandbox-wasmtime/Cargo.toml
# Issue #4371: the acceptance tests, written blind in tests/acceptance/4371.
[[test]]
name = "acceptance_4371_reinstantiate"
path = "../../tests/acceptance/4371/reinstantiate.rs"

[[test]]
name = "acceptance_4371_reinstantiate_planted"
path = "../../tests/acceptance/4371/reinstantiate_planted.rs"

[[test]]
name = "acceptance_4371_fast_tier_cold"
path = "../../tests/acceptance/4371/fast_tier_cold.rs"

[[test]]
name = "acceptance_4371_tier_parity"
path = "../../tests/acceptance/4371/tier_parity.rs"

[[test]]
name = "acceptance_4371_tier_parity_planted"
path = "../../tests/acceptance/4371/tier_parity_planted.rs"

[[test]]
name = "acceptance_4371_aot_cache"
path = "../../tests/acceptance/4371/aot_cache.rs"

[[test]]
name = "acceptance_4371_aot_cache_planted"
path = "../../tests/acceptance/4371/aot_cache_planted.rs"
```

```toml
# crates/deep-logic/Cargo.toml
# Issue #4371: the acceptance tests, written blind in tests/acceptance/4371.
[[test]]
name = "acceptance_4371_cow_checkpoints"
path = "../../tests/acceptance/4371/cow_checkpoints.rs"

[[test]]
name = "acceptance_4371_cow_planted"
path = "../../tests/acceptance/4371/cow_planted.rs"
```

```sh
export PATH="$HOME/.rustup/toolchains/1.99.1-aarch64-apple-darwin/bin:$PATH"
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs build --wait 120 -- \
  cargo test --locked -p deep-sandbox-wasmtime --no-fail-fast \
  --test acceptance_4371_reinstantiate --test acceptance_4371_reinstantiate_planted \
  --test acceptance_4371_fast_tier_cold --test acceptance_4371_tier_parity \
  --test acceptance_4371_tier_parity_planted --test acceptance_4371_aot_cache --test acceptance_4371_aot_cache_planted
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs build --wait 120 -- \
  cargo test --locked -p deep-logic --no-fail-fast \
  --test acceptance_4371_cow_checkpoints --test acceptance_4371_cow_planted
```

Each file is its own test binary, so a surface one criterion needs and the base lacks fails that file's build alone,
and a process-wide counter (`compiles()`, `cranelift_compiles()`) or the process's resident size is read by a binary
that holds the test reading it. `common.rs` is shared by the `deep-sandbox-wasmtime` files; `reinstantiate_common.rs`,
`parity_common.rs`, `aot_cache_common.rs` and `cow_common.rs` by each criterion's pair. No test needs a GPU, a network,
`--test-threads=1` or Docker. `deep-sandbox-wasmtime` and `deep-logic` build at opt-level 3 in the dev profile, so the
dev binaries' timings are the engine's.

Every binary points the disk AOT cache at a fresh directory of its own under the system temp dir
(`deep-4371-wasm-cache-<pid>`, through surface 5) before it makes a runner, so no test reads or writes
`~/.deepbuild/cache/wasm/`.

**Timings.** AC1, AC2 and AC4's CPU take one reading each, with no wait for a quiet machine (AGENTS.md, Delivery).
Each prints its reading with the one-minute load (`sysctl -n vm.loadavg`, or `/proc/loadavg`) and the core count. A
reading past its budget fails with the criterion's ID; when the load is above the core count it fails with
`INCONCLUSIVE: ` and then the ID instead, which leaves the criterion's box unticked. AC4's memory ratio is a count, not
a timing: it always fails hard.

**The suites AC3 names, run unchanged.** AC3 holds the #238, #531, #532 and #547 suites to pass on both tiers. This
suite doesn't copy them; `tier_parity.rs` runs a representative set of their programs on both tiers directly. The
suites themselves run as they stand, once with the shipped default tier and once with the tier the implementer's
switch selects (the issue's scope gives the engine a fast tier for check-time runs and the Cranelift tier for long
runs; whichever of the two the suites' runner reaches by default, the other is reached by that switch, which the
implementer names in the PR):

```sh
npm ci   # once, if node_modules is missing
docker pull --platform linux/amd64 rust:1.99.1-slim-bookworm   # once, as those suites' READMEs say
for s in 238 531 532 547; do
  NO_COLOR=1 CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 node scripts/throttle.mjs build --wait 120 -- \
    npx vitest run --root tests/acceptance/$s --testTimeout=600000 --no-file-parallelism
done
```

This job ran none of them. The web player's side of AC3 (`web/logic.mjs`) is in those suites' cross-engine tests;
no Rust test here reaches it.

No lanes entry is needed: these run where `cargo test --workspace` runs (no vitest file, so no `lane.json`).

## Surfaces

The issue names the tiers, the counters and the cache but gives no Rust names. These are this job's, each the smallest
that lets its criterion be read. None changes a result, a hash, a fuel count or a trap. At the base the files that use
them don't build, each error naming the missing surface (`BASE-FAILURE.txt`, runs 1 and 3).

1. **`deep_sandbox_wasmtime::Tier`**: `#[derive(Clone, Copy, Debug, PartialEq, Eq)] pub enum Tier { Fast, Optimized }`
   at the crate root. `Fast` is the issue's fast tier (Winch or wasmi, the implementer's choice); `Optimized` is the
   Cranelift tier.
2. **`deep_sandbox_wasmtime::Runner::tiered(bytes: &[u8], pages: Option<u64>, faults: Faults, written: bool, tier: Tier)
   -> Result<Runner, String>`**: `Runner::sized` with the tier named. `bytes`, `pages`, `faults` and `written` mean
   what they mean for `Runner::sized`. The runner it returns answers `call`, `global`, `set`, `memory`, `write` and
   `exports` as `Runner::sized`'s does, with traps' `kind`, `function` and `offset` as the base reports them.
   `Runner::new` and `Runner::sized` keep their signatures; which tier they reach is the implementer's.
3. **`deep_sandbox_wasmtime::cranelift_compiles() -> u64`**, at the crate root (native targets): how many modules this
   process has compiled with Cranelift, whoever asked; process-wide, monotonic. A module loaded from the disk AOT cache,
   a module the fast tier compiles, and an instantiation add nothing. `compiles()` keeps its #2662 meaning.
4. **`deep_sandbox_wasmtime::drop_memory_cache()`**, at the crate root (native targets): empties this process's
   in-memory cache of compiled modules, the one `Runner::sized` and `Program::kept` reach, so the next runner of the
   same bytes comes from the disk AOT cache or a compile. It leaves the disk cache alone.
5. **`DEEP_WASM_CACHE_DIR`**: an environment variable that, when set, is the disk AOT cache's directory in place of
   `~/.deepbuild/cache/wasm/`. The cache reads it when it first writes or reads an artifact. Each artifact the
   optimized tier compiles is one file under that directory (in any layout), written the first time its bytes are
   compiled; a cached artifact is read back only if the cache verifies it (the issue's digest) for these bytes, this
   wasmtime version and this engine's configuration, and otherwise the bytes are recompiled.
6. **Five new `bool` fields on `deep_sandbox_wasmtime::Faults`**, each a planted wrong engine, all `false` by default:
   - `engine_per_call`: AC1's twin, "a planted runner that creates a fresh `Engine` per call": each runner it makes
     builds a fresh `wasmtime::Engine` and loads or compiles the module for it, instead of reusing the shared one.
   - `fast_tier_drops_fuel`: AC3's twin: the fast tier runs the program without the rewrite's fuel (its fuel counter
     isn't charged, or a loop's charge is dropped), so a fuel trap comes late or never; the optimized tier is unchanged.
   - `fast_tier_drops_nan_canonicalization`: AC3's other twin: the fast tier lets a NaN result keep its payload or sign
     instead of the canonical NaN the rewrite and the Cranelift tier leave; the optimized tier is unchanged.
   - `aot_cache_skips_digest`: AC5's twin: the disk cache loads any artifact wasmtime will deserialize without checking
     that it is the artifact of these bytes, so another program's valid artifact runs in place of this one.
   A `Faults` value with any of these set is its own cache key, as the base's two planted fields are.
7. **`deep_logic::Planted::checkpoint_aliases_mutable_pages: bool`**: AC4's twin, "a planted checkpoint that aliases
   mutable pages across steps": a checkpoint shares a page with the live memory (or with a later checkpoint) instead of
   keeping the page as it was, so a later step's write to that page changes the checkpoint. The test sets the field
   directly; a `--planted` name for it is not needed here.

Existing surfaces read: `deep_sandbox_wasmtime::{Runner::sized, Faults, Call, Val, compiles, WASMTIME,
service::{Sandbox::run, Budget::of, Offsets}}`, `deep_canvas_sandbox::rewrite::{rewrite, rewrite_as, Faults, Mode,
FUEL, PAGES, TRAP, hash}`, `deep_logic::{piece::{check, History, Piece}, world::{World::{new, run, seek, deep_hashes,
checkpoint_steps, failed}, Record, track_of}, budget::cpu_ns, Planted}`, and the crates' own `wat`, `serde_json` and
`base64`.

## Criteria to tests

IDs are `scripts/proof-change.mjs`'s `criterionId`, computed from the live issue. Each test's name starts `ac<N>_`,
and each failure message starts with the ID (an `INCONCLUSIVE:` one with `INCONCLUSIVE: ` and then the ID).

| ID | Criterion | Test | What it reads and asserts | Wrong programs it fails |
|---|---|---|---|---|
| `#4371.d276c1b7` | AC1, re-instantiate a cached 1 MB module | `reinstantiate.rs`: `ac1_reinstantiating_a_cached_1_mb_rewritten_module_takes_under_100_us_p95` | A provider of 450 chained functions, rewritten to 1,061,274 bytes (asserted 1.0–1.2 MB). One `Runner::sized` compiles it and `gen(7)` gives its answer; 20 warm-up runners; then 200 `Runner::sized` calls are timed one by one. `compiles()` rises by 0 across the 200; the last runner gives the answer; p95 under 100 µs. | A runner that recompiles (`compiles()` rises), one that keeps a stale instance (wrong answer), and the base (p95 226 µs: a fresh `Store`, instance and memory each time) |
| `#4371.d276c1b7` | AC1, the planted runner | `reinstantiate_planted.rs`: `ac1_planted_engine_per_call_runner_fails_the_100_us_budget` | `Faults { engine_per_call: true }`: the first runner answers right, and 20 re-instantiations' p95 is at least 100 µs. | A plant that isn't wired (it would pass the budget, so this test fails) |
| `#4371.a5dafe82` | AC2, the fast tier cold | `fast_tier_cold.rs`: `ac2_a_cold_100_kb_provider_compiles_and_runs_on_the_fast_tier_under_2_ms_p95_with_no_cranelift_compile` | 50 distinct providers of 200 functions, each about 100 KB as written (asserted 100–110 KB) and never run before. Each `Sandbox::run(.., "provider", ..)` (the check-time path) is timed compile plus run, and must give its answer with no trap. `cranelift_compiles()` rises by 0 across the 50; p95 under 2 ms. Guard: two cold `Runner::tiered(.., Tier::Optimized)` raise `cranelift_compiles()` by exactly 2, so the counter counts. | A check-time path that still compiles with Cranelift; a counter that counts nothing; a fast tier that answers wrong |
| `#4371.e96985ed` | AC3, tier parity | `tier_parity.rs`: `ac3_the_fast_tier_leaves_what_the_cranelift_tier_leaves_on_the_238_fixtures_and_nan_payloads`, `ac3_the_fast_tier_steps_a_logic_program_as_the_cranelift_tier_steps_it` | 16 `tests/acceptance/238/fixtures/*.wat` programs read by path (subset pass, NaN, table call, both fuel cases, both stack cases, the seven engine trap kinds, a 65,536-entry table, the grid validator on `grid_twin.bin`) plus a NaN-payload program, rewritten, run once on each tier with offsets as written and once in the rewritten program: results, trap kind, function and offset, fuel left (`sandbox.fuel`), the trap code, and the whole memory must be equal. A logic program (`Mode::Logic`, 4 pages, f64 and i64 state, a page write a step, `memory.fill`) runs `init` and 120 steps on each tier: each step's memory, fuel, trap and page bitmap must be equal. | A fast tier that charges fuel differently, maps a trap to another kind, function or offset, leaves another NaN, or marks other pages |
| `#4371.e96985ed` | AC3, the planted tiers | `tier_parity_planted.rs`: `ac3_planted_fast_tier_drops_fuel_fails_the_parity_check_naming_a_fuel_program`, `ac3_planted_fast_tier_drops_nan_canonicalization_fails_the_parity_check_naming_a_nan_program` | The same comparisons with `fast_tier_drops_fuel`: a problem names `fuel_loop.wat`, and the logic steps differ. With `fast_tier_drops_nan_canonicalization`: a problem names `nan_payloads` or `nan.wat`. | A comparison that can't see fuel or NaN bits |
| `#4371.19d24ab0` | AC4, CoW checkpoints | `cow_checkpoints.rs`: `ac4_cow_checkpoints_of_a_16_mib_piece_over_1200_checkpoints_use_a_tenth_of_full_copies_memory_and_a_fifth_of_their_cpu` | One logic item, `budget.memory` 16 (MiB), `checkpoint.every` 1 and a 64 GiB ring budget so nothing thins; each step writes 3 of pages 1–255 plus the write page 0, so 4 pages. A world without the ring and one with it run 1,200 steps. The ring holds a checkpoint at each of steps 0–1,199. Memory: the ring's heap (a counting global allocator) and the process's resident growth (`ps -o rss`), each the ring run's less the bare run's; the larger is at most 10% of 1,200 × 16 MiB (hard). Six `World::seek`s (1,100, 1,199, 600, 601, 7, 0), each followed by a 60-step continuation probe: each full-state hash (`deep_hashes`) equals a straight run's. CPU (`cpu_ns`, this thread): the ring run less the bare run is at most 20% of 1,200 copies of a 16 MiB buffer timed in the test. | A checkpoint that copies memory (the base: 14.04%), one whose pages are lost or stale (a seek's or probe's hash differs), a ring that thins or skips steps |
| `#4371.19d24ab0` | AC4, the planted checkpoint | `cow_planted.rs`: `ac4_planted_checkpoint_that_aliases_mutable_pages_fails_the_continuation_probe` | `Planted { checkpoint_aliases_mutable_pages: true }` on the same piece and seeks: a problem names a continuation probe. | A probe that reads only the checkpoint's own step hash |
| `#4371.caf0e569` | AC5, the disk AOT cache | `aot_cache.rs`: `ac5_the_disk_aot_cache_rejects_corrupted_and_mismatched_artifacts_and_recompiles` | Two 20-function providers compile on the optimized tier with the in-memory cache dropped: each writes one new file under `DEEP_WASM_CACHE_DIR` and costs one Cranelift compile; run again with the in-memory cache dropped, each loads from disk with 0. Then the second program's artifact is replaced, one at a time, by: itself with a byte flipped in its middle, itself truncated to half, an empty file, itself with the first `49.0.5` (`WASMTIME`) in it changed, and the first program's valid artifact. Each time, a run with the in-memory cache dropped must not panic (`catch_unwind`), must not fail, must give the second program's answer, and must make exactly 1 Cranelift compile (the recompile). | A cache that panics or errors on a bad file, one that runs another program's artifact, one that never reads from disk, one that rejects nothing (0 compiles) |
| `#4371.caf0e569` | AC5, the planted cache | `aot_cache_planted.rs`: `ac5_planted_cache_that_skips_the_digest_runs_another_programs_artifact` | With `aot_cache_skips_digest`, the swapped artifact's case is a problem. | A check that can't tell a swapped artifact |

## Readings where the issue leaves a choice

- **"Re-instantiating a cached rewritten 1 MB WASM module" (AC1)** is one `Runner::sized` call for bytes the process
  has already compiled: the call a world makes for each item. "1 MB" is the rewritten bytes, the ones the engine
  compiles. The time includes everything the call does (a store, an instance, its memory), not only `instantiate`.
  The program is about 1 MB of code with one page of memory, so memory set-up doesn't dominate the reading.
- **"A planted runner that creates a fresh `Engine` per call fails the budget test"** is read by its result: the same
  200-runner budget, read over 20 runners, comes out at 100 µs or more. A fresh engine has to load or compile the
  module again for itself; it reaches the disk cache at best.
- **"Cold check-time execution of a 100 KB `gen@1` provider" (AC2)** is `Sandbox::run` in the role `provider`, the
  call sandbox@1's kit makes for a check, on bytes never run in the process. "100 KB" is the program as written. The
  issue's "or layout validator" is the same path in the role `validator`; one role is timed.
- **"Zero Cranelift compilation invoked"** is `cranelift_compiles()` across those 50 runs. The fast tier can be Winch
  inside wasmtime or wasmi; either way it adds nothing to that counter.
- **"Identical step hashes and trap codes" (AC3)** is read directly, not through the suites' hashes: equal results,
  trap kind, function and offset in both offset modes, fuel left, `sandbox.trap`, the whole memory after each call,
  and for a logic program each step's memory and page bitmap. A step hash is a function of those, so equal inputs to
  it can't give different hashes, and a difference names what differs.
- **"A planted tier that drops fuel or NaN canonicalization fails"** is two twins, each failing a test that names a
  program of its kind. A base probe (`BASE-FAILURE.txt`) ran the comparison with the base's own `wasmtime_fuel` engine
  on the fast side: it named `fuel_loop.wat` (offset 117 against 119) and `pass_subset.wat` (fuel left), so a dropped
  rewrite fuel counter is visible to it.
- **"16 MiB linear-memory logic piece modifying 4 pages/step over 1,200 checkpoints" (AC4)** is one item with
  `budget.memory` 16 and a checkpoint after each step, run 1,200 steps; three pages of program data and the item's
  write page, so four pages. "Full-memory copies" is 1,200 × 16 MiB for memory, and for CPU 1,200 copies of a 16 MiB
  buffer timed on this thread, not the base's ring (which already copies dirty pages only, between whole copies every
  8th checkpoint). The checkpoints' memory is the ring run's growth less a run without the ring, so the item's own
  memory and instance aren't counted. Heap and resident growth are both read so a page table built on `mmap` (outside
  the allocator) is counted.
- **"Byte-identical full-state hashes on seek/rollback"** is `deep_hashes` after `World::seek` to six checkpoints, at
  the ring's ends and middle and twice to adjacent steps, against a straight run's at the same step.
- **"A planted checkpoint that aliases mutable pages across steps fails the continuation probe"**: from each seek the
  world runs 60 more steps (#532's `PROBE_STEPS`) and its full-state hash must be the straight run's. A checkpoint
  sharing a page that a later step wrote restores that later write, which the continuation shows.
- **"Corrupted or version-mismatched artifacts" (AC5)**: four corruptions and a version mismatch made on the file the
  cache wrote, plus another program's valid artifact (the case a digest of the bytes catches, which wasmtime's own
  header checks don't). "Cleanly … without panicking or running unverified bytes" is: no panic, no error, the right
  answer, and exactly one Cranelift compile, so the artifact was rejected and the bytes recompiled.

## Not tested

The cache's eviction and size limit, concurrent processes writing one cache directory, the fast tier in the web
player, and the timing of a Cranelift compile. The full #238, #531, #532 and #547 suites on both tiers (Run them).

## Base runs

`BASE-FAILURE.txt` holds four runs at the base, `ee9e0bc53`, with the nine `[[test]]` entries above added for the runs
and removed after. Run 1: the seven `deep-sandbox-wasmtime` files; six fail to build, each naming its missing surface.
Run 2: `reinstantiate.rs` builds on the base and fails its budget, p95 226 µs. Run 3: the two `deep-logic` files;
`cow_planted.rs` fails to build. Run 4: `cow_checkpoints.rs` fails its memory assert at 14.04%. Two reverted probes are
recorded there too: the parity helpers on the base with its own planted engines, and AC4's seek and continuation
guards alone, which pass on the base.
