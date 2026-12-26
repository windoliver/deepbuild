# Blind redraft of #2662's criteria 5 and 6 for #5364

#5364 (ADR 0107) re-derives the scalar float, integer and vector fuel units against a new metering record, read on
ADR 0104's benchmark. `tests/acceptance/2662-redraft-5409/goldens.rs` and `live_record.rs` compare programs holding
`i64.mul`, `i32.mul` and `f64.convert_i64_*` with a golden and a bake recorded at `24996ee784`, with ADR 0096's units,
so both fail at #5364's units on the fuel, not on what their criteria are about, and #5364 retires them. This job
redrafts their criteria blind at base `a6a5dbf51c` (branch `claude/issue-5364-mac18-units`, holding #5364's units)
and records both fixtures there. The implementing agent doesn't edit these files (AGENTS.md, Proof).

## What was read

Issues #5364, #2662 (its six criteria), #5335, #5365, #5367, #5408 and #5409; `node scripts/design-section.mjs
--issue 5364 --all`; ADRs 0094 to 0107 on the fuel; AGENTS.md and GLOSSARY.md; `tests/acceptance/2662-redraft-5409/`
(README, both files, twins, lane, `RUNS.txt`). Code only for what a call takes: `rewrite.rs` (`rewrite_as`,
`Faults`). The retired fixtures were opened for their layout only; none of their values is used.

## Criteria and files

| Criterion | File › test | Replaces (known-failures id) |
| --- | --- | --- |
| `#2662.7a6f9cf9` (AC6): "… every logic golden hashes the same …" | `goldens.rs` › `ac6_7a6f9cf9_a_golden_recorded_on_a_base_with_adr_0107s_units_matches_step_for_step_and_verifies_pass` | `cargo -p deep-logic --test acceptance_2662_redraft_5409_goldens › ac6_7a6f9cf9_a_golden_recorded_on_a_base_with_adr_0096s_units_matches_step_for_step_and_verifies_pass` |
| `#2662.671c059c` (AC5): "A live view stepped 1,000 times with no reader builds no record value, counted by the test, and a bake of the same steps writes the record the merge base writes" | `live_record.rs` › `ac5_671c059c_a_live_view_stepped_1000_times_with_no_reader_builds_no_record_value_and_a_bake_writes_the_record_recorded_at_adr_0107s_units` | `cargo -p deep-logic --test acceptance_2662_redraft_5409_live_record › ac5_671c059c_a_live_view_stepped_1000_times_with_no_reader_builds_no_record_value_and_a_bake_writes_the_record_recorded_at_adr_0096s_units` |

Both files take `../2662/common.rs` by `#[path]` (the piece, the checked world, `untimed`, `sha`, `first_difference`)
and copy the retired redraft's programs and pieces unchanged, which sit in files whose `#[test]`s would run again if
taken whole. The fixtures are this folder's:

- `fixtures/golden.json`: `golden` of the mixer piece (three items at 60 Hz, 240 steps, a checkpoint every 30), printed
  by `goldens.rs` under `DEEP_5364_PRINT=1` at `a6a5dbf51c`. The test needs this build's golden to match it step for
  step and checkpoint for checkpoint, and `golden_verify` of it to read `PASS` (its bake key covers the rewritten
  program, so fuel units reach it).
- `fixtures/live-bake.json`: the 1,000-step bake's step hashes, checkpoints and the SHA-256 of its record less its
  times (each step's fuel included), printed by `live_record.rs` under `DEEP_5364_PRINT=1` at `a6a5dbf51c`. The test
  steps a pipelined `live::View` 1,000 frames and needs `deep_logic::world::record_values()` to rise by 0, then the bake
  to match the fixture.

Without its fixture each test reads `BLOCKED`, never a pass. A main that changes these programs' fuel makes them
stale, and a blind redraft records them again.

## The planted twin

`twins.json` names `divide-multiply-convert-one-unit` for both criteria, the twin the retired redraft gave them: one
line after `rewrite_as`'s signature sets `Faults::divide_multiply_convert_one_unit`, which charges the integer
multiplies, divides and remainders and the conversions between integers and floats one unit each, as before #5367.
Both programs hold `i32.mul` and `i64.mul`, so the golden's bake key and the bake's fuel change: `goldens.rs` fails on `golden_verify`'s verdict (`FAIL`, `keys_match` false), `live_record.rs` on the record's hash.

## Run them

`[[test]] acceptance_2662_redraft_5364_goldens` and `acceptance_2662_redraft_5364_live_record` in
`crates/deep-logic/Cargo.toml`.

```sh
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 sh scripts/lease cargo test --locked -p deep-logic --test acceptance_2662_redraft_5364_goldens --test acceptance_2662_redraft_5364_live_record --no-run
node scripts/throttle.mjs test --wait 60 -- cargo test --locked -p deep-logic --test acceptance_2662_redraft_5364_goldens --test acceptance_2662_redraft_5364_live_record
```

`RUNS.txt` holds the recording run, the run at the base and the run on the twin, with the load.
