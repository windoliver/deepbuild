# Acceptance tests for #5771: a dependent chain through memory runs within the metering record

These were written first and blind. The job saw only issue #5771, the design and base commit `b46c5d447e`, and no
implementation existed. The implementing agent doesn't edit these files (AGENTS.md, Proof). A dispute goes to a
blind redraft of this job (design: Dogfooding).

## What was read

- Issue #5771 as of December 21, 2026: its body, its table of readings, Scope, two acceptance criteria and Proof. It
  has no comments.
- The design: `node scripts/design-section.mjs --issue 5771 --all` (Logic: sandbox), ADR 0100, ADR 0104 and ADR 0107
  for the method (no unit count taken from them as an expected value), AGENTS.md and GLOSSARY.md.
- The base, for surfaces only, never for expected values: `crates/deep-canvas-sandbox/src/rewrite.rs` (`rewrite_as`,
  `Faults`, `Mode`, `FUEL`, `hash`, `units`, `vector_units`), `src/check.rs` (`check`, `Limits`, `operator`),
  `crates/deep-logic/src/budget.rs` (`cpu_ns`, `ns_per_fuel`, `rests_on`), `deep_sandbox_wasmtime`'s `Runner` and
  `Call`, `scripts/proof-change.mjs` (`criterionId`), and the suites `5365/` and `5408-redraft-5364b/` for patterns.

## Files

| File | Criterion | Test | What it runs |
| --- | --- | --- | --- |
| `chains.rs` | 1 `#5771.4461eecb` | `criterion_4461eecb_a_dependent_pointer_chase_through_each_load_width_scalar_and_vector_runs_at_no_more_ns_a_fuel_unit_than_the_record_the_step_ceiling_divides_by` | A dependent pointer chase through each load of WebAssembly 2.0 and its fixed-width vectors, and a store read back by a load, over one 64 KiB page, on wasmtime, against the record the step ceiling divides by |
| `unchanged.rs` | 2 `#5771.1032d01f` | `criterion_1032d01f_every_seeded_program_without_a_load_or_store_rewrites_to_the_merge_bases_bytes_and_is_charged_its_fuel` | 300 seeded programs without a load or store, rewritten and run as a provider and as a logic item, against the merge base's recording |
| `base.json` | 2 | | The merge base's recording: the line `unchanged.rs` printed at `b46c5d447e`, one program a line |
| `twins.json`, `twins/` | 1 and 2 | | One planted wrong rewrite a criterion, as its wrong lines |
| `lane.json` | | | The suite runs alone, as `chains.rs` reads time; `chains.rs` is its timed file |
| `BASE-FAILURE.txt` | | | Each file run at the base, with the load, and criterion 2's twin |

## Criterion 1: the chains (`chains.rs`)

### The memory

