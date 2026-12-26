# Blind redraft of #2662's fifth and sixth criteria at #5771's load units (5771b)

#5771 (ADR 0113) charges a scalar load 5 fuel units and a vector load 6 to 14 by its class; stores stay 1. A bake's
record holds each step's fuel, and a golden's bake key holds the rewritten program, so fixtures recorded at ADR
0107's units for a program with loads no longer match. This job redrafts the two criteria fresh at the base
`65b502d6c358588256fb923f37ceb31e716e579b` (main `b46c5d447e` plus #5771's load units) and records their fixtures
there. It saw only the issues, the design and that base, and no earlier suite for #2662. The implementing agent
doesn't edit these files (AGENTS.md, Proof); a dispute goes to a blind redraft of this job (design: Dogfooding).

## What was read

- Issue #2662 (its body and six criteria), and #5771 and #5364 for why the units moved, on December 21, 2026.
- `node scripts/design-section.mjs --issue 2662 --all` (Logic `logic@1`, Checkpoint ring, The cost model), ADR 0107
  and ADR 0113, AGENTS.md and GLOSSARY.md.
- The base, for surfaces only, never for expected values: `deep_logic::Logic::handle` and its calls `view`, `frame`,
  `bake`, `golden` and `golden_verify`; `deep_logic::world::record_values` (the count of record values the process's
  worlds have built); `deep_logic::live` (a view whose items step pipelined runs them on a logic thread with no
  record, and reports each ended step in its frame's `ended`); `deep_logic::budget::pipelined`; and
  `tests/acceptance/532/README.md` for the shape of those calls.

## Files

| File | Criterion | Test |
| --- | --- | --- |
| `live.rs` | 5 `#2662.671c059c` | `criterion_671c059c_a_live_view_stepped_1000_times_with_no_reader_builds_no_record_value_and_a_bake_of_those_steps_writes_the_record_the_base_writes` |
| `golden.rs` | 6 `#2662.7a6f9cf9` | `criterion_7a6f9cf9_a_golden_of_a_program_with_loads_and_stores_recorded_at_the_base_matches_step_for_step_and_verifies_pass` |
| `piece.rs` | 5 and 6 | The piece both run: one logic item whose program chases through memory with loads and stores |
| `live-bake.json` | 5 | The bake's record at the base: its keys, the SHA-256 of the record without its readings, and each step's hash and fuel |
| `golden.json` | 6 | The golden recorded at the base, with a `commit` field |
| `twins.json`, `twins/` | 5 and 6 | The planted wrong rewrite, as its wrong lines |
| `lane.json` | | The suite runs alone; it has no timed file |
| `RUNS.txt` | | The recording run, the run at the base and the twin's run, each with the load |

## The piece

One logic item, `mover`, writes four `i32`s at `writes_at` 4096. `init(seed)` stores 4,096 `i64`s through one 32 KiB
region; each `step(k)` runs 64 iterations of a chase through it: an `i64.load`, an `i32.load8_u` whose value moves
the next address, a `v128.load` and a `v128.load32_lane` into a vector, and an `i64.store` back, then stores its
position, its sum and a lane. So each step's fuel holds scalar and vector loads and stores.

## Criterion 5 (`live.rs`)

"A live view stepped 1,000 times with no reader builds no record value, counted by the test, and a bake of the same
steps writes the record the merge base writes."

- A live view with no reader is a `view` of the piece at a step rate of 30 Hz, where its item steps pipelined on the
  logic thread, whose steps nothing reads (a non-pipelined view keeps its steps for a later `baked` call, a reader).
  The test plays one 60 Hz frame at a time (`frame` with `play: true`) until its frames' `ended` lists name 1,000
  distinct steps, within the 40 s span, and counts `record_values()` from just after the view opened to then. It
  must be 0.
- Then a `bake` of the same piece and the same 1,000 steps. Its record is its `keys`, `steps`, `checkpoints`,
  `ranges` and `occurrences`, with every reading taken out (each field named `ns` or ending `_ns` or `_ms`, the CPU
  times a step took). The test compares the keys, each step's `[step, hash, fuel]` and the SHA-256 of that whole
  record with `live-bake.json`, recorded at the base under `DEEP_5771B_RECORD=1`. It fails naming the steps that
  differ, both sides. Without the file it reads `BLOCKED` and never passes.

"The record the merge base writes" is read as the record at this redraft's base: the change under test keeps every
step's bits and fuel, and a later change to how loads are charged makes the file stale; a blind redraft records it
again.

## Criterion 6 (`golden.rs`)

The sixth criterion's part this job was asked to redraft: "every logic golden hashes the same", read as a golden of
the piece at 60 Hz over 600 steps recorded at the base that matches step for step and verifies `PASS`. The test makes
the golden (`golden`), compares its item's 600 step hashes one by one with `golden.json`'s, and its `bake_key`,
`checkpoint_hashes` and `occurrences_hash`; then it runs `golden_verify` of the piece against the recorded golden,
which must read `PASS`. It fails naming each difference. Without `golden.json` it reads `BLOCKED`. The criterion's
other parts (`tests/acceptance/532/` and `546/` passing unchanged, and the two benchmarks' instruction counts) are
not redrafted here: they record no fixture at a base.

## The planted wrong rewrite

`loads-one-unit` adds one line after `rewrite_as`'s signature in `crates/deep-canvas-sandbox/src/rewrite.rs`, so the
fault reaches every caller:

```rust
pub fn rewrite_as(bytes: &[u8], faults: Faults, mode: Mode) -> Result<Rewritten, String> {
    let faults = Faults { loads_one_unit: true, ..faults };
```

`Faults::loads_one_unit` is a field at the base: it charges every load 1 unit, as before #5771. The piece's program
holds loads, so its rewritten bytes, its bake key and each step's fuel change: `live.rs` must fail naming the bake key
and the steps whose fuel differs, and `golden.rs` naming the bake key and `golden_verify`'s `FAIL`. The live count is
not what the twin moves; it holds at 0 either way. Keep the signature line as it is, or the twin goes stale.

## Wiring

The base lacks these entries; the implementer adds them to `crates/deep-logic/Cargo.toml`. The files use only public
APIs of `deep-logic` and its own dependencies (`deep-canvas-sandbox`, `wat`, `base64`, `serde_json`); no new
dependency. `piece.rs` is a module of each, by `#[path]`.

```toml
[[test]]
name = "acceptance_2662_redraft_5771b_live"
path = "../../tests/acceptance/2662-redraft-5771b/live.rs"

[[test]]
name = "acceptance_2662_redraft_5771b_golden"
path = "../../tests/acceptance/2662-redraft-5771b/golden.rs"
```

`live.rs` reads a count the whole process shares, so it is its own test target with one test.

## Run them

```sh
export CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0
sh scripts/lease cargo test --locked -p deep-logic --test acceptance_2662_redraft_5771b_live --test acceptance_2662_redraft_5771b_golden --no-run
node scripts/throttle.mjs test --wait 60 -- cargo test --locked -p deep-logic --test acceptance_2662_redraft_5771b_live
node scripts/throttle.mjs test --wait 60 -- cargo test --locked -p deep-logic --test acceptance_2662_redraft_5771b_golden
```

To record again at a new base: `DEEP_5771B_RECORD=1` and `-- --nocapture`, then save each `RECORDING` line's object
with a `commit` field naming that base.
