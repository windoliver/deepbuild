# Blind redraft of #5367.3f970547 at #5771's units, stores at one unit (5771d)

Every program without an integer multiply, divide, remainder or integer and float conversion rewrites to the same bytes and is charged the same fuel as at the base. This redraft was written blind. The job saw only the issues, the design and
the base commit `a956785ca14fd8b3b11385f73b20a0a7e81abeff` (branch `claude/issue-5771-loads`: main `b46c5d447e` plus
#5771's load units, ADR 0113, with every store at one unit). It read no earlier suite or redraft of this criterion.
The implementing agent doesn't edit these files (AGENTS.md, Proof); a dispute goes to another blind redraft (design:
Dogfooding).

## Why a redraft

#5771 (ADR 0113) charges a scalar load 5 fuel units and a vector load 6 to 14 by class; every store, scalar and
vector, stays 1. Suites recorded at ADR 0107's units whose programs hold loads no longer match what those programs
are charged, so this criterion's recording is made again at a base that charges loads and stores as the design
states, and its programs now hold loads and stores of every kind the criterion allows.

## What was read

- Issues #5367 (its two criteria, its table, Scope and Proof), #5771 and #5364, as of December 21, 2026.
- The design: `node scripts/design-section.mjs --issue <n> --all` for each of them (Logic: sandbox; Logic: work across
  steps), ADR 0107 and ADR 0113 (why the units moved; no unit taken from them as an expected value), AGENTS.md and
  GLOSSARY.md.
- The base, for surfaces only, never for expected values: `crates/deep-canvas-sandbox/src/rewrite.rs` (`rewrite_as`,
  `Faults`, `Mode`, `FUEL`, `hash`), `src/check.rs` (`check`, `Limits`, `operator`, `instruction_name`),
  `deep_sandbox_wasmtime`'s `Runner`, `Call` and `Outcome`, and `tests/acceptance/5771/` for the house pattern of a
  seeded suite recorded at its base.

## Files

| File | Criterion | Test |
| --- | --- | --- |
| `unchanged.rs` | `#5367.3f970547`: Every program without one of these instructions rewrites to the same bytes and is charged the same fuel as on the merge base | `criterion_3f970547_every_seeded_program_with_loads_and_stores_and_without_an_integer_multiply_divide_remainder_or_conversion_rewrites_to_the_recorded_bytes_and_is_charged_the_recorded_fuel` |
| `base.json` | the same | the `RECORDING` line `unchanged.rs` printed at the base, one program a line |
| `twins.json`, `twins/` | the same | the planted wrong rewrite, as its wrong line |
| `lane.json` | | runs alone |
| `RUNS.txt` | | the recording run, the run at the base and the twin's run, with the load |

## The programs (`unchanged.rs`)

A seeded generator (xorshift, seeds 0 to 299) writes programs of 3 to 14 statements in a loop of 1 to 40 iterations.
Each statement is a load (one in four), a store (one in four) or another kind (one in two), and each program holds one
more load and one more store at seeded places in the loop, so every program runs at least one load and one store on
every iteration. Addresses come from the program's own `i32` and `i64` locals masked to a 32-byte boundary at most
65,504, with a seeded `offset` of 0 to 8 on the non-lane forms, so every access stays inside the program's one page.

- Loads: `i32.load`, `i64.load`, `i32.load8_s`, `i32.load16_u`, `i64.load32_u`, `i64.load8_u`, `i64.load16_s`, `v128.load`, `v128.load8x8_s`, `v128.load16x4_u`, `v128.load32x2_s`, `v128.load8_splat`, `v128.load64_splat`, `v128.load32_zero`, `v128.load64_zero`, `f64.load`, `f32.load` and the four lane loads `v128.load8_lane` to `v128.load64_lane`.
- Stores: `i32.store`, `i64.store`, `i32.store8`, `i32.store16`, `i64.store8`, `i64.store16`, `i64.store32`, `v128.store`, `f64.store`, `f32.store` and the four lane stores `v128.store8_lane` to `v128.store64_lane`, and an `i32.store` read back by an `i32.load` at the same address.
- Other kinds: integer add, subtract, `clz`, `eqz`, `extend8_s`, `extend16_s`, `extend_i32_s`, rotate, shift and comparison; vector `v128.bitselect`, `v128.const`, `i8x16.bitmask`, `v128.any_true`, `i16x8.sub_sat_u`, `i8x16.swizzle`, `i8x16.shuffle`, splats, `extract_lane` and `replace_lane` over a `v128` local; `memory.fill` and `memory.copy`; `if`, `br_table`, `select`, a mutable `i64` global, a direct and an indirect call; and an `if` whose arms are an `i32.load16_s` and an `i64.store16`; `i32.popcnt`, `i64.ctz`, `i8x16.popcnt`; scalar float add, div, mul, sqrt, abs, neg, nearest, trunc, demote, promote and `f64.lt`; vector `f64x2.add`, `f32x4.mul`, `f64x2.sqrt` and `f64x2.abs`.

