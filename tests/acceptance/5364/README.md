# Acceptance tests for #5364: a metering benchmark the scalar float and vector units don't reach

These were written first and blind. The job saw only issue #5364, the design and base commit `dd5bb7de3a`, and no
implementation existed. The implementing agent doesn't edit these files (AGENTS.md, Proof). A dispute goes to a
blind redraft of this job (design: Dogfooding).

## What was read

- Issue #5364 as of December 16, 2026: its body, Scope, two acceptance criteria, `Runs on:` and Proof. It has no
  comments.
- The design: `node scripts/design-section.mjs --issue 5364 --all` (Logic: work across steps; Logic: sandbox), ADR
  0094 and ADR 0095 for the chains they list and their method (no unit count or reading taken from them as an
  expected value), AGENTS.md and GLOSSARY.md.
- The base, for surfaces only, never for expected values: `crates/deep-logic/src/budget.rs` (`METER`, `meter`,
  `metered`, `cpu_ns`, `METERING`, `ns_per_fuel`, `rests_on`), `crates/deep-logic/metering.json`,
  `benchmarks/logic.mjs`, `crates/deep-canvas-sandbox/src/rewrite.rs` (`rewrite_as`, `Faults`, `Mode`, `FUEL`,
  `units`), `src/check.rs` (`operator`), `crates/deep-sandbox-wasmtime/src/lib.rs` (`Runner`, `Call`),
  `scripts/proof-change.mjs` (`criterionId`), and the suites `5335/`, `5365/` and `5367/` for patterns.

## Files

| File | Criterion | Test | What it runs |
| --- | --- | --- | --- |
| `fuel.rs` | 1 `#5364.f78194e1` | `criterion_f78194e1_the_metering_benchmark_holds_no_instruction_adr_0094_or_0095_charges_and_spends_the_same_fuel_under_their_units_and_at_one_unit` | The benchmark and its twin as `budget::meter()` gives them: no instruction ADR 0094 or 0095 charges, and the same fuel a step under four unit choices |
| `fuel.rs` | 1 `#5364.f78194e1` | `criterion_f78194e1_every_reading_of_the_metering_record_holds_the_fuel_the_metering_benchmark_and_its_twin_spend_now` | Each reading of `metering.json` against the fuel `budget::metered()` reads now |
| `reading.rs` (timed) | 1 `#5364.f78194e1` | `criterion_f78194e1_the_metering_benchmark_read_now_on_a_reference_mac_reads_within_a_tenth_of_that_macs_reading_in_the_record` | The benchmark read now on a reference Mac, against that Mac's reading in the record |
| `chains.rs` (timed) | 2 `#5364.fbfc22d0` | `criterion_fbfc22d0_a_nested_dependent_chain_of_each_scalar_float_and_vector_instruction_adr_0094_and_0095_list_runs_at_no_more_ns_a_fuel_unit_than_the_record` | A nested dependent chain of each instruction ADR 0095's and ADR 0094's tables list, against the record the step ceiling divides by |
| `twins.json`, `twins/` | 1 and 2 | | One planted wrong program a criterion, as its wrong lines |
| `lane.json` | | | The suite runs alone; `chains.rs` and `reading.rs` are timed |
| `BASE-FAILURE.txt` | | | Each file run once at the base, with the load |

## Criterion 1: the benchmark and the record

"The fuel is the same whatever units ADR 0094 and 0095 give" is read two ways, in one test (`fuel.rs`):

