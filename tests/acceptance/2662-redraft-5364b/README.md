# Second blind redraft of #2662's criteria 5 and 6 at #5364's units

ADR 0107 (#5364) re-derived every fuel unit on the Mac18,1 record: scalar float arithmetic 7, 8, 14 and 18, integer
multiply 3, divide 8, remainder 14, `popcnt` 17, `ctz` 3, and the one-unit vector class 2. A golden or bake recorded
before it no longer matches what a step is charged. This job redrafts #2662's two recorded-value criteria fresh and
blind at base `a6a5dbf51c`, which holds those units, and records both fixtures there. The implementing agent doesn't
edit these files (AGENTS.md, Proof).

## What was read

Issues #2662 and #5364, `node scripts/design-section.mjs --issue 2662` and `--issue 5364`, ADR 0107, AGENTS.md and
GLOSSARY.md. Code only for what a call takes: `rewrite.rs` (`Faults`, `units`, `FLOAT_UNITS`), `deep_logic::Logic`
(`golden`, `golden_verify`, `bake`), `deep_logic::live` (`View`, `Latched`), `world::record_values` and
`budget::pipelined`.

## Criteria and files

| Criterion | File › test |
| --- | --- |
| `#2662.7a6f9cf9` (AC6): "… every logic golden hashes the same …" | `goldens.rs` › `ac6_7a6f9cf9_a_golden_recorded_at_adr_0107s_units_hashes_the_same_step_for_step_and_verifies_pass` |
| `#2662.671c059c` (AC5): "A live view stepped 1,000 times with no reader builds no record value, counted by the test, and a bake of the same steps writes the record the merge base writes" | `live_record.rs` › `ac5_671c059c_a_live_view_stepped_1000_times_with_no_reader_builds_no_record_value_and_a_bake_writes_the_record_recorded_at_adr_0107s_units` |

`common.rs` holds what both files need: a piece from its programs' text, the checked piece, a value less its times,
its SHA-256 and the fixture reader.

- `goldens.rs` records the golden of a two-item piece at 60 Hz over 240 steps, a checkpoint every 40, with four
  entries of a slider on the track. Item `a` holds `f64.mul`, `f64.add`, `f64.sqrt`, `f64.div`, `i64.mul`, `i32.popcnt`
  and `f64.convert_i32_u`; item `b` reads `a.x` and holds `f64x2.mul`, `f64x2.add`, `f64x2.splat`, `i64.rem_u` and
  `f64.convert_i64_s`. The test needs every step hash, checkpoint hash and the occurrences hash to match
  `fixtures/golden.json`, then `golden_verify` of the recorded golden to read `PASS` (its bake key covers the rewritten
  programs, so the fuel units reach it).
- `live_record.rs` steps a pipelined `live::View` of one item at 30 Hz 1,000 frames and needs
  `deep_logic::world::record_values()` to rise by 0. A bake of the same 1,000 steps must then write
  `fixtures/live-bake.json`'s step hashes, each step's fuel, its checkpoints and the SHA-256 of its record less its
  times. The item holds `f64.mul`, `f64.add`, `f64.sqrt`, `f64.div`, `i64.rem_u`, `f64.convert_*` and `i32.ctz`.

Both fixtures were printed by the tests under `DEEP_5364B_RECORD=1` at `a6a5dbf51c` and are saved with that `base`.
Without them the tests read `BLOCKED`, never a pass.

## The planted twin

`twins.json` names `float-units-before-adr-0107` for both criteria: `FLOAT_UNITS` in `rewrite.rs` back at ADR 0095's
6, 7, 11 and 15, a rewrite that missed ADR 0107's scalar float units. Both pieces hold scalar float arithmetic, so the
golden's bake key and each baked step's fuel change: `goldens.rs` fails at `golden_verify`'s verdict against the
recorded golden, `live_record.rs` at the recorded fuel of the first step.

## Run them

`[[test]] acceptance_2662_redraft_5364b_goldens` and `acceptance_2662_redraft_5364b_live_record` in
`crates/deep-logic/Cargo.toml`.

```sh
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 scripts/lease cargo test --locked -p deep-logic --test acceptance_2662_redraft_5364b_goldens --test acceptance_2662_redraft_5364b_live_record --no-run
node scripts/throttle.mjs test --wait 60 -- cargo test --locked -p deep-logic --test acceptance_2662_redraft_5364b_goldens --test acceptance_2662_redraft_5364b_live_record
```

`RUNS.txt` holds the recording run, the run at the base and the run on the twin, with the load.
