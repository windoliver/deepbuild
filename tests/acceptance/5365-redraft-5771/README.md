# Blind redraft of #5365's second criterion at #5771's units

Written blind by job 5771 (design: Dogfooding). Base: `65b502d6c358588256fb923f37ceb31e716e579b`, the branch
`claude/issue-5771-load-units` (main `b46c5d447e` plus #5771's load units, ADR 0113). #5771 charges a scalar load 5 fuel
units and vector loads 6 to 14 by class, so a suite recorded at ADR 0107's units whose programs hold loads no longer
matches what they are charged. This suite records the criterion afresh at this base, with loads and stores among
every program's statements. The implementer never edits these files; a dispute goes to a blind redraft.

## What was read

- Issue #5365 (its body and criteria), and #5771 and #5364 for why the units moved.
- The design section #5365 links (Logic: sandbox; `design-section.mjs` reads open issues only, so it was read through
  #5771's, which links the same section); ADRs 0100, 0107 and 0113; AGENTS.md and GLOSSARY.md.
- For surfaces only, never expected values: `crates/deep-canvas-sandbox/src/rewrite.rs` (`rewrite_as`, `Faults`,
  `Mode`, `FUEL`, `hash`), `src/check.rs` (`check`, `Limits`, `operator`), `deep_sandbox_wasmtime`'s `Runner`, `Call`
  and `Outcome`, and `tests/acceptance/5771/` for the house pattern of a seeded suite recorded under an env var.

## Criterion, file, test

| Criterion | File | Test |
| --- | --- | --- |
| `#5365.5c0bb7ec` Every program without a vector instruction rewrites to the same bytes and is charged the same fuel as on the merge base | `unchanged.rs` | `criterion_5c0bb7ec_every_seeded_program_with_loads_and_stores_and_without_a_vector_instruction_rewrites_to_the_recorded_bytes_and_is_charged_the_recorded_fuel` |

A vector instruction is any instruction named `v128.`, `i8x16.`, `i16x8.`, `i32x4.`, `i64x2.`, `f32x4.` or `f64x2.`,
vector loads and stores among them.

A seeded generator (xorshift, seeds 0 to 299) writes programs of 1 to 12 statements in a loop of 1 to 40 iterations,
drawn from 49 kinds: integer add, subtract, `clz`, `eqz`, sign extensions, comparison, `select`, a mutable global, a
direct and an indirect call, `br_table`, `if`; `i32.popcnt` and `i64.ctz`; `memory.fill` and `memory.copy`; integer
multiply, divide and remainder; conversions between integers and floats; scalar float add, sub, div, sqrt, abs, neg,
trunc and demote; and every scalar load and store kind: each integer load width, a pointer chase through `i32.load`,
`f32.load`, `f64.load`, each integer store width, `f32.store` and `f64.store`. Every program's loop also reads and
writes one word with `i32.load` and `i32.store`, so every program holds a load and a store. Each exports `memory`,
`gen`, `init`, `step` and the globals a provider and a logic item read.

The test asserts, through wasmparser's `Operator` (named by the check's `operator`), that no instruction of a program
is a vector instruction, that each holds a load and a store, and that the subset check admits it. For each program it
records the SHA-256 of the program as written, and of its `rewrite_as(…, Mode::Plain)` and `rewrite_as(…, Mode::Logic)`
bytes with the fuel `gen(seed)` and `step(seed)` spend on the optimized runner. It compares the whole recording with
`base.json`, the `RECORDING` line it printed under `DEEP_57715771RECORD=1` at the base, with a `commit` field naming
it, one program a line. Without `base.json` it reads `BLOCKED`, never a pass.

## The twin

`twins.json` names `loads-one-unit`: `twins/loads-one-unit/lines.json` adds one line after `rewrite_as`'s signature,
`let faults = Faults { loads_one_unit: true, ..faults };`, the merge base's one-unit loads (a `Faults` field at the
base). Every program holds a load, so it must fail on every seed. Keep that signature line as it is, or the twin goes
stale.

## Wiring

Add to `crates/deep-logic/Cargo.toml` (not in the base; this job edits nothing outside its folders):

```toml
[[test]]
name = "acceptance_5365_redraft_5771_unchanged"
path = "../../tests/acceptance/5365-redraft-5771/unchanged.rs"
```

## Run it

```sh
export CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0
sh scripts/lease cargo test --locked -p deep-logic --test acceptance_5365_redraft_5771_unchanged --no-run
node scripts/throttle.mjs test --wait 60 -- cargo test --locked -p deep-logic --test acceptance_5365_redraft_5771_unchanged
```

`lane.json`: alone, no timed or slow file. `RUNS.txt` holds the recording run, the run at the base and the twin's.
