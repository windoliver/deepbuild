# Blind redraft of #5335's criterion 2 for #5409

#5367 (ADR 0096) charges an integer multiply 2 fuel units, a divide 7, a remainder 12 and a conversion between an
integer and a float 7. `tests/acceptance/5335/float_free.rs` compares 300 seeded programs, each holding an `i32.mul`,
with `base.json`, recorded at one unit each on #5335's merge base, so it is retired in
`known-failures/acceptance-5335.json`. This job redrafts its criterion blind, at base `24996ee784` (main, holding
ADR 0094, 0095 and 0096's units). The implementing agent doesn't edit these files (AGENTS.md, Proof).

## What was read

Issue #5409 and its table, issue #5335 (its two criteria), `node scripts/design-section.mjs --issue 5409 --all` and
`--issue 5335 --all`, ADRs 0094, 0095 and 0096, AGENTS.md, GLOSSARY.md, `tests/acceptance/5335/` and
`known-failures/acceptance-5335.json`. Code only for what a call takes: `rewrite.rs` (`rewrite_as`, `Faults`, `units`),
`check.rs` (`operator`).

## Criterion and file

| Criterion | File › test | Replaces (known-failures id) |
| --- | --- | --- |
| `#5335.c99400df` (AC2): "Every program without a float instruction rewrites to the same bytes and is charged the same fuel as on the merge base" | `float_free.rs` › `c99400df_every_seeded_program_without_a_float_instruction_rewrites_to_the_recorded_bytes_and_is_charged_the_recorded_fuel_at_adr_0096s_units` | `cargo -p deep-logic --test acceptance_5335_float_free › every_seeded_program_without_a_float_instruction_rewrites_to_the_merge_bases_bytes_and_is_charged_its_fuel` |

The 300 programs are #5335's generator, copied: a Rust test file can't import another's functions without its
`#[test]`s, which would run the retired test again. Each program is checked to hold no float instruction and at
least one integer multiply, divide or remainder (the instructions ADR 0096 charges above one unit), then rewritten
and run as a provider (`gen`) and as a logic item (`step`). Its program hash, rewritten hash and fuel are compared
with `base.json`, which the test printed (`RECORDING` line) at `24996ee784` and is saved with that `commit`. A main
that changes these programs' rewrite makes it stale, and a blind redraft records it again.

## The planted twin

`twins.json` names `divide-multiply-convert-one-unit`: a rewrite that charges `i32.mul`, `i32.div_u`, `i64.rem_u` and
the conversions `Faults::divide_multiply_convert_one_unit` lists at one unit, as before #5367. Every seeded program
holds `i32.mul` in its `$h1`, so each rewrites to other bytes and the test fails naming the seeds.

## Run it

`[[test]] acceptance_5335_redraft_5409_float_free` in `crates/deep-logic/Cargo.toml`.

```sh
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 sh scripts/lease cargo test --locked -p deep-logic --test acceptance_5335_redraft_5409_float_free --no-run
node scripts/throttle.mjs test --wait 60 -- cargo test --locked -p deep-logic --test acceptance_5335_redraft_5409_float_free
```

`RUNS.txt` holds the run at the base and on the twin, with the load.
