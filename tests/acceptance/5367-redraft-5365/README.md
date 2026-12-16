# Blind redraft of #5367's criterion 2 for #5365

#5365 recalibrates ADR 0094's vector units against the metering record: `units` and `vector_units` in
`crates/deep-canvas-sandbox/src/rewrite.rs` charge a vector instruction 1 to 16 units by class, and every scalar
instruction keeps its units. `tests/acceptance/5367-redraft-5408/unchanged.rs` compares 300 seeded programs without
#5367's instructions with a `base.json` recorded at `4a43cfad6b`, with ADR 0094's first vector units. Those programs
hold `i32x4.splat`, `i32x4.extract_lane`, `i32x4.add`, `i32x4.sub`, `v128.load` and `v128.store`, so it fails at
#5365's units on the vector instructions' fuel, not on what its criterion is about, and #5365 retires it. This job
redrafts its criterion blind, at base `7ab9042b66`, which holds #5365's vector units and ADR 0095, 0096 and 0099's
scalar units. The implementing agent doesn't edit these files (AGENTS.md, Proof).

## What was read

Issues #5365, #5367, #5335 and #5408; ADRs 0094, 0095, 0096 and 0099; AGENTS.md and GLOSSARY.md;
`node scripts/design-section.mjs --issue 5365` (Logic: sandbox); and `tests/acceptance/5367-redraft-5408/` (README,
`unchanged.rs`, twins, lane, `RUNS.txt`). Code only for what a call takes: `rewrite.rs` (`rewrite_as`, `Faults`,
`units`, `vector_units`), `check.rs` (`operator`, `instruction_name`) and `deep_sandbox_wasmtime`'s `Runner`, `Call`
and `Outcome`. The retired `base.json` wasn't read.

## Criterion and file

| Criterion | File › test | Replaces |
| --- | --- | --- |
| `#5367.3f970547` (AC2): "Every program without one of these instructions rewrites to the same bytes and is charged the same fuel as on the merge base" ("these": an integer multiply, divide or remainder, or a conversion between an integer and a float, `reinterpret` included; ADR 0096) | `unchanged.rs` › `criterion_3f970547_every_seeded_program_without_an_integer_divide_multiply_or_int_float_conversion_rewrites_to_the_recorded_bytes_and_is_charged_the_recorded_fuel_at_5365s_vector_units` | `cargo -p deep-logic --test acceptance_5367_redraft_5408_unchanged` › `criterion_3f970547_every_seeded_program_without_an_integer_divide_multiply_or_int_float_conversion_rewrites_to_the_recorded_bytes_and_is_charged_the_recorded_fuel_at_adr_0099s_units` |

The 300 programs (seeds 0 to 299) are the retired suite's generator, copied: a Rust test file can't import another's
functions without its `#[test]`s. Its statements hold scalar float arithmetic, `i32.popcnt`, integer vector lanes
and the one-unit instructions around them. Each program is checked through the instruction names `check::operator` gives to
hold no integer multiply, divide, remainder or `trunc`, no `convert` and no `reinterpret`, and through the subset check
to be admitted. Each is then rewritten and run as a provider (`gen`, `Mode::Plain`) and as a logic item (`step`,
`Mode::Logic`), and must run without a trap. Its program hash, rewritten hashes and fuel are compared with
`base.json`, which the test printed (`RECORDING` line) at `7ab9042b66` and is saved with that `commit`, one program a
line. Without `base.json` the test reads `BLOCKED`, never a pass. A main that changes how these programs are rewritten
makes it stale, and a blind redraft records it again.

## The planted twin

`twins.json` names `integer-add-two-units`: one line after `rewrite_as`'s signature sets
`Faults::integer_add_two_units`, which charges `i32.add`, `i32.sub`, `i64.add` and `i64.sub` 2 units, as a charge keyed
on every integer arithmetic instruction would. Every seeded program's loop counts down with `i32.sub`, so each
rewrites to other bytes and the test fails naming the seeds.

## Wiring

`crates/deep-logic/Cargo.toml` at the base lacks it; the implementer adds:

```toml
[[test]]
name = "acceptance_5367_redraft_5365_unchanged"
path = "../../tests/acceptance/5367-redraft-5365/unchanged.rs"
```

## Run it

```sh
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 sh scripts/lease cargo test --locked -p deep-logic --test acceptance_5367_redraft_5365_unchanged --no-run
node scripts/throttle.mjs test --wait 60 -- cargo test --locked -p deep-logic --test acceptance_5367_redraft_5365_unchanged
```

At the base the `[[test]]` entry was stood in by an untracked one-line file in `crates/deep-logic/tests/`
`include!`-ing `unchanged.rs`, deleted afterwards. `RUNS.txt` holds the recording run, the pass and the twin, with the
load.
