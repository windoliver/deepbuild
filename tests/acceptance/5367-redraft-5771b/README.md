# Blind redraft of #5367's second criterion at #5771's load units (5771b)

#5771 (ADR 0113) charges a scalar load 5 fuel units and a vector load 6 to 14 by its class; stores stay 1. A suite
recorded at ADR 0107's units whose programs hold loads no longer matches what they are charged, so this job redrafts
the criterion fresh at the base `65b502d6c358588256fb923f37ceb31e716e579b` (main `b46c5d447e` plus #5771's load
units) and records its fixture there. It saw only the issues, the design and that base, and no earlier suite for
this criterion. The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft
of this job (design: Dogfooding).

## What was read

- Issue #5367 (its body and criteria), and #5771 and #5364 for why the units moved, on December 21, 2026.
- `node scripts/design-section.mjs --issue 5367 --all` reads BLOCKED (#5367 is closed), so the sections it names were read by name: Logic: work across steps and Logic: sandbox; ADR 0107 and ADR 0113, AGENTS.md and GLOSSARY.md.
- The base, for surfaces only, never for expected values: `crates/deep-canvas-sandbox/src/rewrite.rs` (`rewrite_as`,
  `Faults`, `Mode`, `FUEL`, `hash`), `src/check.rs` (`check`, `Limits`, `operator`), `deep_sandbox_wasmtime`'s
  `Runner`, `Call` and `Outcome`, and `tests/acceptance/5771/` for the house pattern of a seeded suite.

## Files

| File | Criterion | Test |
| --- | --- | --- |
| `unchanged.rs` | `#5367.3f970547` | `criterion_3f970547_every_seeded_program_with_loads_and_stores_and_without_an_integer_multiply_divide_remainder_or_int_float_conversion_rewrites_to_the_recorded_bytes_and_is_charged_the_recorded_fuel` |
| `base.json` | | The recording at the base: the line `unchanged.rs` printed there, with a `commit` field, one program a line |
| `twins.json`, `twins/` | | The planted wrong rewrite, as its wrong lines |
| `lane.json` | | The suite runs alone; it has no timed file |
| `RUNS.txt` | | The recording run, the run at the base and the twin's run, each with the load |

## The criterion

"Every program without one of these instructions rewrites to the same bytes and is charged the same fuel as on the
merge base." These instructions are integer multiply, divide and remainder and conversions between integers and
floats. This suite reads them widely: any integer-shaped instruction (its name starts with `i`) whose name holds
`mul`, `.div_`, `.rem_`, `.dot_` or `.trunc_` (vector multiplies and `trunc_sat` included), and any instruction
whose name holds `convert` or `reinterpret`. A seeded generator (xorshift,
seeds 0 to 299) writes programs of 1 to 12 statements in a loop of 1 to 40 iterations, drawn from 57 kinds:

- integer add, subtract, `clz`, `eqz`, `extend16_s`, `extend_i32_s`, `i64.gt_s`, rotate, shift, `i32.popcnt`,
  `i64.ctz`;
- scalar float sub, div, sqrt, abs, neg, trunc, demote, promote;
- vector `i8x16.popcnt`, `v128.bitselect`, `i8x16.bitmask`, `v128.any_true`, `i16x8.sub_sat_u`, `extract_lane`,
  `replace_lane`, `i8x16.swizzle`, `i8x16.shuffle`, `f64x2.add`, `f32x4.mul`, `f64x2.sqrt`, `f64x2.abs`;
- `memory.fill`, `memory.copy`, `if`, `br_table`, `select`, a mutable `i64` global, a direct and an indirect call;
- loads: `i32.load`, `i32.load8_s`, `i32.load16_u`, `i64.load`, `i64.load32_s`, `i64.load8_u`, `i64.load16_s`,
  `f32.load`, `f64.load`, `v128.load`, `v128.load8x8_u`, `v128.load16x4_s`, `v128.load32_splat`, `v128.load64_zero`,
  `v128.load16_lane`, `v128.load8_lane`;
- stores: `i32.store`, `i64.store16`, `i32.store8`, `i64.store32`, `f64.store`, `f32.store`, `v128.store`,
  `v128.store32_lane`, `i64.store`.

Every load and store reads an address within the one page, so none traps. Every program's loop also adds to a word
of memory, an `i32.load` and an `i32.store` each iteration, so every program holds a load and a store. Each program
exports `memory`, `gen`, `init`, `step` and the globals a provider and a logic item read.

The test asserts, through wasmparser's `Operator` (each instruction's text name as `check::operator` spells it),
that no instruction of a program is an integer multiply, divide, remainder or conversion between an integer and a float, that every program holds a load and a store,
and that the subset check admits it. Then for each program it records the SHA-256 of the program as written, and as
a provider (`rewrite_as(…, Mode::Plain)`, `gen(seed)`) and as a logic item (`rewrite_as(…, Mode::Logic)`,
`step(seed)`) the rewritten bytes' SHA-256 and the fuel the call spends on `deep_sandbox_wasmtime::Runner`. It
compares the whole recording with `base.json`; any program whose rewritten bytes or fuel differ fails, by seed, with
both sides. `base.json` is the `RECORDING` line printed under `DEEP_5771B_RECORD=1` at the base. Without it the test
reads `BLOCKED` and never passes. A later change to how these programs are rewritten makes it stale; a blind redraft
records it again.

## The planted wrong rewrite

`loads-one-unit` adds one line after `rewrite_as`'s signature in `crates/deep-canvas-sandbox/src/rewrite.rs`, so the
fault reaches every caller:

```rust
pub fn rewrite_as(bytes: &[u8], faults: Faults, mode: Mode) -> Result<Rewritten, String> {
    let faults = Faults { loads_one_unit: true, ..faults };
```

`Faults::loads_one_unit` is a field at the base: it charges every load 1 unit, as before #5771. Every seeded program
holds a load, so a rewrite that charges loads otherwise than the base changes every program's bytes and fuel, and the
test must fail on all 300 seeds. A rewrite that moved a charge onto those instructions alone would pass, as the criterion allows. Keep the signature line as it is, or the twin goes stale.

## Wiring

The base lacks this entry; the implementer adds it to `crates/deep-logic/Cargo.toml`. The file uses only public APIs
of deep-logic's own dependencies (`deep-canvas-sandbox`, `deep-sandbox-wasmtime`, `wasmparser`, `wat`,
`serde_json`); no new dependency.

```toml
[[test]]
name = "acceptance_5367_redraft_5771b_unchanged"
path = "../../tests/acceptance/5367-redraft-5771b/unchanged.rs"
```

## Run it

```sh
export CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0
sh scripts/lease cargo test --locked -p deep-logic --test acceptance_5367_redraft_5771b_unchanged --no-run
node scripts/throttle.mjs test --wait 60 -- cargo test --locked -p deep-logic --test acceptance_5367_redraft_5771b_unchanged
```

To record again at a new base: `DEEP_5771B_RECORD=1` and `-- --nocapture`, then save the `RECORDING` line as
`base.json` with a `commit` field naming that base, one program a line.