Every loop adds with `i32x4.add`. Each program exports `memory`, `gen`, `init`, `step` and the globals a provider and
a logic item read.

The test asserts, through wasmparser's `Operator`, that no instruction of a program is one of these instructions, read wider than the issue's table: every integer `mul`, `div` and `rem`, scalar and vector (`extmul`, `dot` and `q15mulr` too), every `trunc_` and `trunc_sat_` conversion, every `convert` and every `reinterpret`, by the name `check::operator` spells from wasmparser's `Operator`. Float `mul` and `div` are not among them and the programs hold them; that each
program holds at least one load and one store; and that the subset check (`check` with `Limits::default()`) admits it.
Then, for each program, it records:

- `program`: the SHA-256 of the program as written;
- `provider`: the SHA-256 of `rewrite_as(…, Faults::default(), Mode::Plain)` and the fuel `gen(seed)` spends on the
  optimized runner;
- `logic`: the same for `Mode::Logic` and `step(seed)`.

It compares the whole recording with `base.json`. Any program whose rewritten bytes or fuel differ fails, by seed,
with both sides. `base.json` is the `RECORDING` line the test printed under `DEEP_5771d_RECORD=1` at the base
`a956785ca14fd8b3b11385f73b20a0a7e81abeff`, saved with a `commit` field naming it, one program a line. Without it the
test reads `BLOCKED` and never passes. The implementer never edits it; a later main that changes how these programs
are rewritten makes it stale, and a blind redraft records it again at the new merge base.

## The planted wrong rewrite

`loads-one-unit` (`twins.json`) adds one line after `rewrite_as`'s signature in
`crates/deep-canvas-sandbox/src/rewrite.rs`, so the fault reaches every caller:

```rust
pub fn rewrite_as(bytes: &[u8], faults: Faults, mode: Mode) -> Result<Rewritten, String> {
    let faults = Faults { loads_one_unit: true, ..faults };
```

`Faults::loads_one_unit` is at the base: it charges every load 1 unit, as the merge base before #5771 did. Every
program here runs a load on each iteration, so a rewrite that charges loads anything but the base's units fails it,
naming the seeds. No second twin for stores: no `Faults` field at the base charges a store other than 1, and a planted
line inside the rewrite's charging code would mean reading that code past its surface, which this job may not do.
Keep the signature line as it is, or the twin goes stale.

## Wiring

The base lacks the `[[test]]` entry. The implementer adds this to `crates/deep-logic/Cargo.toml`; the file uses only
the public APIs of `deep-logic`'s dependencies (`deep-canvas-sandbox`, `deep-sandbox-wasmtime`, `wasmparser`, `wat`,
`serde_json`), no new dependency:

```toml
[[test]]
name = "acceptance_5367_redraft_5771d_unchanged"
path = "../../tests/acceptance/5367-redraft-5771d/unchanged.rs"
```

## Run it

```sh
export CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0
sh scripts/lease cargo test --locked -p deep-logic --test acceptance_5367_redraft_5771d_unchanged --no-run
node scripts/throttle.mjs test --wait 60 -- cargo test --locked -p deep-logic --test acceptance_5367_redraft_5771d_unchanged
```

To record again at a new merge base, run the second line with `DEEP_5771d_RECORD=1` and `-- --nocapture`, and save
the `RECORDING` line as `base.json` with a `commit` field, one program a line.

## At the base

See `RUNS.txt`. On the Spark (Linux) at base `a956785ca1`, run r5771d, after one build (19 min, no warning): the recording run printed the line that became `base.json` (300 programs, provider fuel 112 to 539,677 a run) and read `BLOCKED` with no recording yet; the run against `base.json` passed (1-minute load 12.97); the twin `loads-one-unit`, laid by its line and rebuilt, fails it on all 300 seeds (1-minute load 4.88).
