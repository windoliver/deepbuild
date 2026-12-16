# Acceptance tests for #5408: fuel bounds a step of a nested popcnt or ctz chain

These were written first and blind. The job saw only issue #5408, the design and base commit `5f4657f3b4`, and no
implementation existed. The implementing agent doesn't edit these files (AGENTS.md, Proof). A dispute goes to a
blind redraft of this job (design: Dogfooding).

## What was read

- Issue #5408 as of December 13, 2026: its table of three chains, Scope, two acceptance criteria, `Runs on:` and
  Proof.
- The design: `node scripts/design-section.mjs --issue 5408 --all` (Logic: work across steps; Logic: sandbox),
  ADR 0095 and ADR 0096, AGENTS.md and GLOSSARY.md.
- The base, for surfaces only, never for expected values: `crates/deep-canvas-sandbox/src/rewrite.rs` (`rewrite_as`,
  `Faults`, `Mode`, `FUEL`, `hash`, `units`), `src/check.rs` (`check`, `Limits`, `operator`),
  `crates/deep-logic/src/budget.rs` (`cpu_ns`, `ns_per_fuel`, `rests_on`), `crates/deep-logic/metering.json`,
  `scripts/proof-runs.mjs` (`twinsOf`, `twinOverlay`), `scripts/proof-change.mjs` (`criterionId`), and the suites
  `5367/` and `5335-redraft-5409/` for patterns.

## Files

| File | Criterion | What it runs |
| --- | --- | --- |
| `chains.rs` | 1 `#5408.32cdb687` | Nested chains of `i32.popcnt`, `i64.popcnt`, `i32.ctz` and `i64.ctz` on wasmtime, each against the record the step ceiling divides by |
| `unchanged.rs` | 2 `#5408.6998cf51` | 300 seeded programs without a unary scalar integer instruction the Scope names, rewritten and run as a provider and as a logic item, against the merge base's recording |
| `base.json` | 2 | The merge base's recording: the line `unchanged.rs` printed at `5f4657f3b4`, one program a line |
| `twins.json`, `twins/` | 1 and 2 | One planted wrong rewrite a criterion, as its wrong lines |
| `lane.json` | | The suite runs alone, as `chains.rs` reads time |
| `BASE-FAILURE.txt` | | Each file run once at the base, with the load |

## Criterion 1: the chains (`chains.rs`)

Each chain is `x = op(…op(x)…)`: a function's loop runs 400,000 iterations, and each pushes `x`, applies 16 nested
levels of the instruction and sets `x` back. The program is rewritten by
`rewrite_as(…, Faults::default(), Mode::Logic)` and run on the optimized tier of `deep_sandbox_wasmtime::Runner`.

- ns a level: the least of 15 runs' thread CPU time (`deep_logic::budget::cpu_ns`), over 6,400,000 levels.
- Fuel a level: the fuel the run spent (`sandbox.fuel` before and after) less what the same loop with no level spent,
  over 6,400,000. So whatever the rewrite charges a level counts, and the loop's own fuel doesn't.
- ns a fuel unit: the first over the second.

The bound is `deep_logic::budget::ns_per_fuel("app")`, the number the step ceiling divides by, as the checkout holds
it. The test prints each chain's reading with the 1-minute load before and after it (`sysctl -n vm.loadavg` on
macOS, `/proc/loadavg` on Linux), the machine (`sysctl -n hw.model` on macOS) and its cores, and fails naming each
instruction above the record with its reading. A machine the record holds no reading of (`budget::rests_on`) reads
`INCONCLUSIVE`, never a pass; every Linux machine is one. It reads the rewrite's charge and the record as the
checkout holds them, so it doesn't choose how many units, nor which other unary instructions are charged.

## Criterion 2: programs without one of these instructions (`unchanged.rs`)

A seeded generator writes 300 programs (seeds 0 to 299) of 1 to 12 statements in a loop of 1 to 40 iterations, drawn
from 34 kinds: integer add, subtract, and, or, xor, rotates, shifts and comparisons of both widths, loads and stores,
`memory.fill`, `memory.copy`, `if`, `br_table`, direct and indirect calls, a mutable global, `select`, integer vector
add, subtract, splat and extract, scalar float arithmetic of both widths, and ADR 0096's `i32.mul`, `i64.rem_u`,
`f64.convert_i32_s` and `i32.trunc_sat_f64_s`.

