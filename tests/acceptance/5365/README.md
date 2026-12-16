# Acceptance tests for #5365: vector float lanes run within the metering record

These were written first and blind. The job saw only issue #5365, the design and base commit `b4a7767487`, and no
implementation existed. The implementing agent doesn't edit these files (AGENTS.md, Proof). A dispute goes to a
blind redraft of this job (design: Dogfooding).

## What was read

- Issue #5365 as of December 15, 2026: its body, Scope, two acceptance criteria, `Runs on:` and Proof. It has no
  comments.
- The design: `node scripts/design-section.mjs --issue 5365 --all` (Logic: sandbox), ADR 0094, ADR 0095 and ADR 0096
  for the method (no unit count taken from them as an expected value), AGENTS.md.
- The base, for surfaces only, never for expected values: `crates/deep-canvas-sandbox/src/rewrite.rs` (`rewrite_as`,
  `Faults`, `Mode`, `FUEL`, `hash`, `units`), `src/check.rs` (`check`, `Limits`, `operator`),
  `crates/deep-logic/src/budget.rs` (`cpu_ns`, `ns_per_fuel`, `rests_on`), `crates/deep-logic/metering.json`,
  `scripts/proof-runs.mjs` (`twinsOf`, `twinOverlay`), `scripts/proof-change.mjs` (`criterionId`), and the suites
  `5408/`, `5367/` and `5367-redraft-5408/` for patterns.

## Files

| File | Criterion | Test | What it runs |
| --- | --- | --- | --- |
| `chains.rs` | 1 `#5365.058838c2` | `criterion_058838c2_a_nested_dependent_chain_of_each_vector_instruction_adr_0094_measured_runs_at_no_more_ns_a_fuel_unit_than_the_record_the_step_ceiling_divides_by` | A nested dependent chain of each vector instruction ADR 0094's table names, on wasmtime, against the record the step ceiling divides by |
| `unchanged.rs` | 2 `#5365.5c0bb7ec` | `criterion_5c0bb7ec_every_seeded_program_without_a_vector_instruction_rewrites_to_the_merge_bases_bytes_and_is_charged_its_fuel` | 300 seeded programs without a vector instruction, rewritten and run as a provider and as a logic item, against the merge base's recording |
| `base.json` | 2 | | The merge base's recording: the line `unchanged.rs` printed at `b4a7767487`, one program a line |
| `twins.json`, `twins/` | 1 and 2 | | One planted wrong rewrite a criterion, as its wrong lines |
| `lane.json` | | | The suite runs alone, as `chains.rs` reads time |
| `BASE-FAILURE.txt` | | | Each file run at the base, with the load, and criterion 2's twin |

## Criterion 1: the chains (`chains.rs`)

### Which instructions "ADR 0094 measured" covers

ADR 0094 says it measured 65 vector instructions but names only the nine rows of its table. Those rows are the
instructions this suite reads, one chain a row, so a chain exists for each of ADR 0094's four classes:

| Chain | ADR 0094 class at the base | One level, as written |
| --- | --- | --- |
| `i32x4.add` | 1 | `local.get $y i32x4.add` |
| `i16x8.add_sat_s` | 1 | `local.get $y i16x8.add_sat_s` |
| `f32x4.sub` | 2 | `local.get $y f32x4.sub` |
| `f32x4.nearest` | 2 | `f32x4.nearest` |
| `f32x4.div` | 2 | `local.get $y f32x4.div` |
| `i32x4.dot_i16x8_s` | 2 | `local.get $y i32x4.dot_i16x8_s` |
| `i8x16.all_true` after `i32x4.splat` | 3, 3 | `i32x4.splat i8x16.all_true` |
| `i32x4.extract_lane 0` after `i32x4.splat` | 3, 3 | `i32x4.splat i32x4.extract_lane 0` |
| `i64x2.mul` | 9 | `local.get $y i64x2.mul` |

The issue's criterion asks for each instruction ADR 0094 measured, not only class 2, and its Scope recalibrates the
vector classes, so all nine are held to the record. The two moves between lanes and scalars are read as ADR 0094's
table reads them, as a pair with `i32x4.splat`, since a dependent chain of either alone can't be written.

