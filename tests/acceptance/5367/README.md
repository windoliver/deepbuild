# Acceptance tests for #5367: fuel bounds a step of dependent integer division, multiplication and integer-float conversion

These were written first and blind. The job saw only issue #5367, the design and base commit `fe5c2e690b`, and no
implementation existed. The implementing agent doesn't edit these files (AGENTS.md, Proof). A dispute goes to a
blind redraft of this job (design: Dogfooding).

## What was read

- Issue #5367 as of December 11, 2026: its table of six chains, Scope, two acceptance criteria, `Runs on:` and Proof.
- The design: `node scripts/design-section.mjs --issue 5367 --all` (Logic: work across steps; Logic: sandbox),
  AGENTS.md and GLOSSARY.md. There is no Oracle page for #5367 (`doneright/oracles/issues/5367.md` is a 404).
- The base, for surfaces only, never for expected values: `crates/deep-canvas-sandbox/src/rewrite.rs` (`rewrite_as`,
  `Faults`, `Mode`, `FUEL`, `hash`, `units`), `src/check.rs` (`check`, `Limits`, `operator`, `instruction_name`),
  `crates/deep-sandbox-wasmtime/src/lib.rs` (`Runner`, `Call`, `Val`), `crates/deep-logic/src/budget.rs` (`cpu_ns`,
  `ns_per_fuel`, `rests_on`), `crates/deep-logic/metering.json`, `crates/deep-logic/Cargo.toml`,
  `scripts/proof-runs.mjs` (`twinsOf`, `twinOverlay`), `scripts/proof-change.mjs` (`criterionId`),
  `scripts/lanes-lists.mjs` (`laneLists`), and the suites `5335/`, `3977/` and `238/` for patterns.

## Files

| File | Criterion | What it runs |
| --- | --- | --- |
| `chains.rs` (timed) | 1 `#5367.bcd356ab` | The six chains of the issue's table, nested, on this Mac's wasmtime, each against the record the step ceiling divides by |
| `unchanged.rs` | 2 `#5367.3f970547` | 300 seeded programs without an integer divide, remainder or multiply or a conversion between integers and floats, rewritten and run as a provider and as a logic item, against the merge base's recording |
| `base.json` | 2 | The merge base's recording: the line `unchanged.rs` printed at `fe5c2e690b`, one program a line |
| `twins.json`, `twins/` | 1 and 2 | One planted wrong rewrite a criterion, as its wrong lines |
| `lane.json` | | The suite runs alone; `chains.rs` is timed |
| `BASE-FAILURE.txt` | | Each file run once at the base, with the load |

## Criterion 1: the chains (`chains.rs`)

Each chain is nested as tightly as a program can write it, `x = op(…op(x, y)…, y)`. A function's loop runs 400,000
iterations; each iteration pushes `x`, applies 16 nested levels and sets `x` back. A level is `local.get $y` and the
instruction for `i64.rem_u`, `i32.div_u`, `i64.div_u` and `i32.mul`, and the pair itself, `i32.trunc_sat_f32_s` then
`f32.convert_i32_s`, or `i64.trunc_sat_f64_u` then `f64.convert_i64_u`, for the two conversion chains. The program is
rewritten by `rewrite_as(…, Faults::default(), Mode::Logic)` and run on the optimized tier of
`deep_sandbox_wasmtime::Runner` (Cranelift on wasmtime 49.0.5, the app's engine). The operands keep each chain on a
fixed value at full width: a 64-bit dividend below a divisor of 2^64 − 1 for the remainder, a divisor of 1 for the
divides, so the quotient keeps its full width, an odd multiplier, and an integral float for the pairs. The issue
doesn't name its probe's operands. With these, `i64.rem_u` reads 3.070 ns a level at the base where the table says
2.583, and the other five agree with the table (`BASE-FAILURE.txt`). A step of this program is one fuel bounds too,
so a charge calibrated to the table's 2.583 falls short of it.

- ns a level: the least of 15 runs' thread CPU time (`deep_logic::budget::cpu_ns`, the clock the metering benchmark
  reads), over 6,400,000 levels.
- Fuel a level: the fuel the run spent (`sandbox.fuel` before and after) less what the same loop with no level spent,
  over 6,400,000. So whatever the rewrite charges for a level's instructions counts, and the loop's own push, set,
  counter and branch don't.
- ns a fuel unit: the first over the second.

The issue's table divides an iteration's time by its whole fuel, the loop's 7 units included, which is what a nesting
of exactly 16 reads. A program can nest deeper, and the loop's share then goes to nothing, so the tightest a program
can write a chain is its levels' own fuel. This test reads that: at the base's 2 units a level, `i64.rem_u`'s 2.583 ns
an instruction reads 1.29 ns a fuel unit here, where the table says 1.060.

The bound is `deep_logic::budget::ns_per_fuel("app")`, the number `ceiling` divides by: the largest app reading of
`crates/deep-logic/metering.json` as the checkout holds it (0.25 at the base, on a Mac17,10). The test prints each
chain's reading with the 1-minute load before and after it (`sysctl -n vm.loadavg`), the Mac (`sysctl -n hw.model`)
and its cores, and fails naming each instruction above the record and its reading. A Mac the record holds no reading
of (`budget::rests_on`) reads `INCONCLUSIVE`, never a pass. Under load the reading is best effort, one reading, as
AGENTS.md says. Thread CPU time leaves out the time other processes take, but not a slower clock under load.

The test reads the rewrite's charge and the record as the checkout holds them, so it doesn't choose between the
Scope's two ways, nor how many units, nor which other instructions of the named families are charged. The issue's own
twin, the table's instructions at 1 unit each, fails only where the bound is met by what the rewrite charges.

