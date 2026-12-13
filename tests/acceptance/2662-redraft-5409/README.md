# Blind redraft of #2662's criteria 5 and 6 for #5409

#5367 (ADR 0096) charges an integer multiply 2 fuel units, a divide 7, a remainder 12 and a conversion between an
integer and a float 7. `tests/acceptance/2662/goldens.rs` and `live_record.rs` compare programs holding `i64.mul`,
`i32.mul` and `f64.convert_i64_*` with a golden and a bake recorded at one unit each on #2662's merge base, so both
are retired in `known-failures/acceptance-2662.json`. This job redrafts their criteria blind at base `24996ee784`
(main, holding ADR 0094, 0095 and 0096's units) and records both fixtures there. The implementing agent doesn't edit
these files (AGENTS.md, Proof).

## What was read

Issue #5409 and its table, issue #2662 (its six criteria), `node scripts/design-section.mjs --issue 5409 --all` and
`--issue 2662 --all`, ADRs 0094, 0095 and 0096, AGENTS.md, GLOSSARY.md, `tests/acceptance/2662/` and
`known-failures/acceptance-2662.json`. Code only for what a call takes: `rewrite.rs` (`Faults`).

## Criteria and files

| Criterion | File › test | Replaces (known-failures id) |
| --- | --- | --- |
| `#2662.7a6f9cf9` (AC6): "… every logic golden hashes the same …" | `goldens.rs` › `ac6_7a6f9cf9_a_golden_recorded_on_a_base_with_adr_0096s_units_matches_step_for_step_and_verifies_pass` | `cargo -p deep-logic --test acceptance_2662_goldens › ac6_a_golden_recorded_on_the_merge_base_matches_step_for_step` |
| `#2662.671c059c` (AC5): "A live view stepped 1,000 times with no reader builds no record value, counted by the test, and a bake of the same steps writes the record the merge base writes" | `live_record.rs` › `ac5_671c059c_a_live_view_stepped_1000_times_with_no_reader_builds_no_record_value_and_a_bake_writes_the_record_recorded_at_adr_0096s_units` | `cargo -p deep-logic --test acceptance_2662_live_record › ac5_a_live_view_stepped_1000_times_with_no_reader_builds_no_record_value` |

Both files take `../2662/common.rs` by `#[path]` (the piece, the checked world, `untimed`, `sha`, `first_difference`)
and copy only the retired tests' programs and pieces, which sit in files whose `#[test]`s would run again if taken
whole. The fixtures are this folder's:

- `fixtures/golden.json`: `golden` of the mixer piece (three items at 60 Hz, 240 steps, a checkpoint every 30), printed
  by `goldens.rs` under `DEEP_5409_PRINT=1` at `24996ee784`. The test needs this build's golden to match it step for
  step and checkpoint for checkpoint, and `golden_verify` of it to read `PASS` (its bake key covers the rewritten
  program, so fuel units reach it).
- `fixtures/live-bake.json`: the 1,000-step bake's step hashes, checkpoints and the SHA-256 of its record less its
  times (each step's fuel included), printed by `live_record.rs` under `DEEP_5409_PRINT=1` at `24996ee784`. The test
  steps a pipelined `live::View` 1,000 frames and needs `deep_logic::world::record_values()` to rise by 0, then the bake
  to match the fixture.

## The planted twin

`twins.json` names `divide-multiply-convert-one-unit` for both criteria: a rewrite that charges `i32.mul`, `i32.div_u`,
`i64.rem_u` and the conversions `Faults::divide_multiply_convert_one_unit` lists at one unit, as before #5367. Both
programs hold `i32.mul` and the mixer `f64.convert_i64_u`, so the golden's bake key and the bake's fuel change:
`goldens.rs` fails on `golden_verify`'s verdict, `live_record.rs` on the record's hash.

## Run them

`[[test]] acceptance_2662_redraft_5409_goldens` and `acceptance_2662_redraft_5409_live_record` in
`crates/deep-logic/Cargo.toml`.

```sh
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 sh scripts/lease cargo test --locked -p deep-logic --test acceptance_2662_redraft_5409_goldens --test acceptance_2662_redraft_5409_live_record --no-run
node scripts/throttle.mjs test --wait 60 -- cargo test --locked -p deep-logic --test acceptance_2662_redraft_5409_goldens --test acceptance_2662_redraft_5409_live_record
```

`RUNS.txt` holds the recording run, the run at the base and the run on the twin, with the load.
