# Blind redraft 5771c of `#5367.3f970547`: programs it doesn't charge keep their bytes and fuel, loads and stores included

This job saw only issues #5335, #5367, #5408, #5771 and #5364, the design and the base commit
`a956785ca14fd8b3b11385f73b20a0a7e81abeff` (branch `claude/issue-5771-loads`: main `b46c5d447e` plus #5771's load units,
ADR 0113, with every store, scalar and vector, at one unit). The implementing agent doesn't edit these files (AGENTS.md,
Proof). A dispute goes to another blind redraft (design: Dogfooding).

## Why a redraft

#5771 (ADR 0113) charges a scalar load 5 fuel units and a vector load 6 to 14 by its class, and a store 1. Suites
recorded at ADR 0107's units hold programs with loads that it now charges differently, and earlier redrafts were
recorded at a base that charged vector stores 2, against the design's "a store 1". This suite records its criterion
again at a base that charges stores 1, and its programs hold loads and stores, scalar and vector, so the units under
test reach them.

## What was read

- Issue #5367 ("Fuel bounds no step of dependent integer division, multiplication or integer-float conversion"): its body, Scope and criteria; issues #5335, #5367 and #5408 for the criteria, #5771
  and #5364 for why the units moved.
- The design: `node scripts/design-section.mjs --issue <n> --all` (Logic: sandbox), ADR 0107 and ADR 0113, AGENTS.md
  and GLOSSARY.md. No expected value was taken from them; every expected value is the base's own recording.
- The base, for surfaces only: `crates/deep-canvas-sandbox/src/rewrite.rs` (`rewrite_as`, `Faults`, `Mode`, `FUEL`,
  `hash`), `src/check.rs` (`check`, `operator`, `instruction_name`, `Limits`), `deep_sandbox_wasmtime`'s `Runner`,
  `Call` and `Outcome`, `scripts/proof-change.mjs` (`criterionId`), and `tests/acceptance/5771/` for the house pattern
  of a seeded suite recorded under an env var.
- No other redraft folder of these criteria was opened. One `grep` over `tests/acceptance/*/unchanged.rs`, run after
  this suite was written to check its own match arms, also printed one closing-assertion line and one match arm of
  each such folder; nothing was taken from them.

## Files

| File | Criterion | Test | What it runs |
| --- | --- | --- | --- |
| `unchanged.rs` | `#5367.3f970547`: "Every program without one of these instructions rewrites to the same bytes and is charged the same fuel as on the merge base" | `criterion_3f970547_every_seeded_program_without_an_integer_multiply_divide_remainder_or_integer_float_conversion_holding_loads_and_stores_rewrites_to_the_recorded_bytes_and_is_charged_the_recorded_fuel` | 300 seeded programs with loads and stores and no integer multiply, divide, remainder or integer-float conversion, rewritten and run as a provider and as a logic item, against the recording at the base |
| `base.json` | `#5367.3f970547` | | The `RECORDING` line `unchanged.rs` printed at `a956785ca1` under `DEEP_5771C_RECORD=1`, one program a line |
| `twins.json`, `twins/loads-one-unit/lines.json` | `#5367.3f970547` | | The planted wrong rewrite, as its wrong lines |
| `lane.json` | | | The suite runs alone |
| `RUNS.txt` | | | The recording run, the run at the base and the twin run, with the load |

## The programs

