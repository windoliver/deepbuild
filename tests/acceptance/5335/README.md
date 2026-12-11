# Acceptance tests for #5335: fuel bounds a step of dependent float arithmetic

These were written first and blind. The job saw only issue #5335, the design and base commit `ded4ab3592`, and no
implementation existed. The implementing agent doesn't edit these files (AGENTS.md, Proof). A dispute goes to a
blind redraft of this job (design: Dogfooding).

## What was read

- Issue #5335 as of December 11, 2026: its table of five chains, Scope, two acceptance criteria, `Runs on:` and Proof.
- The design: `node scripts/design-section.mjs --issue 5335 --all` (Logic: work across steps; Logic: sandbox),
  AGENTS.md and GLOSSARY.md. There is no Oracle page for #5335 (`doneright/oracles/issues/5335.md` is a 404).
- The base, for surfaces only, never for expected values: `crates/deep-canvas-sandbox/src/rewrite.rs` (`rewrite_as`,
  `Faults`, `Mode`, `FUEL`, `hash`, `units`), `src/check.rs` (`check`, `Limits`, `operator`),
  `crates/deep-sandbox-wasmtime/src/lib.rs` (`Runner`, `Call`, `Faults`, the tiers) and `src/service.rs`,
  `crates/deep-logic/src/budget.rs` (`METER`, `metered`, `cpu_ns`, `ns_per_fuel`, `rests_on`), `crates/deep-logic/metering.json`,
  `benchmarks/logic.mjs`, `scripts/proof-runs.mjs` (`twinsOf`, `twinOverlay`), `scripts/proof-change.mjs` (`criterionId`),
  and the suites `3977/`, `3530/`, `238/` and `4471/` for patterns.

## Files

| File | Criterion | What it runs |
| --- | --- | --- |
| `chains.rs` (timed) | 1 `#5335.2175a8e7` | The five chains of the issue's table on this Mac's wasmtime, each against the record the step ceiling divides by |
| `float_free.rs` | 2 `#5335.c99400df` | 300 seeded programs without a float instruction, rewritten and run as a provider and as a logic item, against the merge base's recording |
| `base.json` | 2 | The merge base's recording: the line `float_free.rs` printed at `ded4ab3592`, one program a line |
| `twins.json`, `twins/` | 1 and 2 | One planted wrong rewrite a criterion, as its wrong lines |
| `lane.json` | | The suite runs alone; `chains.rs` is timed |
| `BASE-FAILURE.txt` | | Each file run once at the base, with the load |

## Criterion 1: the chains (`chains.rs`)

Each chain is read as the issue describes it. A function's loop runs 400,000 iterations of 16 dependent statements of
one instruction, rewritten by `rewrite_as(…, Faults::default(), Mode::Logic)` and run on the optimized tier of
`deep_sandbox_wasmtime::Runner` (Cranelift on wasmtime 49.0.5, the app's engine; `deep-sandbox run` takes the fast
tier, so it isn't used). The statements are the table's: `(local.set $x (f32.add (local.get $x) (local.get $y)))`,
and the same for `f32.mul`, `f32.div` and `f64.div`, and `(local.set $x (f64.sqrt (local.get $x)))`. The base charges
them 4, 4, 4, 4 and 3 units, the table's "Fuel a statement". The f32 chains take their inputs as f64 and narrow them
before the loop.

- ns a statement: the least of 15 runs' thread CPU time (`deep_logic::budget::cpu_ns`, the clock the metering
  benchmark reads), over 6,400,000 statements.
- Fuel a statement: the fuel the run spent (`sandbox.fuel` before and after) less what the same loop with no
  statement spent, over 6,400,000. So whatever the rewrite charges for a statement's instructions and their NaN
  canonicalization counts; the loop's own counter and branch don't.
- ns a fuel unit: the first over the second.

The bound is `deep_logic::budget::ns_per_fuel("app")`, the number `ceiling` divides by: the largest app reading of
`crates/deep-logic/metering.json` as the checkout holds it (0.25 at the base, on a Mac17,10). The test prints each
chain's reading with the 1-minute load before and after it (`sysctl -n vm.loadavg`), the Mac (`sysctl -n hw.model`) and
its cores, and fails naming each instruction above the record and its reading. A Mac the record holds no reading of
(`budget::rests_on`) reads `INCONCLUSIVE`, never a pass. Under load the reading is best effort, one reading, as AGENTS.md
says. Thread CPU time leaves out the time other processes take, but not a slower clock under load.

## Criterion 2: programs without a float instruction (`float_free.rs`)

