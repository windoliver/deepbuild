# Blind redraft of #5367's criterion 2 for #5408

#5408 (ADR 0099) charges `i32.popcnt` and `i64.popcnt` 15 fuel units and `i32.ctz` and `i64.ctz` 2. `tests/acceptance/5367/unchanged.rs`
compares 300 seeded programs without #5367's instructions with `base.json`, recorded with `i32.popcnt` at one unit on
#5367's merge base, so ADR 0099 retires it. This job redrafts its criterion blind, at base `4a43cfad6b` (holding ADR
0094, 0095, 0096 and 0099's units). The implementing agent doesn't edit these files (AGENTS.md, Proof).

## What was read

Issue #5367 (its two criteria), issue #5335, ADRs 0094, 0095, 0096 and 0099, AGENTS.md, GLOSSARY.md,
`tests/acceptance/5367/` (README, `unchanged.rs`, twins) and `tests/acceptance/5335-redraft-5409/` for layout.
`node scripts/design-section.mjs --issue 5367 --all` prints `BLOCKED` (the issue is closed), so the design's Logic:
sandbox and Logic: work across steps sections were read in `docs/canvas-primitives.md`. Code only for what a call
takes: `rewrite.rs` (`rewrite_as`, `Faults`), `check.rs` (`operator`). Not read: the retired test's `base.json`.

## Criterion and file

| Criterion | File › test | Replaces |
| --- | --- | --- |
| `#5367.3f970547` (AC2): "Every program without one of the instructions this task charges rewrites to the same bytes and is charged the same fuel as on the merge base" | `unchanged.rs` › `criterion_3f970547_every_seeded_program_without_an_integer_divide_multiply_or_int_float_conversion_rewrites_to_the_recorded_bytes_and_is_charged_the_recorded_fuel_at_adr_0099s_units` | `cargo -p deep-logic --test acceptance_5367_unchanged › every_seeded_program_without_an_integer_divide_multiply_or_int_float_conversion_rewrites_to_the_merge_bases_bytes_and_is_charged_its_fuel` |

The 300 programs are #5367's generator, copied: a Rust test file can't import another's functions without its
`#[test]`s, which would run the retired test again. Each program is checked to hold no integer divide, remainder or
multiply and no conversion between integers and floats, admitted by the subset check, then rewritten and run as a
provider (`gen`) and as a logic item (`step`). Its program hash, rewritten hashes and fuel are compared with
`base.json`, which the test printed (`RECORDING` line) at `4a43cfad6b` and is saved with that `commit`. Programs that
hold `i32.popcnt` are in it at ADR 0099's 15 units. A main that changes these programs' rewrite makes it stale, and a
blind redraft records it again.

## The planted twin

`twins.json` names `integer-add-two-units`: one line after `rewrite_as`'s signature sets
`Faults::integer_add_two_units`, which charges `i32.add`, `i32.sub`, `i64.add` and `i64.sub` 2 units, as a charge keyed
on every integer arithmetic instruction would. Every seeded program's loop counts down with `i32.sub`, so each
rewrites to other bytes and the test fails naming the seeds.

## Wiring

`crates/deep-logic/Cargo.toml` at the base lacks it; the implementer adds:

```toml
[[test]]
name = "acceptance_5367_redraft_5408_unchanged"
path = "../../tests/acceptance/5367-redraft-5408/unchanged.rs"
```

## Run it

```sh
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 sh scripts/lease cargo test --locked -p deep-logic --test acceptance_5367_redraft_5408_unchanged --no-run
node scripts/throttle.mjs test --wait 60 -- cargo test --locked -p deep-logic --test acceptance_5367_redraft_5408_unchanged
```

At the base the `[[test]]` entry was stood in by an untracked one-line file in `crates/deep-logic/tests/`
`include!`-ing `unchanged.rs`, deleted afterwards. `RUNS.txt` holds the recording run, the pass and the twin, with the
load.
