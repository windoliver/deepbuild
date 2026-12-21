# Blind redraft of #5367's second criterion at #5771's units

Written blind by job 5771 (design: Dogfooding). Base: `65b502d6c358588256fb923f37ceb31e716e579b`, the branch
`claude/issue-5771-load-units` (main `b46c5d447e` plus #5771's load units, ADR 0113). #5771 charges a scalar load 5 fuel
units and vector loads 6 to 14 by class, so a suite recorded at ADR 0107's units whose programs hold loads no longer
matches what they are charged. This suite records the criterion afresh at this base, with loads and stores among
every program's statements. The implementer never edits these files; a dispute goes to a blind redraft.

## What was read

- Issue #5367 (its body and criteria), and #5771 and #5364 for why the units moved.
- The design sections #5367 links (Logic: work across steps, Logic: sandbox; `design-section.mjs` reads open issues
  only, so they were read through #5408's, which links the same sections); ADRs 0096, 0107 and 0113; AGENTS.md and
  GLOSSARY.md.
- For surfaces only, never expected values: `crates/deep-canvas-sandbox/src/rewrite.rs` (`rewrite_as`, `Faults`,
  `Mode`, `FUEL`, `hash`), `src/check.rs` (`check`, `Limits`, `operator`), `deep_sandbox_wasmtime`'s `Runner`, `Call`
  and `Outcome`, and `tests/acceptance/5771/` for the house pattern of a seeded suite recorded under an env var.

## Criterion, file, test

| Criterion | File | Test |
| --- | --- | --- |
| `#5367.3f970547` Every program without one of these instructions rewrites to the same bytes and is charged the same fuel as on the merge base | `unchanged.rs` | `criterion_3f970547_every_seeded_program_with_loads_and_stores_and_without_an_integer_multiply_divide_remainder_or_conversion_rewrites_to_the_recorded_bytes_and_is_charged_the_recorded_fuel` |

"These instructions" are read widely, as the issue's Scope and ADR 0096 name them: every integer multiply, divide
and remainder, scalar or vector (`mul`, `extmul`, `q15mulr`, `dot`, `div`, `rem` on `i32`, `i64`, `i8x16`, `i16x8`,
`i32x4` or `i64x2`), and every conversion between an integer and a float (`convert`, `trunc_` and `trunc_sat_` to an
integer, `reinterpret`), scalar or vector.

A seeded generator (xorshift, seeds 0 to 299) writes programs of 1 to 12 statements in a loop of 1 to 40 iterations,
drawn from 72 kinds: integer add, subtract, `clz`, `eqz`, sign extensions, comparison, `select`, a mutable global, a
direct and an indirect call, `br_table`, `if`; `i32.popcnt`, `i64.ctz` and `i8x16.popcnt`; `memory.fill` and
`memory.copy`; scalar float sub, div, sqrt, abs, neg, trunc and demote; vector float and integer arithmetic other
than a multiply, `bitselect`, `bitmask`, `swizzle`, `shuffle`, lanes and `any_true`; and every load and store kind:
each scalar load width, a pointer chase through `i32.load`, `f32.load`, `f64.load`, `v128.load`, the extending,
splat, zero and lane vector loads, each scalar store width, `f32.store`, `f64.store`, `v128.store` and the lane stores.
Every program's loop also adds with `i32x4.add` and reads and writes one word with `i32.load` and `i32.store`, so every
program holds a load and a store. Each exports `memory`, `gen`, `init`, `step` and the globals a provider and a logic
item read.

The test asserts, through wasmparser's `Operator` (named by the check's `operator`), that no instruction of a program
is one of these, that each holds a load and a store, and that the subset check admits it. For each program it records
the SHA-256 of the program as written, and of its `rewrite_as(…, Mode::Plain)` and `rewrite_as(…, Mode::Logic)` bytes
with the fuel `gen(seed)` and `step(seed)` spend on the optimized runner. It compares the whole recording with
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
name = "acceptance_5367_redraft_5771_unchanged"
path = "../../tests/acceptance/5367-redraft-5771/unchanged.rs"
```

## Run it

```sh
export CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0
sh scripts/lease cargo test --locked -p deep-logic --test acceptance_5367_redraft_5771_unchanged --no-run
node scripts/throttle.mjs test --wait 60 -- cargo test --locked -p deep-logic --test acceptance_5367_redraft_5771_unchanged
```

`lane.json`: alone, no timed or slow file. `RUNS.txt` holds the recording run, the run at the base and the twin's.