### How each chain is built

ADR 0095's method, the tightest chain a program can write: the function `chain(n: i32, a: i64, b: i64) -> i64` holds
`x` (a `v128`, or an `i32` for the two pairs) and `y` (a `v128`). Before its loop it sets `x` to `i64x2.splat(a)`
(`i32.wrap_i64(a)` for the pairs) and `y` to `i64x2.splat(b)`, so no operand is a constant the compiler could fold.
Its loop runs 400,000 iterations; each pushes `x`, applies 16 nested levels and sets `x` back, so each level adds
itself and at most one `local.get`. Operands: `f32x4.sub` 1000.0 less 0.001 a level, `f32x4.div` 1.0 over
1.0000001, `f32x4.nearest` from 2.5, so every float lane stays a normal number; the integer chains start from small
values and odd multipliers. The program is rewritten by `rewrite_as(…, Faults::default(), Mode::Logic)`, which adds
each lane's NaN canonicalization, and run on the optimized tier of `deep_sandbox_wasmtime::Runner`.

### How ns a fuel unit is computed

- ns a level: the least of 15 runs' thread CPU time (`deep_logic::budget::cpu_ns`), over 6,400,000 levels. The
  loop's own time stays in, which can only read high.
- Fuel a level: the fuel the run spent (`sandbox.fuel` before and after) less what the same function with no level
  spent, over 6,400,000. So whatever the rewrite charges a level counts, the `local.get` included, and the loop's own
  fuel doesn't.
- ns a fuel unit: the first over the second.

The bound is `deep_logic::budget::ns_per_fuel("app")`, the number the step ceiling divides by, as the checkout holds
it. The test prints each chain's reading with the 1-minute load before and after it (`sysctl -n vm.loadavg` on
macOS, `/proc/loadavg` on Linux), the machine (`sysctl -n hw.model` on macOS) and its cores, and the record. It fails
naming each instruction above the record with its reading. A machine the record holds no reading of
(`budget::rests_on`) reads `INCONCLUSIVE`, never a pass; every Linux machine is one. It reads the rewrite's charge and
the record as the checkout holds them, so it doesn't choose how many units any class takes.

## Criterion 2: programs without a vector instruction (`unchanged.rs`)

A seeded generator (xorshift, seeds 0 to 299) writes programs of 1 to 12 statements in a loop of 1 to 40 iterations,
drawn from 40 scalar kinds: integer add, subtract, and, or, xor, rotates, shifts and comparisons of both widths, loads
and stores (`i64.store16` among them), `memory.fill`, `memory.copy`, `if`, `br_table`, direct and indirect calls, a
mutable `i64` global, `select`, scalar float arithmetic, rounding, `min`, `max`, `copysign`, `abs`, `neg`, `sqrt`,
`demote` and `promote`, ADR 0096's `i32.mul`, `i64.div_s`, `i64.rem_u`, `f64.convert_i32_s`, `i32.trunc_sat_f64_s` and
`i64.reinterpret_f64`, `i32.popcnt`, `i64.ctz`, `i32.clz`, `i32.eqz`, `i32.wrap_i64`, `i64.extend_i32_s`,
`i32.extend8_s` and `i32.extend16_s`. Each program exports `memory`, `gen`, `init`, `step` and the globals a provider
and a logic item read.