The design at the base names no memory size for this reading. The issue reads its chains over "a permutation of one
64 KiB page so the core can't predict the next address", so this suite does the same: each program declares one page
(`(memory 1 1)`, 65,536 bytes) and an active data segment fills all of it with one cycle through every slot
(Sattolo's shuffle from a fixed xorshift seed), so a chase visits each slot once before it repeats and the next address
is never a stride. The page fits the L1 cache, as the issue says, so this is the fastest a chase through memory runs;
it is the size the issue read, not a bound on larger memories.

### Which loads, and how each chain reaches its next address

Every load instruction of WebAssembly 2.0 and its fixed-width vectors has a chain, and the issue's third row, a store
read back by a load, has one scalar and one lane chain. In each chase the next address comes only from the loaded
value, through the cheapest move back to an `i32`: none for an `i32` load, `i32.wrap_i64` for an `i64` load, a
`reinterpret` for a float load, and the narrowest lane `extract_lane` (`i32x4.extract_lane 0` where a 32-bit lane
holds it) for a vector load. A narrow load can't hold a whole address, so its slots are spread over the page and
the loaded value is shifted back by a constant:

| Layout | Slots | Stride | Held | Loads |
| --- | --- | --- | --- | --- |
| byte, unsigned | 256 | 256 | address >> 8, then `i32.const 8 i32.shl` | `i32.load8_u`, `i64.load8_u`, `v128.load8x8_u`, `v128.load8_splat`, `v128.load8_lane` |
| byte, signed | 128 | 512 | address >> 9, then `i32.const 9 i32.shl` | `i32.load8_s`, `i64.load8_s`, `v128.load8x8_s` |
| half, unsigned | 4096 | 16 | address | `i32.load16_u`, `i64.load16_u`, `v128.load16x4_u`, `v128.load16_splat`, `v128.load16_lane` |
| half, signed | 4096 | 16 | address >> 1, then `i32.const 1 i32.shl` | `i32.load16_s`, `i64.load16_s`, `v128.load16x4_s` |
| word | 4096 | 16 | address, as 8 little-endian bytes | `i32.load`, `i64.load`, `i64.load32_u`, `i64.load32_s`, `f32.load`, `f64.load`, `v128.load`, `v128.load32x2_u`, `v128.load32x2_s`, `v128.load32_splat`, `v128.load64_splat`, `v128.load32_zero`, `v128.load64_zero`, `v128.load32_lane`, `v128.load64_lane` |

A lane load takes its other lanes from a zero vector held in a local; only lane 0, the loaded one, is extracted. The
two store rows:

- `i32.store read back by i32.load`: `local.set $t local.get $p local.get $t i32.store local.get $p i32.load`;
- `v128.store32_lane read back by v128.load32_lane`: `local.set $v local.get $p local.get $v v128.store32_lane 0
  local.get $p local.get $v v128.load32_lane 0`,

where `$p` is an address that comes in at run time, so each level's value passes through memory.

### How each chain is read

ADR 0107's method: the function `chain(n: i32, a: i64, b: i64) -> i64` sets its held value from `a` and its zero
vector from `b`, both 0 and passed at run time, so the compiler folds neither. Its loop pushes the held value, applies
16 (400,000 iterations) or 64 (100,000 iterations) nested levels and sets it back. The program is rewritten by
`rewrite_as(…, Faults::default(), Mode::Logic)` and run on the optimized tier of `deep_sandbox_wasmtime::Runner`.

- ns a level: the least of 15 runs' thread CPU time (`deep_logic::budget::cpu_ns`) over the run's levels. The loop's
  own time stays in, which can only read high.
- Fuel a level: the fuel the run spent (`sandbox.fuel` before and after) less what the same function with no level
  spent, over its levels. So whatever the rewrite charges a level counts, the move back to an address included.
- ns a fuel unit: the first over the second, at each depth; the chain's reading is the slower depth's.

The bound is `deep_logic::budget::ns_per_fuel("app")`, the number the step ceiling divides by, as the checkout holds
it. The test prints each chain's reading at both depths with the memory size, the 1-minute load before and after it
(`sysctl -n vm.loadavg` on macOS, `/proc/loadavg` on Linux), the machine (`sysctl -n hw.model`) and its cores, and
the record. It fails naming each load above the record with its reading. A machine the record holds no reading of
(`budget::rests_on`) reads `INCONCLUSIVE`, never a pass; every Linux machine is one. It reads the rewrite's charge
and the record as the checkout holds them, so it doesn't choose how loads are bounded: units for loads or another
bound the design states both pass if the chains read within the record.

## Criterion 2: programs without a load or store (`unchanged.rs`)

A seeded generator (xorshift, seeds 0 to 299) writes programs of 1 to 12 statements in a loop of 1 to 40 iterations,
drawn from 40 kinds: integer add, subtract, `clz`, `eqz`, `extend8_s`, `extend16_s`, `extend_i32_s`, multiply,
divide, remainder, rotate, shift and comparison; `i32.popcnt` and `i64.ctz`; scalar float add, sub, div, sqrt, abs,
neg, trunc, demote, `f64.convert_i32_u`, `f64.convert_i32_s`, `i64.trunc_sat_f64_s` and `i32.trunc_sat_f64_s`; vector
`i8x16.popcnt`, `f64x2.add`, `f32x4.mul`, `i64x2.mul`, `f64x2.sqrt`, `f64x2.abs`, `v128.bitselect`, `v128.const`,
`i8x16.bitmask`, `v128.any_true`, `i16x8.sub_sat_u`, `i8x16.swizzle`, `i8x16.shuffle`, splats, `extract_lane` and
`replace_lane` over a `v128` local; `memory.fill` and `memory.copy`, which are neither a load nor a store; `if`,
`br_table`, `select`, a mutable `i64` global, a direct and an indirect call. Every program's loop adds with
`i32x4.add`. Each exports `memory`, `gen`, `init`, `step` and the globals a provider and a logic item read.

The test asserts, through wasmparser's `Operator`, that no instruction of a program is a load or a store of any
width (scalar or vector, lane loads and stores included), and that the subset check admits it. Then, for each
program, it records:

- `program`: the SHA-256 of the program as written;
- `provider`: the SHA-256 of `rewrite_as(…, Mode::Plain)` and the fuel `gen(seed)` spends on the optimized runner;
- `logic`: the same for `rewrite_as(…, Mode::Logic)` and `step(seed)`.

It compares the whole recording with `base.json`. Any program whose rewritten bytes or fuel differ fails, by seed,
with both sides. `base.json` is the `RECORDING` line the test printed under `DEEP_5771_RECORD=1` at the base
`b46c5d447e0ad02fe29c1e92ca28882592890ce3`, saved with a `commit` field naming it, one program a line. Without it the
file reads `BLOCKED` and never passes. The implementer never edits it; a later main that changes how these programs
are rewritten makes it stale, and a blind redraft records it again at the new merge base.

## The planted wrong rewrites

Criterion 1's is the issue's own. Criterion 2's is this job's. Each twin adds one line after `rewrite_as`'s signature
in `crates/deep-canvas-sandbox/src/rewrite.rs`, so the fault reaches every caller:

```rust
pub fn rewrite_as(bytes: &[u8], faults: Faults, mode: Mode) -> Result<Rewritten, String> {
    let faults = Faults { <field>: true, ..faults };
```

Keep that signature line as it is, or the twins go stale. The implementer adds the field `loads_one_unit` to
`rewrite::Faults`; `integer_add_two_units` is already there at the base and keeps its meaning:

| Field | Twin | What it does | It must fail |
| --- | --- | --- | --- |
| `loads_one_unit` | `loads-one-unit` | The rewrite charges every load and store, scalar and vector, 1 unit, as the merge base does, and bounds a chain through memory no other way. Every other instruction keeps the units the change gives it | `chains.rs` on a reference Mac, naming each load above the record and its reading |
| `integer_add_two_units` | `integer-add-two-units` | The rewrite charges `i32.add`, `i32.sub`, `i64.add` and `i64.sub` 2 units, as a change that moved a load's charge onto the address arithmetic around it would | `unchanged.rs`, naming the seeded programs |

## Wiring

The implementer adds this to `crates/deep-logic/Cargo.toml`. It is not in the base, and this job edits nothing
outside its folder. Both files use only the public APIs of `deep-logic` and of its own dependencies
(`deep-canvas-sandbox`, `deep-sandbox-wasmtime`, `wasmparser`, `wat`, `serde_json`); no new dependency.

```toml
[[test]]
name = "acceptance_5771_chains"
path = "../../tests/acceptance/5771/chains.rs"

[[test]]
name = "acceptance_5771_unchanged"
path = "../../tests/acceptance/5771/unchanged.rs"
```

## Run them

```sh
export CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0
sh scripts/lease cargo test --locked -p deep-logic --test acceptance_5771_chains --test acceptance_5771_unchanged --no-run
node scripts/throttle.mjs test --wait 60 -- cargo test --locked -p deep-logic --test acceptance_5771_unchanged
node scripts/throttle.mjs test --wait 60 -- cargo test --locked -p deep-logic --test acceptance_5771_chains -- --nocapture
```

`chains.rs` reads `PASS` or `FAIL` only on a reference Mac the record holds a reading of; elsewhere it prints its
readings and reads `INCONCLUSIVE`. `--nocapture` shows the readings on a pass; a failure shows them anyway.

## At the base

See `BASE-FAILURE.txt`. The base lacks the `[[test]]` entries, so for the base build two untracked one-line files
went into `crates/deep-logic/tests/`, each `include!`-ing one file of this folder, and were deleted afterwards.
Both files compiled with no warning. On the Spark (Linux) at a 1-minute load near 29, run b5771a:

- `unchanged.rs` printed the recording that became `base.json`, then passed against it. Its twin
  `integer-add-two-units` fails it on all 300 seeds.
- `chains.rs` read `INCONCLUSIVE`, as it must off a reference Mac; the record rests on Mac18,1 at 0.197 ns a fuel
  unit. There, 32 of its 33 chains read above that record at the base's 1 unit a load and store: `i32.load` at
  1.053 ns a fuel unit, the vector loads at 0.318 to 0.440, the lane store read back by a lane load at 0.321. That
  charge is what the twin `loads-one-unit` plants; the twin's field isn't on the base, so it wasn't laid. Its PASS
  or FAIL is the reference Mac's to read.
- `i32.store read back by i32.load` read within the record there (0.099, 0.596 ns a level), likely because the
  compiler forwards the stored value to the load; that row alone may not tell the twin from a fix on the Mac
  either. Every chase and the lane store row do.