A seeded generator writes 300 programs (seeds 0 to 299) of 1 to 12 statements in a loop of 1 to 40 iterations, drawn
from integer arithmetic of both widths, rotates, divides and remainders, loads and stores, `memory.fill`,
`memory.copy`, `if`, `br_table`, direct and indirect calls, a mutable global, `select`, and integer vector
instructions (`i32x4.add`, `i32x4.mul`, `i32x4.splat`, `i32x4.extract_lane`, `v128.load`, `v128.store`). Each program
exports both a provider's and a logic item's exports. The test asserts that no instruction's text name holds `f32` or
`f64` and that the subset check admits it. Then, for each program, it records:

- `program`: the SHA-256 of the program as written;
- `provider`: the SHA-256 of `rewrite_as(…, Mode::Plain)` and the fuel `gen(seed)` spends on the optimized runner;
- `logic`: the same for `rewrite_as(…, Mode::Logic)` and `step(seed)`.

It prints the whole recording as one JSON line and compares it with `base.json`. Any program whose rewritten bytes or
fuel differ fails, by seed, with both sides.

`base.json` is that line, printed by one run at the base `ded4ab35920f5e5e920651e8beb27ec80f08ab3b` and saved with a
`commit` field naming it, one program a line: `{"commit": "<sha>", "programs": [...]}`. Without it the file reads
`BLOCKED` and never passes. The implementer never edits it. A later main that changes how these programs are
rewritten makes it stale, and a blind redraft records it again at the new merge base.

## The planted wrong rewrites

The issue names criterion 1's: a rewrite that charges the five table instructions 1 unit each. Criterion 2's is this
job's. Each twin adds one line after `rewrite_as`'s signature in `crates/deep-canvas-sandbox/src/rewrite.rs`, so the
fault reaches every caller. Keep that signature line as it is, or the twins go stale.

**These names are this job's invention.** The implementer adds exactly these `bool` fields to `rewrite::Faults`, or a
dispute goes to a blind redraft:

| Field | Twin | What it does | It must fail |
| --- | --- | --- | --- |
| `scalar_float_one_unit` | `scalar-float-one-unit` | The rewrite charges `f32.add`, `f32.mul`, `f32.div`, `f64.div` and `f64.sqrt` 1 unit each, as the merge base does, and their NaN canonicalization nothing | `chains.rs`, naming each instruction and its reading |
| `integer_divide_as_float` | `integer-divide-as-float` | The rewrite charges each integer divide and remainder (`i32.div_s`, `i32.div_u`, `i32.rem_s`, `i32.rem_u` and the four `i64` ones) the units it charges `f64.div` | `float_free.rs`, naming the seeded programs that hold one |

## Wiring

The implementer adds this to `crates/deep-logic/Cargo.toml`. It is not in the base, and this job edits nothing
outside its folder. Both files use only the public APIs of `deep-logic` and of its own dependencies
(`deep-canvas-sandbox`, `deep-sandbox-wasmtime`, `wasmparser`, `wat`, `serde_json`).

```toml
[[test]]
name = "acceptance_5335_chains"
path = "../../tests/acceptance/5335/chains.rs"

[[test]]
name = "acceptance_5335_float_free"
path = "../../tests/acceptance/5335/float_free.rs"
```

## Run them

```sh
export PATH=/opt/homebrew/opt/rustup/bin:$PATH CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0
scripts/lease cargo test --locked -p deep-logic --test acceptance_5335_chains --test acceptance_5335_float_free --no-run
node scripts/throttle.mjs test --wait 60 -- cargo test --locked -p deep-logic --test acceptance_5335_float_free
node scripts/throttle.mjs test --wait 60 -- cargo test --locked -p deep-logic --test acceptance_5335_chains -- --nocapture
```

The dev profile builds `deep-logic`, `deep-sandbox-wasmtime`, wasmtime and Cranelift at `opt-level = 3`, and the
chains' machine code is Cranelift's either way, so the dev build reads what the release one would. `--nocapture` shows
the chains' readings on a pass; a failure shows them anyway.

## At the base

See `BASE-FAILURE.txt`. The base lacks the `[[test]]` entries. So for the base build, two untracked one-line files went
into `crates/deep-logic/tests/`, each `include!`-ing one file of this folder, built through cargo's own discovery,
and then deleted. Nothing in the crate was edited.

Both files compiled at the base with no warning. The first test run got no grant within its 60-minute wait. A second
run, with a 240-minute wait, was granted at 02:51 at a 1-minute load of 6.8 to 7.4:

- `chains.rs` fails at the base for the expected reason. All five chains read above the record's 0.25 ns a fuel unit,
  each named with its reading: f32.add 0.408, f32.mul 0.408, f32.div 0.638, f64.div 0.766, f64.sqrt 1.249.
- `float_free.rs` printed the recording that became `base.json`, then passed against it at the base, as a
  regression check must. Its proof is its twin and mutants of the change's lines.