The test asserts that no instruction of a program is a vector one (`check::operator`'s proposal holds `simd`) and that
the subset check admits it. Then, for each program, it records:

- `program`: the SHA-256 of the program as written;
- `provider`: the SHA-256 of `rewrite_as(…, Mode::Plain)` and the fuel `gen(seed)` spends on the optimized runner;
- `logic`: the same for `rewrite_as(…, Mode::Logic)` and `step(seed)`.

It prints the whole recording as one JSON line and compares it with `base.json`. Any program whose rewritten bytes or
fuel differ fails, by seed, with both sides. `base.json` is that line, printed by one run at the base
`b4a77674874a1fb32e95aedc2ff9b5a1c6868fe4` and saved with a `commit` field naming it. Without it the file reads
`BLOCKED` and never passes. The implementer never edits it; a later main that changes how these programs are
rewritten makes it stale, and a blind redraft records it again at the new merge base.

## The planted wrong rewrites

Criterion 1's is the issue's own. Criterion 2's is this job's. Each twin adds one line after `rewrite_as`'s signature
in `crates/deep-canvas-sandbox/src/rewrite.rs`, so the fault reaches every caller:

```rust
pub fn rewrite_as(bytes: &[u8], faults: Faults, mode: Mode) -> Result<Rewritten, String> {
    let faults = Faults { <field>: true, ..faults };
```

Keep that signature line as it is, or the twins go stale. The implementer adds the field `vector_float_two_units` to
`rewrite::Faults`; `scalar_float_one_unit` is already there at the base (#5335's) and keeps its meaning:

| Field | Twin | What it does | It must fail |
| --- | --- | --- | --- |
| `vector_float_two_units` | `vector-float-two-units` | The rewrite charges each instruction of ADR 0094's class 2 2 units, as the merge base does: `add`, `sub`, `mul`, `div`, `sqrt`, `min`, `max`, `ceil`, `floor`, `trunc` and `nearest` of `f32x4` and `f64x2`, `f32x4.demote_f64x2_zero`, `f64x2.promote_low_f32x4` and `i32x4.dot_i16x8_s`. Every other instruction keeps the units the change gives it | `chains.rs` on a reference Mac, naming each class 2 instruction above the record and its reading |
| `scalar_float_one_unit` | `scalar-float-one-unit` | The rewrite charges each scalar float instruction 1 unit, as a change that moved the float lanes' charge onto the scalar float path, or the other way round, would | `unchanged.rs`, naming the seeded programs |

## Wiring

The implementer adds this to `crates/deep-logic/Cargo.toml`. It is not in the base, and this job edits nothing
outside its folder. Both files use only the public APIs of `deep-logic` and of its own dependencies
(`deep-canvas-sandbox`, `deep-sandbox-wasmtime`, `wasmparser`, `wat`, `serde_json`).

```toml
[[test]]
name = "acceptance_5365_chains"
path = "../../tests/acceptance/5365/chains.rs"

[[test]]
name = "acceptance_5365_unchanged"
path = "../../tests/acceptance/5365/unchanged.rs"
```

## Run them

```sh
export PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0
sh scripts/lease cargo test --locked -p deep-logic --test acceptance_5365_chains --test acceptance_5365_unchanged --no-run
node scripts/throttle.mjs test --wait 60 -- cargo test --locked -p deep-logic --test acceptance_5365_unchanged
node scripts/throttle.mjs test --wait 60 -- cargo test --locked -p deep-logic --test acceptance_5365_chains -- --nocapture
```

`chains.rs` reads `PASS` or `FAIL` only on a reference Mac the record holds a reading of; elsewhere it prints its
readings and reads `INCONCLUSIVE`. `--nocapture` shows the readings on a pass; a failure shows them anyway.

## At the base

See `BASE-FAILURE.txt`. The base lacks the `[[test]]` entries, so for the base build two untracked one-line files
went into `crates/deep-logic/tests/`, each `include!`-ing one file of this folder, and were deleted afterwards. Both
files compiled with no warning. On a Mac17,10 at a 1-minute load near 17:

- `unchanged.rs` printed the recording that became `base.json`, then passed against it. Its twin
  `scalar-float-one-unit` fails it on 235 of 300 seeds.
- `chains.rs` failed, naming every class 2 chain above the record (`f32x4.sub` 0.542, `f32x4.nearest` 0.834,
  `f32x4.div` 0.876, `i32x4.dot_i16x8_s` 0.392 ns a fuel unit against 0.25). The base charges class 2 2 units, which is
  what the twin `vector-float-two-units` plants, so this is how that twin fails; the twin's field isn't on the base, so
  it wasn't laid.
- Three more chains read above the record at the base: `i16x8.add_sat_s` (class 1) at 0.349 and both moves between
  lanes and scalars (class 3) at 0.630 and 0.386. The criterion asks for each instruction ADR 0094 measured, so these
  must come within the record too. `i32x4.add` (0.235) and `i64x2.mul` (0.232) read within it.
