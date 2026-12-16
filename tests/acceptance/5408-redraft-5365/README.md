# Blind redraft of #5408's criterion 2 for #5365

#5365 recalibrates ADR 0094's vector units against the metering record: `units` and `vector_units` in
`crates/deep-canvas-sandbox/src/rewrite.rs` charge a vector instruction 1 to 16 units by class, and every scalar
instruction keeps its units. `tests/acceptance/5408/unchanged.rs` compares 300 seeded programs with a `base.json`
recorded at `5f4657f3b4`, with ADR 0094's first vector units. Those programs hold `i32x4.splat`,
`i32x4.extract_lane`, `i32x4.add`, `i32x4.sub`, `v128.load` and `v128.store`, so it fails at #5365's units on the
vector instructions' fuel, not on what its criterion is about, and #5365 retires it. This job redrafts its criterion
blind, at base `7ab9042b66`, which holds #5365's vector units and ADR 0095, 0096 and 0099's scalar units. The
implementing agent doesn't edit these files (AGENTS.md, Proof).

## What was read

Issues #5365, #5408, #5335 and #5367; ADRs 0094, 0095, 0096 and 0099; AGENTS.md and GLOSSARY.md;
`node scripts/design-section.mjs --issue 5365` (Logic: sandbox); and `tests/acceptance/5408/` (README,
`unchanged.rs`, twins, lane). Code only for what a call takes: `rewrite.rs` (`rewrite_as`, `Faults`, `units`,
`vector_units`), `check.rs` (`operator`, `instruction_name`) and `deep_sandbox_wasmtime`'s `Runner`, `Call` and
`Outcome`. The retired `base.json` wasn't read.

## Criterion and file

| Criterion | File › test | Replaces |
| --- | --- | --- |
| `#5408.6998cf51` (AC2): "Every program without one of the instructions this task charges rewrites to the same bytes and is charged the same fuel as on the merge base" ("the instructions this task charges": `i32.popcnt`, `i64.popcnt`, `i32.ctz`, `i64.ctz`; ADR 0099) | `unchanged.rs` › `criterion_6998cf51_every_seeded_program_without_popcnt_or_ctz_rewrites_to_the_recorded_bytes_and_is_charged_the_recorded_fuel_at_5365s_vector_units` | `cargo -p deep-logic --test acceptance_5408_unchanged` › `every_seeded_program_without_a_unary_integer_instruction_the_scope_names_rewrites_to_the_merge_bases_bytes_and_is_charged_its_fuel` |

The 300 programs (seeds 0 to 299) are the retired suite's generator, copied, with eight more kinds of statement. The
retired suite was written before ADR 0099 chose which unary instructions to charge, so it left out every unary
integer instruction #5408's Scope names. ADR 0099 charges `popcnt` and `ctz` alone, so the generator also draws
statements holding what it keeps as before: `i32.clz`, `i64.clz`, `i32.eqz`, `i64.eqz`, `i32.extend8_s`, `i32.extend16_s`, `i64.extend32_s`,
`i32.wrap_i64`, `i64.extend_i32_s` and `i64.extend_i32_u`, and the vector `i8x16.popcnt`, whose units ADR 0099 leaves
to ADR 0094. Its statements hold ADR 0095's float arithmetic and ADR 0096's `i32.mul`, `i64.rem_u`, `f64.convert_i32_s` and
`i32.trunc_sat_f64_s` too.

Each program is checked through the instruction names `check::operator` gives to hold none of `i32.popcnt`,
`i64.popcnt`, `i32.ctz` and `i64.ctz`, and through the subset check to be admitted. Each is then rewritten and run as a
provider (`gen`, `Mode::Plain`) and as a logic item (`step`, `Mode::Logic`), and must run without a trap. Its program
hash, rewritten hashes and fuel are compared with `base.json`, which the test printed (`RECORDING` line) at
`7ab9042b66` and is saved with that `commit`, one program a line. Without `base.json` the test reads `BLOCKED`, never
a pass. A main that changes how these programs are rewritten makes it stale, and a blind redraft records it again.

## The planted twin

`twins.json` names `integer-add-two-units`, the twin the retired suite gave this criterion: one line after
`rewrite_as`'s signature sets `Faults::integer_add_two_units`, which charges `i32.add`, `i32.sub`, `i64.add` and
`i64.sub` 2 units, as a charge keyed too widely on integer instructions would. Every seeded program's loop counts down
with `i32.sub`, so each rewrites to other bytes and the test fails naming the seeds.

## Wiring

`crates/deep-logic/Cargo.toml` at the base lacks it; the implementer adds:

```toml
[[test]]
name = "acceptance_5408_redraft_5365_unchanged"
path = "../../tests/acceptance/5408-redraft-5365/unchanged.rs"
```

## Run it

```sh
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 sh scripts/lease cargo test --locked -p deep-logic --test acceptance_5408_redraft_5365_unchanged --no-run
node scripts/throttle.mjs test --wait 60 -- cargo test --locked -p deep-logic --test acceptance_5408_redraft_5365_unchanged
```

At the base the `[[test]]` entry was stood in by an untracked one-line file in `crates/deep-logic/tests/`
`include!`-ing `unchanged.rs`, deleted afterwards. `RUNS.txt` holds the recording run, the pass and the twin, with the
load.
