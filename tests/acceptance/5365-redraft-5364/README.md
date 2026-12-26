# Blind redraft of #5365's criterion 2 for #5364

#5364 (ADR 0107) re-derives the scalar float, integer and vector fuel units against a new metering record, read on
ADR 0104's benchmark. `tests/acceptance/5365/unchanged.rs` compares 300 seeded programs without a vector instruction
with a `base.json` recorded at #5365's merge base `b4a7767487`. Those programs hold scalar float arithmetic, integer
multiplies, divides and remainders, conversions, `popcnt` and `ctz`, whose units #5364 moves, so the suite fails at
#5364's units on their fuel, not on what its criterion is about, and #5364 retires it. This job redrafts its criterion
blind at base `a6a5dbf51c` (branch `claude/issue-5364-mac18-units`, holding #5364's units). The implementing agent
doesn't edit these files (AGENTS.md, Proof).

## What was read

Issues #5364, #5365, #5335, #5367, #5408 and #5409; `node scripts/design-section.mjs --issue 5364 --all`; ADRs 0094
to 0107 on the fuel; AGENTS.md and GLOSSARY.md; `tests/acceptance/5365/` (README, `unchanged.rs`, twins, lane,
`BASE-FAILURE.txt`) and the redraft folders e249a1e789 added for their layout. Code only for what a call takes:
`rewrite.rs` (`rewrite_as`, `Faults`), `check.rs` (`operator`) and `deep_sandbox_wasmtime`'s `Runner`, `Call` and
`Outcome`. The retired `base.json` was opened for its layout only; none of its values is used.

## Criterion and file

| Criterion | File › test | Replaces (known-failures id) |
| --- | --- | --- |
| `#5365.5c0bb7ec` (AC2): "Every program without a vector instruction rewrites to the same bytes and is charged the same fuel as on the merge base" | `unchanged.rs` › `criterion_5c0bb7ec_every_seeded_program_without_a_vector_instruction_rewrites_to_the_recorded_bytes_and_is_charged_the_recorded_fuel_at_5364s_units` | `cargo -p deep-logic --test acceptance_5365_unchanged › criterion_5c0bb7ec_every_seeded_program_without_a_vector_instruction_rewrites_to_the_merge_bases_bytes_and_is_charged_its_fuel` |

The 300 programs (seeds 0 to 299) are the retired suite's generator, copied: a Rust test file can't import another's
functions without its `#[test]`s. Each program is checked through `check::operator` to hold no instruction of the
`simd` proposal, and through the subset check to be admitted. Each is then rewritten and run as a provider (`gen`,
`Mode::Plain`) and as a logic item (`step`, `Mode::Logic`), and must run without a trap. Its program hash, rewritten
hashes and fuel are compared with `base.json`, which the test printed (`RECORDING` line) at `a6a5dbf51c` and is saved
with that `commit`, one program a line. Without `base.json` the test reads `BLOCKED`, never a pass. A main that
changes how these programs are rewritten makes it stale, and a blind redraft records it again.

## The planted twin

`twins.json` names `scalar-float-one-unit`, the twin #5365's suite gave this criterion: one line after `rewrite_as`'s
signature sets `Faults::scalar_float_one_unit`, which charges each scalar float instruction 1 unit, as a change that
moved the float lanes' charge onto the scalar float path, or the other way round, would. 235 of the 300 programs rewrite to other bytes or are charged other fuel, and the test fails naming them.

## Wiring

```toml
[[test]]
name = "acceptance_5365_redraft_5364_unchanged"
path = "../../tests/acceptance/5365-redraft-5364/unchanged.rs"
```

## Run it

```sh
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 sh scripts/lease cargo test --locked -p deep-logic --test acceptance_5365_redraft_5364_unchanged --no-run
node scripts/throttle.mjs test --wait 60 -- cargo test --locked -p deep-logic --test acceptance_5365_redraft_5364_unchanged
```

`RUNS.txt` holds the recording run, the pass and the twin, with the load.
