# Blind redraft of #2662's fifth and sixth criteria at #5771's units

Written blind by job 5771 (design: Dogfooding). Base: `65b502d6c358588256fb923f37ceb31e716e579b`, the branch
`claude/issue-5771-load-units` (main `b46c5d447e` plus #5771's load units, ADR 0113). #5771 charges a scalar load 5 fuel
units and vector loads 6 to 14 by class, so a step that loads spends other fuel and its program rewrites to other
bytes: a bake's record and a golden's bake keys recorded at ADR 0107's units no longer match. This suite records both
afresh at this base. The implementer never edits these files; a dispute goes to a blind redraft.

## What was read

- Issue #2662 (its body, Scope and criteria), and #5771 and #5364 for why the units moved.
- `node scripts/design-section.mjs --issue 2662 --all` (Logic `logic@1`, Checkpoint ring, The cost model) and
  `--issue 5771 --all` (Logic: sandbox); ADRs 0107 and 0113; AGENTS.md and GLOSSARY.md.
- For surfaces only, never expected values: `deep_logic::Logic::handle` and its calls `view`, `frame`, `bake`,
  `golden` and `golden_verify`; `deep_logic::live` (which views step pipelined, on a logic thread); the record's
  `deep_logic::world::record_values` count; `deep_canvas_sandbox::rewrite::hash`; `crates/deep-logic/tests/controls_542.rs`
  for how a piece names its program as an asset.

## Criteria, files, tests

| Criterion | File | Test |
| --- | --- | --- |
| `#2662.671c059c` A live view stepped 1,000 times with no reader builds no record value, counted by the test, and a bake of the same steps writes the record the merge base writes | `live_record.rs` | `criterion_671c059c_a_live_view_stepped_1000_times_with_no_reader_builds_no_record_value_and_a_bake_of_the_same_steps_writes_the_recorded_record` |
| `#2662.7a6f9cf9` (its golden part: every logic golden hashes the same) | `goldens.rs` | `criterion_7a6f9cf9_a_golden_recorded_at_the_base_matches_step_for_step_and_verifies_pass` |

Both run one piece: a logic item `chase` whose program fills a table of 1,024 word offsets in `init` and, each step,
chases 32 dependent `i32.load`s through it, sums them as `f64`, reads one `v128.load` lane and stores its state with
`i32.store` and `f64.store` into its writes `x` (two `i32`) and `sum` (one `f64`). So every step's fuel holds loads.

`live_record.rs`: the item steps at 30 Hz, which runs a live view pipelined, where nothing reads the steps' record.
The test opens a `view` over 40 s and plays 1,998 frames of 1/60 s. It asserts the last frame draws step 999, not
stale, that the frames' ended steps cover steps 0 to 999, and that `record_values()` did not move across the frames.
It then bakes the same piece for 1,000 steps and asserts the count moved by at least 1,000 (so the count reads), and
compares that bake's record with `live_bake.json`: the number of step rows, each step's fuel, and the SHA-256 of each
of its sections (`keys`, `steps`, `checkpoints`, `ranges`, `occurrences`, `traps`) with every reading of time (a key
`ns` or ending `_ns`) left out.

`goldens.rs`: the item steps at 60 Hz. The test records the piece's `golden` over 300 steps, compares its step hashes
with those of `golden.json` step for step, naming the first that differs, and its checkpoint hashes, then runs
`golden_verify` against the recorded golden and asserts `PASS`, no first step and matching bake keys.

`live_bake.json` and `golden.json` are the `RECORDING` lines the tests printed under `DEEP_57715771RECORD=1` at the
base, with a `commit` field naming it. Without either the test reads `BLOCKED`, never a pass.

Not redrafted here: the rest of `#2662.7a6f9cf9` (`tests/acceptance/532/` and `546/` pass unchanged, and the budgets'
retired instructions), which hold no recorded fuel of this suite's.

## The twin

`twins.json` names `loads-one-unit` for both: `twins/loads-one-unit/lines.json` adds one line after `rewrite_as`'s
signature, `let faults = Faults { loads_one_unit: true, ..faults };`, the merge base's one-unit loads (a `Faults`
field at the base). The program rewrites to other bytes, so its bake keys move, and each step spends other fuel, so
both tests must fail. Keep that signature line as it is, or the twin goes stale.

## Wiring

Add to `crates/deep-logic/Cargo.toml` (not in the base; this job edits nothing outside its folders):

```toml
[[test]]
name = "acceptance_2662_redraft_5771_live_record"
path = "../../tests/acceptance/2662-redraft-5771/live_record.rs"

[[test]]
name = "acceptance_2662_redraft_5771_goldens"
path = "../../tests/acceptance/2662-redraft-5771/goldens.rs"
```

## Run them

```sh
export CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0
sh scripts/lease cargo test --locked -p deep-logic --test acceptance_2662_redraft_5771_live_record --test acceptance_2662_redraft_5771_goldens --no-run
node scripts/throttle.mjs test --wait 60 -- cargo test --locked -p deep-logic --test acceptance_2662_redraft_5771_live_record --test acceptance_2662_redraft_5771_goldens
```

`lane.json`: alone, no timed or slow file. `RUNS.txt` holds the recording run, the run at the base and the twin's.