## Criterion 2: programs without one of these instructions (`unchanged.rs`)

A seeded generator writes 300 programs (seeds 0 to 299) of 1 to 12 statements in a loop of 1 to 40 iterations, drawn
from 27 kinds: integer add, subtract, xor, rotates, shifts and popcount of both widths, `i32.wrap_i64` and
`i64.extend_i32_u`, loads and stores, `memory.fill`, `memory.copy`, `if`, `br_table`, direct and indirect calls, a
mutable global, `select`, integer vector add, subtract, splat and extract (`v128.load`, `v128.store`), and float
arithmetic of both widths: add, sub, mul, div, sqrt, abs, neg, min, max, floor, ceil, nearest, copysign, demote,
promote, `f64.lt`, `f64.store` and `f32.load`.

The programs leave out every instruction of the families the Scope names, so whichever of them an implementer
charges, none is here: every integer divide and remainder, every integer multiply, scalar or vector (`mul`, `extmul`,
`q15mulr`, `dot`), and every conversion between integers and floats, scalar or vector (`convert`, an integer
`trunc` or `trunc_sat`, and `reinterpret`). The test asserts that no instruction's text name is one of these and that
the subset check admits each program. Then, for each program, it records:

- `program`: the SHA-256 of the program as written;
- `provider`: the SHA-256 of `rewrite_as(…, Mode::Plain)` and the fuel `gen(seed)` spends on the optimized runner;
- `logic`: the same for `rewrite_as(…, Mode::Logic)` and `step(seed)`.

It prints the whole recording as one JSON line and compares it with `base.json`. Any program whose rewritten bytes or
fuel differ fails, by seed, with both sides.

`base.json` is that line, printed by one run at the base `fe5c2e690bedc82f8401154dbf9e04985882cbdb` and saved with a
`commit` field naming it, one program a line: `{"commit": "<sha>", "programs": [...]}`. Without it the file reads
`BLOCKED` and never passes. The implementer never edits it. A later main that changes how these programs are
rewritten makes it stale, and a blind redraft records it again at the new merge base.

## The planted wrong rewrites

The issue names criterion 1's: a rewrite that charges the table's instructions 1 unit each. Criterion 2's is this
job's. Each twin adds one line after `rewrite_as`'s signature in `crates/deep-canvas-sandbox/src/rewrite.rs`, so the
fault reaches every caller:

```rust
pub fn rewrite_as(bytes: &[u8], faults: Faults, mode: Mode) -> Result<Rewritten, String> {
    let faults = Faults { <field>: true, ..faults };
```

Keep that signature line as it is, or the twins go stale.

**These names are this job's invention.** The implementer adds exactly these `bool` fields to `rewrite::Faults`, or a
dispute goes to a blind redraft:

| Field | Twin | What it does | It must fail |
| --- | --- | --- | --- |
| `divide_multiply_convert_one_unit` | `divide-multiply-convert-one-unit` | The rewrite charges `i64.rem_u`, `i32.div_u`, `i64.div_u`, `i32.mul`, `i32.trunc_sat_f32_s`, `f32.convert_i32_s`, `i64.trunc_sat_f64_u` and `f64.convert_i64_u` 1 unit each, as the merge base does | `chains.rs`, naming each instruction and its reading |
| `integer_add_two_units` | `integer-add-two-units` | The rewrite charges each `i32.add`, `i32.sub`, `i64.add` and `i64.sub` 2 units, as a charge keyed on every integer arithmetic instruction would | `unchanged.rs`, naming the seeded programs |

## Wiring

The implementer adds this to `crates/deep-logic/Cargo.toml`. It is not in the base, and this job edits nothing
outside its folder. Both files use only the public APIs of `deep-logic` and of its own dependencies
(`deep-canvas-sandbox`, `deep-sandbox-wasmtime`, `wasmparser`, `wat`, `serde_json`).

```toml
[[test]]
name = "acceptance_5367_chains"
path = "../../tests/acceptance/5367/chains.rs"

[[test]]
name = "acceptance_5367_unchanged"
path = "../../tests/acceptance/5367/unchanged.rs"
```

## Run them

```sh
export PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0
scripts/lease cargo test --locked -p deep-logic --test acceptance_5367_chains --test acceptance_5367_unchanged --no-run
node scripts/throttle.mjs test --wait 60 -- cargo test --locked -p deep-logic --test acceptance_5367_unchanged
node scripts/throttle.mjs test --wait 60 -- cargo test --locked -p deep-logic --test acceptance_5367_chains -- --nocapture
```

The dev profile builds `deep-logic`, `deep-sandbox-wasmtime`, wasmtime and Cranelift at `opt-level = 3`, and the
chains' machine code is Cranelift's either way, so the dev build reads what the release one would. `--nocapture` shows
the chains' readings on a pass; a failure shows them anyway.

## At the base

See `BASE-FAILURE.txt`. The base lacks the `[[test]]` entries. So for the base build, two untracked one-line files went
into `crates/deep-logic/tests/`, each `include!`-ing one file of this folder, built through cargo's own discovery,
and then deleted. Nothing in the crate was edited.

Both files compiled at the base with no warning. One test grant, requested at a 1-minute load of 74 and granted 43
minutes later, ran them at a 1-minute load of 18.8:

- `chains.rs` fails at the base for the expected reason. All six chains read above the record's 0.25 ns a fuel unit,
  each named with its reading: `i64.rem_u` 1.535, `i32.div_u` 0.815, `i64.div_u` 0.831, `i32.mul` 0.352, the f32
  pair 1.431, the f64 pair 1.426, each at 2 fuel a level.
- `unchanged.rs` printed the recording that became `base.json`, then passed against it at the base, as a regression
  check must. Its proof is its twin and mutants of the change's lines.