The programs leave out every unary scalar integer instruction the Scope names, so whichever of them an implementer
charges, none is here: `clz`, `ctz`, `popcnt` and `eqz` of both widths, `extend8_s`, `extend16_s`, `extend32_s`,
`i32.wrap_i64`, `i64.extend_i32_s` and `i64.extend_i32_u`. A seed reaches an `i32` through a store and a load, not a
wrap. The test asserts that no instruction's text name is one of these and that the subset check admits each program.
Then, for each program, it records:

- `program`: the SHA-256 of the program as written;
- `provider`: the SHA-256 of `rewrite_as(…, Mode::Plain)` and the fuel `gen(seed)` spends on the optimized runner;
- `logic`: the same for `rewrite_as(…, Mode::Logic)` and `step(seed)`.

It prints the whole recording as one JSON line and compares it with `base.json`. Any program whose rewritten bytes or
fuel differ fails, by seed, with both sides. `base.json` is that line, printed by one run at the base
`5f4657f3b4f9932f328d42e432048a8e6d271950` and saved with a `commit` field naming it. Without it the file reads
`BLOCKED` and never passes. The implementer never edits it; a later main that changes how these programs are
rewritten makes it stale, and a blind redraft records it again at the new merge base.

## The planted wrong rewrites

Criterion 1's is the issue's own. Criterion 2's is this job's. Each twin adds one line after `rewrite_as`'s
signature in `crates/deep-canvas-sandbox/src/rewrite.rs`, so the fault reaches every caller:

```rust
pub fn rewrite_as(bytes: &[u8], faults: Faults, mode: Mode) -> Result<Rewritten, String> {
    let faults = Faults { <field>: true, ..faults };
```

Keep that signature line as it is, or the twins go stale. The implementer adds the field `popcnt_ctz_one_unit` to
`rewrite::Faults`; `integer_add_two_units` is already there at the base (#5367's twin) and keeps its meaning:

| Field | Twin | What it does | It must fail |
| --- | --- | --- | --- |
| `popcnt_ctz_one_unit` | `popcnt-ctz-one-unit` | The rewrite charges `i32.popcnt`, `i64.popcnt`, `i32.ctz` and `i64.ctz` 1 unit each, as the merge base does | `chains.rs` on a reference Mac, naming each instruction and its reading |
| `integer_add_two_units` | `integer-add-two-units` | The rewrite charges each `i32.add`, `i32.sub`, `i64.add` and `i64.sub` 2 units, as a charge keyed too widely on integer instructions would | `unchanged.rs`, naming the seeded programs |

## Wiring

The implementer adds this to `crates/deep-logic/Cargo.toml`. It is not in the base, and this job edits nothing
outside its folder. Both files use only the public APIs of `deep-logic` and of its own dependencies
(`deep-canvas-sandbox`, `deep-sandbox-wasmtime`, `wasmparser`, `wat`, `serde_json`).

```toml
[[test]]
name = "acceptance_5408_chains"
path = "../../tests/acceptance/5408/chains.rs"

[[test]]
name = "acceptance_5408_unchanged"
path = "../../tests/acceptance/5408/unchanged.rs"
```

## Run them

```sh
export CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0
scripts/lease cargo test --locked -p deep-logic --test acceptance_5408_chains --test acceptance_5408_unchanged --no-run
node scripts/throttle.mjs test --wait 60 -- cargo test --locked -p deep-logic --test acceptance_5408_unchanged
node scripts/throttle.mjs test --wait 60 -- cargo test --locked -p deep-logic --test acceptance_5408_chains -- --nocapture
```

`chains.rs` reads `PASS` or `FAIL` only on a reference Mac the record holds a reading of; elsewhere it prints its
readings and reads `INCONCLUSIVE`. `--nocapture` shows the readings on a pass; a failure shows them anyway.

## At the base

See `BASE-FAILURE.txt`. The base lacks the `[[test]]` entries, so for the base build two untracked one-line files
went into `crates/deep-logic/tests/`, each `include!`-ing one file of this folder, and were deleted afterwards. Both
files compiled with no warning. On the Spark (Linux), at a 1-minute load near 19:

- `unchanged.rs` printed the recording that became `base.json`, then passed against it. Its twin
  `integer-add-two-units` fails it on all 300 seeds.
- `chains.rs` printed its four readings, all above the record at 1 fuel a level (popcnt 3.39, ctz 0.53 ns a fuel
  unit), and read `INCONCLUSIVE`: Linux is no reference Mac. Its base reading on a Mac17,10 and its twin need a run
  there.
