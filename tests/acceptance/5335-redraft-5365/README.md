# Blind redraft of #5335's criterion 2 for #5365

#5365 recalibrates ADR 0094's vector units against the metering record: `units` and `vector_units` in
`crates/deep-canvas-sandbox/src/rewrite.rs` charge a vector instruction 1 to 16 units by class, and every scalar
instruction keeps its units. `tests/acceptance/5335-redraft-5408/float_free.rs` compares 300 seeded float-free
programs with a `base.json` recorded at `4a43cfad6b`, with ADR 0094's first vector units. Those programs hold
`i32x4.splat`, `i32x4.extract_lane`, `i32x4.add`, `i32x4.mul`, `v128.load` and `v128.store`, so it fails at #5365's
units on the vector instructions' fuel, not on what its criterion is about, and #5365 retires it. This job redrafts
its criterion blind, at base `7ab9042b66`, which holds #5365's vector units and ADR 0095, 0096 and 0099's scalar
units. The implementing agent doesn't edit these files (AGENTS.md, Proof).

## What was read

Issues #5365, #5335, #5367 and #5408; ADRs 0094, 0095, 0096 and 0099; AGENTS.md and GLOSSARY.md;
`node scripts/design-section.mjs --issue 5365` (Logic: sandbox); and `tests/acceptance/5335-redraft-5408/` (README,
`float_free.rs`, twins, lane, `RUNS.txt`) with `tests/acceptance/5335/twins.json`. Code only for what a call takes:
`rewrite.rs` (`rewrite_as`, `Faults`, `units`, `vector_units`), `check.rs` (`operator`, `instruction_name`) and
`deep_sandbox_wasmtime`'s `Runner`, `Call` and `Outcome`. The retired `base.json` was opened for its layout only; none
of its values is used.

## Criterion and file

| Criterion | File › test | Replaces |
| --- | --- | --- |
| `#5335.c99400df` (AC2): "Every program without a float instruction rewrites to the same bytes and is charged the same fuel as on the merge base" | `float_free.rs` › `c99400df_every_seeded_program_without_a_float_instruction_rewrites_to_the_recorded_bytes_and_is_charged_the_recorded_fuel_at_5365s_vector_units` | `cargo -p deep-logic --test acceptance_5335_redraft_5408_float_free` › `c99400df_every_seeded_program_without_a_float_instruction_rewrites_to_the_recorded_bytes_and_is_charged_the_recorded_fuel_at_adr_0099s_units` |

The 300 programs (seeds 0 to 299) are the retired suite's generator, copied: a Rust test file can't import another's
functions without its `#[test]`s. Each program is checked through the instruction names `check::operator` gives to
hold no `f32` or `f64` instruction and at least one integer multiply, divide or remainder (ADR 0096's charged
instructions), and through the subset check to be admitted. Each is then rewritten and run as a provider (`gen`,
`Mode::Plain`) and as a logic item (`step`, `Mode::Logic`), and must run without a trap. Its program hash, rewritten
hashes and fuel are compared with `base.json`, which the test printed (`RECORDING` line) at `7ab9042b66` and is saved
with that `commit`, one program a line. Without `base.json` the test reads `BLOCKED`, never a pass. A main that
changes how these programs are rewritten makes it stale, and a blind redraft records it again.

## The planted twin

`twins.json` names `integer-divide-as-float`, the twin #5335's own suite gave this criterion: one line after
`rewrite_as`'s signature sets `Faults::integer_divide_as_float`, which charges every integer divide and remainder as a
float divide (ADR 0095's 11 units), as a float charge keyed on the operation and not the type would. The programs that
hold `i32.div_u` or `i64.rem_s`, 155 of the 300, then rewrite to other bytes and are charged other fuel, and the test
fails naming them.

## Wiring

`crates/deep-logic/Cargo.toml` at the base lacks it; the implementer adds:

```toml
[[test]]
name = "acceptance_5335_redraft_5365_float_free"
path = "../../tests/acceptance/5335-redraft-5365/float_free.rs"
```

## Run it

```sh
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 sh scripts/lease cargo test --locked -p deep-logic --test acceptance_5335_redraft_5365_float_free --no-run
node scripts/throttle.mjs test --wait 60 -- cargo test --locked -p deep-logic --test acceptance_5335_redraft_5365_float_free
```

At the base the `[[test]]` entry was stood in by an untracked one-line file in `crates/deep-logic/tests/`
`include!`-ing `float_free.rs`, deleted afterwards. `RUNS.txt` holds the recording run, the pass and the twin, with the
load.
