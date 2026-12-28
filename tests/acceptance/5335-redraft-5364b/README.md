# Second blind redraft of #5335's criterion 2 at #5364's units

ADR 0107 (#5364) re-derived every fuel unit on the Mac18,1 record, integer ones included (multiply 3, divide 8,
remainder 14, `popcnt` 17, `ctz` 3, the one-unit vector class 2). A recording of programs without a float instruction
made before it no longer matches what they are charged. This job redrafts #5335's criterion fresh and blind at base
`a6a5dbf51c`, which holds those units, and records its fixture there. The implementing agent doesn't edit these files
(AGENTS.md, Proof).

## What was read

Issues #5335 and #5364, `node scripts/design-section.mjs --issue 5335` and `--issue 5364` (Logic: sandbox, Logic: work
across steps), ADR 0107, AGENTS.md and GLOSSARY.md. Code only for what a call takes: `rewrite.rs` (`rewrite_as`,
`Faults`, `units`, `hash`, `FUEL`), `check.rs` (`check`, `operator`) and `deep_sandbox_wasmtime`'s `Runner`, `Call`
and `Outcome`.

## Criterion and file

| Criterion | File › test |
| --- | --- |
| `#5335.c99400df` (AC2): "Every program without a float instruction rewrites to the same bytes and is charged the same fuel as on the merge base" | `float_free.rs` › `c99400df_every_seeded_program_without_a_float_instruction_rewrites_to_the_bytes_and_is_charged_the_fuel_recorded_at_adr_0107s_units` |

The test draws 300 seeded programs (seeds 0 to 299) from 24 kinds of statement over an `i32` and an `i64` local: add,
sub, rotate, shift, compare, `select`, `eqz`, `clz`, `ctz`, `popcnt`, sign extensions, integer multiply, divide and
remainder, loads and stores, `memory.fill` and `memory.copy`, `if`, `br_table`, a direct and an indirect call, and
integer vector lanes (`i16x8.add_sat_s`, `i32x4.mul`, `extract_lane`, `splat`). Every program's loop also divides by
`i64.div_s`. Each is checked, through the names `check::operator` gives, to hold no instruction with `f32` or `f64`
in its name and to hold `i64.div_s`, and through the subset check to be admitted. Each is then rewritten and run as a
provider (`gen`, `Mode::Plain`) and as a logic item (`step`, `Mode::Logic`) with no trap. Its program hash, both
rewritten hashes and both fuels are compared with `base.json`, which the test printed (`RECORDING` line, under
`DEEP_5364B_RECORD=1`) at `a6a5dbf51c` and is saved with that `commit`, one program a line. Without `base.json` the
test reads `BLOCKED`, never a pass. A main that changes how these programs are rewritten makes it stale, and a blind
redraft records it again.

## The planted twin

`twins.json` names `integer-divide-as-float`: one line after `rewrite_as`'s signature sets
`Faults::integer_divide_as_float`, which charges every integer divide and remainder the scalar float divide's 14 units,
as a float charge keyed too widely would. Every program's loop holds `i64.div_s`, charged 8 at the base, so each
rewrites to other bytes and is charged other fuel, and the test fails at its comparison with `base.json`, naming the
seeds.

## Run it

`[[test]] acceptance_5335_redraft_5364b_float_free` in `crates/deep-logic/Cargo.toml`.

```sh
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 scripts/lease cargo test --locked -p deep-logic --test acceptance_5335_redraft_5364b_float_free --no-run
node scripts/throttle.mjs test --wait 60 -- cargo test --locked -p deep-logic --test acceptance_5335_redraft_5364b_float_free
```

`RUNS.txt` holds the recording run, the run at the base and the run on the twin, with the load.