- Neither the benchmark's program nor its one-iteration twin's, as `budget::meter()` puts them in their pieces, holds
  an instruction ADR 0094 or 0095 charges: no vector instruction (`check::operator`'s proposal holds `simd`), and none
  of `add`, `sub`, `mul`, `div`, `sqrt`, `min`, `max`, `ceil`, `floor`, `trunc`, `nearest`, `abs`, `neg` and
  `copysign` of `f32` and `f64`, `f32.demote_f64` or `f64.promote_f32`. Such a program's fuel can't change with those
  units, whatever they are.
- Each program, rewritten by `rewrite_as(…, Mode::Logic)` and run one step on `deep_sandbox_wasmtime::Runner`, spends
  the same fuel under the units the checkout gives, with every scalar float instruction at 1 unit
  (`Faults::scalar_float_one_unit`), with every vector float lane instruction at 2
  (`Faults::vector_float_two_units`), and with both. Both fields are on the base.

The issue's Scope also asks that the benchmark's instructions all charge one unit. The criterion names only ADR 0094's
and 0095's units, so ADR 0096's integer units aren't held here.

"The record is its reading on the reference Mac" is read two ways too:

- `fuel.rs`: each reading of `crates/deep-logic/metering.json` holds, in `fuel.bench` and `fuel.twin`, the fuel a step
  of the benchmark and of its twin spend now, as `budget::metered()` reads them, the numbers `benchmarks/logic.mjs`
  writes there. A record read from another benchmark, or from this one under other units, holds other fuel. This
  test runs on any machine.
- `reading.rs` (timed): on a Mac the record holds a reading of, the median of 5 readings of `budget::metered()` (as
  `benchmarks/logic.mjs` takes the median of its 5) comes within a tenth of that Mac's `ns_per_fuel.app` in the
  record. It prints the readings, their fuel, the 1-minute load before and after and the Mac. On any other machine it
  reads `INCONCLUSIVE`, never a pass; every Linux machine is one. The tenth is this job's: the issue's own case, a
  re-read near 0.14 against a record of 0.25, is 44% off. A reading under heavy load is best effort, one reading, as
  AGENTS.md says. The web reading in headless Chrome isn't timed here.

## Criterion 2: the chains (`chains.rs`)

### Which chains "ADR 0094 and 0095 list" covers

- ADR 0095's table, each instruction of each row a chain of its own: `add`, `sub`, `mul`, `div`, `min`, `max`,
  `copysign`, `sqrt`, `ceil`, `floor`, `trunc`, `nearest`, `abs` and `neg` of `f32` and of `f64` (28 chains), and
  `f64.promote_f32` after `f32.demote_f64` as one pair, as its table reads it.
- ADR 0094's table, its nine rows as #5365's suite reads them: `i32x4.add`, `i16x8.add_sat_s`, `f32x4.sub`,
  `f32x4.nearest`, `f32x4.div`, `i32x4.dot_i16x8_s`, `i8x16.all_true` after `i32x4.splat`, `i32x4.extract_lane 0` after
  `i32x4.splat`, and `i64x2.mul`.

### How each chain is built and read

ADR 0095's method, the tightest chain a program can write: the function `chain(n: i32, a: i64, b: i64) -> i64` holds
`x` and `y` of the chain's type, set before the loop from the bits of `a` and `b`, so no operand is a constant the
compiler could fold. Its loop runs 400,000 iterations; each pushes `x`, applies 16 nested levels (`local.get $y
f32.add` for a binary instruction, `f64.sqrt` for a unary one) and sets `x` back. Operands keep every float a normal
number: `add` 1.0 plus 0.001, `sub` 1000.0 less 0.001, `mul` and `div` 1.0 by 1.0000001, `min` 1.5 and 2.5, `max` 1.5
and 0.5, `copysign` 1.5 and −2.0, `sqrt` from 2.0, the roundings from 2.5, `abs` and `neg` from −1.5, the pair from
1.5. The program is rewritten by `rewrite_as(…, Faults::default(), Mode::Logic)`, which adds each NaN
canonicalization, and run on the optimized tier of `deep_sandbox_wasmtime::Runner` (Cranelift on wasmtime 49.0.5).

- ns a level: the least of 15 runs' thread CPU time (`deep_logic::budget::cpu_ns`), over 6,400,000 levels.
- Fuel a level: the fuel the run spent (`sandbox.fuel` before and after) less what the same function with no level
  spent, over 6,400,000.
- ns a fuel unit: the first over the second.

The bound is `deep_logic::budget::ns_per_fuel("app")`, the record the step ceiling divides by, as the checkout holds
it: the new record once the change lands. The test prints each chain's reading with the 1-minute load before and
after it, the machine and its cores, and fails naming each instruction above the record with its reading. A machine
the record holds no reading of (`budget::rests_on`) reads `INCONCLUSIVE`, never a pass. It reads the rewrite's charge
and the record as the checkout holds them, so it doesn't choose how many units any class takes.

## The planted wrong programs

| Twin | Criterion | Where | What it does | It must fail |
| --- | --- | --- | --- | --- |
| `meter-with-floats` | 1 | `crates/deep-logic/src/budget.rs`, after `pub fn meter() -> [Value; 2] {` | `meter()` returns the base's benchmark, which holds `f64.mul`, `f64.add`, `f64.sqrt` and `f64.div`, at 100,000 iterations and its one-iteration twin | `fuel.rs`: both tests, naming the float instructions, the fuel that changes with the units and the readings whose fuel differs |
| `scalar-float-one-unit` | 2 | `crates/deep-canvas-sandbox/src/rewrite.rs`, after `rewrite_as`'s signature | The rewrite charges each scalar float instruction 1 unit (`Faults::scalar_float_one_unit`, already on the base) | `chains.rs` on a reference Mac, naming each scalar float chain above the record |

`meter-with-floats` calls `calibration(wat: &str, fuel: i64) -> Value`, and finds `pub fn meter() -> [Value; 2] {`;
keep both as they are, or the twin goes stale. `scalar-float-one-unit` finds `pub fn rewrite_as(bytes: &[u8], faults:
Faults, mode: Mode) -> Result<Rewritten, String> {`. No new `Faults` field is needed: `scalar_float_one_unit` and
`vector_float_two_units` are both on the base and keep their meaning.

## Wiring

The implementer adds this to `crates/deep-logic/Cargo.toml`. It is not in the base, and this job edits nothing
outside its folder. The files use only the public APIs of `deep-logic` and of its own dependencies
(`deep-canvas-sandbox`, `deep-sandbox-wasmtime`, `wasmparser`, `wat`, `serde_json`, `base64`), so no
`scripts/repo-rules.json` entry is needed.

```toml
[[test]]
name = "acceptance_5364_fuel"
path = "../../tests/acceptance/5364/fuel.rs"

[[test]]
name = "acceptance_5364_reading"
path = "../../tests/acceptance/5364/reading.rs"

[[test]]
name = "acceptance_5364_chains"
path = "../../tests/acceptance/5364/chains.rs"
```

## Run them

```sh
export CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0
sh scripts/lease cargo test --locked -p deep-logic --test acceptance_5364_fuel --test acceptance_5364_reading --test acceptance_5364_chains --no-run
node scripts/throttle.mjs test --wait 60 -- cargo test --locked -p deep-logic --test acceptance_5364_fuel
node scripts/throttle.mjs test --wait 60 -- cargo test --locked -p deep-logic --test acceptance_5364_reading -- --nocapture
node scripts/throttle.mjs test --wait 60 -- cargo test --locked -p deep-logic --test acceptance_5364_chains -- --nocapture
```

`reading.rs` and `chains.rs` read `PASS` or `FAIL` only on a reference Mac the record holds a reading of; elsewhere
they print their readings and read `INCONCLUSIVE`. `--nocapture` shows the readings on a pass; a failure shows them
anyway.

## At the base

See `BASE-FAILURE.txt`.