A seeded generator (xorshift, seeds 0 to 299) writes programs over one 64 KiB page, with `i32`, `i64`, `f64`, `f32` and `v128` locals. Each
program's loop runs 1 to 40 iterations. Every iteration moves an address `$p` through the page's first half, stores
the `v128` local there with `v128.store` and adds an `i32.load` from it, then runs 1 to 12 statements drawn from
61 kinds: integer add, subtract, `clz`, `eqz`, `extend8_s`, `extend16_s`, `extend_i32_s`, `popcnt`, `ctz`, rotate, shift and comparison; scalar float add, sub, mul, div, sqrt, abs, neg, trunc, min, `copysign`, `lt`, `demote` and `promote`; `if`, `br_table`, `select`, a mutable `i64` global, a direct and an indirect call; `memory.fill` and `memory.copy`; vector `i8x16.popcnt`, `i64x2.sub`, `f64x2.add`, `f32x4.mul`, `f64x2.sqrt`, `f64x2.abs`, `v128.bitselect`, `v128.const`, `i8x16.bitmask`, `i16x8.sub_sat_u`, `extract_lane`, `replace_lane`, `i8x16.swizzle`, `i8x16.shuffle`, `v128.any_true` and splats; the loads `i32.load`, `i64.load8_s`, `i32.load16_u`, `i64.load32_u`, `f32.load`, `f64.load`, `v128.load`, `v128.load8x8_s`, `v128.load32_zero`, `v128.load16_splat`, `v128.load8_lane` and `v128.load64_lane`; the stores `i32.store`, `i64.store8`, `i32.store16`, `i64.store32`, `f32.store`, `f64.store`, `v128.store`, `v128.store8_lane`, `v128.store32_lane` and `v128.store64_lane`; an `i64.store` read back by `i64.load`, and a `v128.store` read back by `v128.load16x4_u`. Every load and store address is masked into the page. Each program exports `memory`,
`gen`, `init`, `step` and the globals a provider and a logic item read.

The test asserts, through wasmparser's `Operator` and the subset check's `operator` name, that each program holds
none of "these instructions": no scalar `i32`/`i64` `mul`, `div_*` or `rem_*`, and no conversion between an integer and a float (any name holding `convert`, `trunc_f`, `trunc_sat` or `reinterpret`, scalar or vector; the design counts `reinterpret` among them). Float rounding (`f32.trunc`), `demote` and `promote` stay allowed; that it holds at least one load and one store; and that `check` admits it. Then, for each program, it
records:

- `program`: the SHA-256 of the program as written;
- `provider`: the SHA-256 of `rewrite_as(…, Faults::default(), Mode::Plain)` and the fuel `gen(seed)` spends on the
  optimized runner;
- `logic`: the same for `Mode::Logic` and `step(seed)`.

It compares the whole recording with `base.json`. Any program whose rewritten bytes or fuel differ fails, by seed,
with both sides. Without `base.json` the test reads `BLOCKED` and never passes. A later main that changes how these
programs are rewritten makes `base.json` stale, and a blind redraft records it again at the new merge base.

## The planted wrong rewrite

`loads-one-unit` adds one line after `rewrite_as`'s signature in `crates/deep-canvas-sandbox/src/rewrite.rs`:

```rust
pub fn rewrite_as(bytes: &[u8], faults: Faults, mode: Mode) -> Result<Rewritten, String> {
    let faults = Faults { loads_one_unit: true, ..faults };
```

`Faults::loads_one_unit` is on the base: the merge base's one unit a load, before ADR 0113. Every program here holds
a load its loop runs, so a rewrite that charged loads otherwise than the base, while leaving this criterion's
instructions alone, rewrites every program to other bytes and charges it other fuel. It must fail `unchanged.rs` on
its seeds. Keep that signature line as it is, or the twin goes stale. No store twin is planted: the base holds no
fault for a store's charge, and the design's "a store 1" is what the recording holds.

## Wiring

The base lacks this `[[test]]` entry; add it to `crates/deep-logic/Cargo.toml`. The file uses only the public APIs
of `deep-logic`'s dependencies (`deep-canvas-sandbox`, `deep-sandbox-wasmtime`, `wasmparser`, `wat`, `serde_json`).

```toml
[[test]]
name = "acceptance_5367_redraft_5771c_unchanged"
path = "../../tests/acceptance/5367-redraft-5771c/unchanged.rs"
```

## Run it

```sh
export CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0
sh scripts/lease cargo test --locked -p deep-logic --test acceptance_5367_redraft_5771c_unchanged --no-run
node scripts/throttle.mjs test --wait 60 -- cargo test --locked -p deep-logic --test acceptance_5367_redraft_5771c_unchanged
```

To record `base.json` again at a new merge base, run it with `DEEP_5771C_RECORD=1` and `-- --nocapture`, and save the
`RECORDING` line's JSON with a `commit` field naming the base, one program a line.
