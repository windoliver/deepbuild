# Blind redraft of #5335's criterion 2 for #5408

#5408 (ADR 0099) charges `i32.popcnt` and `i64.popcnt` 15 fuel units and `i32.ctz` and `i64.ctz` 2.
`tests/acceptance/5335-redraft-5409/float_free.rs`, itself #5409's redraft of `tests/acceptance/5335/float_free.rs`,
compares 300 seeded float-free programs with `base.json`, recorded with `i32.popcnt` at one unit, so ADR 0099 retires
it. This job redrafts its criterion blind, at base `4a43cfad6b` (holding ADR 0094, 0095, 0096 and 0099's units). The
implementing agent doesn't edit these files (AGENTS.md, Proof).

## What was read

Issue #5335 (its two criteria), issue #5367, ADRs 0094, 0095, 0096 and 0099, AGENTS.md, GLOSSARY.md and
`tests/acceptance/5335-redraft-5409/` (README, `float_free.rs`, twins, lane). `node scripts/design-section.mjs --issue
5335 --all` prints `BLOCKED` (the issue is closed), so the design's Logic: sandbox and Logic: work across steps sections
were read in `docs/canvas-primitives.md`. Code only for what a call takes: `rewrite.rs` (`rewrite_as`, `Faults`),
`check.rs` (`operator`). Not read: the retired test's `base.json` values.

## Criterion and file

| Criterion | File › test | Replaces |
| --- | --- | --- |
| `#5335.c99400df` (AC2): "Every program without a float instruction rewrites to the same bytes and is charged the same fuel as on the merge base" | `float_free.rs` › `c99400df_every_seeded_program_without_a_float_instruction_rewrites_to_the_recorded_bytes_and_is_charged_the_recorded_fuel_at_adr_0099s_units` | `cargo -p deep-logic --test acceptance_5335_redraft_5409_float_free › c99400df_every_seeded_program_without_a_float_instruction_rewrites_to_the_recorded_bytes_and_is_charged_the_recorded_fuel_at_adr_0096s_units` |

The 300 programs are #5335's generator as #5409's redraft holds it, copied: a Rust test file can't import another's
functions without its `#[test]`s. Each program is checked to hold no float instruction and at least one integer
multiply, divide or remainder (ADR 0096's charged instructions), then rewritten and run as a provider (`gen`) and as a
logic item (`step`). Its program hash, rewritten hashes and fuel are compared with `base.json`, which the test printed
(`RECORDING` line) at `4a43cfad6b` and is saved with that `commit`. Programs that hold `i32.popcnt` are in it at ADR
0099's 15 units. A main that changes these programs' rewrite makes it stale, and a blind redraft records it again.

## The planted twin

`twins.json` names `divide-multiply-convert-one-unit`: one line after `rewrite_as`'s signature sets
`Faults::divide_multiply_convert_one_unit`, which charges `i32.mul`, `i32.div_u`, `i64.rem_u` and the conversions at one
unit, as before #5367. Every seeded program holds `i32.mul` in its `$h1`, so each rewrites to other bytes and the test
fails naming the seeds.

## Wiring

`crates/deep-logic/Cargo.toml` at the base lacks it; the implementer adds:

```toml
[[test]]
name = "acceptance_5335_redraft_5408_float_free"
path = "../../tests/acceptance/5335-redraft-5408/float_free.rs"
```

## Run it

```sh
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 sh scripts/lease cargo test --locked -p deep-logic --test acceptance_5335_redraft_5408_float_free --no-run
node scripts/throttle.mjs test --wait 60 -- cargo test --locked -p deep-logic --test acceptance_5335_redraft_5408_float_free
```

At the base the `[[test]]` entry was stood in by an untracked one-line file in `crates/deep-logic/tests/`
`include!`-ing `float_free.rs`, deleted afterwards. `RUNS.txt` holds the recording run, the pass and the twin, with the
load.
