# Blind redraft of #5408's criterion 2 for #5364

#5364 (ADR 0107) re-derives the scalar float, integer and vector fuel units against a new metering record, read on
ADR 0104's benchmark. `tests/acceptance/5408-redraft-5365/unchanged.rs` compares 300 seeded programs without
`popcnt` or `ctz` with a `base.json` recorded at `7ab9042b66`. Those programs hold scalar float arithmetic, ADR 0096's
integer multiply, remainder and conversions and `i8x16.popcnt`, whose units #5364 moves, so the suite fails at
#5364's units on their fuel, not on what its criterion is about, and #5364 retires it. This job redrafts its criterion
blind at base `a6a5dbf51c` (branch `claude/issue-5364-mac18-units`, holding #5364's units). The implementing agent
doesn't edit these files (AGENTS.md, Proof).

## What was read

Issues #5364, #5408, #5335, #5365, #5367 and #5409; `node scripts/design-section.mjs --issue 5364 --all`; ADRs 0094
to 0107 on the fuel; AGENTS.md and GLOSSARY.md; `tests/acceptance/5408-redraft-5365/` (README, `unchanged.rs`,
twins, lane, `RUNS.txt`). Code only for what a call takes: `rewrite.rs` (`rewrite_as`, `Faults`), `check.rs`
(`operator`) and `deep_sandbox_wasmtime`'s `Runner`, `Call` and `Outcome`. The retired `base.json` wasn't read.

## Criterion and file

| Criterion | File › test | Replaces (known-failures id) |
| --- | --- | --- |
| `#5408.6998cf51` (AC2): "Every program without one of the instructions this task charges rewrites to the same bytes and is charged the same fuel as on the merge base" ("the instructions this task charges": `i32.popcnt`, `i64.popcnt`, `i32.ctz`, `i64.ctz`; ADR 0099) | `unchanged.rs` › `criterion_6998cf51_every_seeded_program_without_popcnt_or_ctz_rewrites_to_the_recorded_bytes_and_is_charged_the_recorded_fuel_at_5364s_units` | `cargo -p deep-logic --test acceptance_5408_redraft_5365_unchanged › criterion_6998cf51_every_seeded_program_without_popcnt_or_ctz_rewrites_to_the_recorded_bytes_and_is_charged_the_recorded_fuel_at_5365s_vector_units` |

The 300 programs (seeds 0 to 299) are the retired suite's generator, copied: a Rust test file can't import another's
functions without its `#[test]`s. It draws the unary integer instructions ADR 0099 keeps at their units (`clz`, `eqz`,
the extends and `i32.wrap_i64`) and the vector `i8x16.popcnt` beside float arithmetic and ADR 0096's instructions.
Each program is checked through the instruction names `check::operator` gives to hold none of `i32.popcnt`,
`i64.popcnt`, `i32.ctz` and `i64.ctz`, and through the subset check to be admitted. Each is then rewritten and run as
a provider (`gen`, `Mode::Plain`) and as a logic item (`step`, `Mode::Logic`), and must run without a trap. Its
program hash, rewritten hashes and fuel are compared with `base.json`, which the test printed (`RECORDING` line) at
`a6a5dbf51c` and is saved with that `commit`, one program a line. Without `base.json` the test reads `BLOCKED`, never
a pass. A main that changes how these programs are rewritten makes it stale, and a blind redraft records it again.

## The planted twin

`twins.json` names `integer-add-two-units`, the twin the retired suite gave this criterion: one line after
`rewrite_as`'s signature sets `Faults::integer_add_two_units`, which charges `i32.add`, `i32.sub`, `i64.add` and
`i64.sub` 2 units, as a charge keyed too widely on integer instructions would. Every seeded program's loop counts down
with `i32.sub`. So all 300 rewrite to other bytes and the test fails naming the seeds.

## Wiring

```toml
[[test]]
name = "acceptance_5408_redraft_5364_unchanged"
path = "../../tests/acceptance/5408-redraft-5364/unchanged.rs"
```

## Run it

```sh
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 sh scripts/lease cargo test --locked -p deep-logic --test acceptance_5408_redraft_5364_unchanged --no-run
node scripts/throttle.mjs test --wait 60 -- cargo test --locked -p deep-logic --test acceptance_5408_redraft_5364_unchanged
```

`RUNS.txt` holds the recording run, the pass and the twin, with the load.
