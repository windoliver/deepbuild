# Second blind redraft of #5365's criterion 2 at #5364's units

ADR 0107 (#5364) re-derived every fuel unit on the Mac18,1 record, the scalar ones included (float arithmetic 7, 8, 14
and 18, integer multiply 3, divide 8, remainder 14, `popcnt` 17, `ctz` 3). A recording of programs without a vector
instruction made before it no longer matches what they are charged. This job redrafts #5365's criterion fresh and
blind at base `a6a5dbf51c`, which holds those units, and records its fixture there. The implementing agent doesn't edit
these files (AGENTS.md, Proof).

## What was read

Issues #5365 and #5364, `node scripts/design-section.mjs --issue 5365` and `--issue 5364` (Logic: sandbox), ADR 0107,
AGENTS.md and GLOSSARY.md. Code only for what a call takes: `rewrite.rs` (`rewrite_as`, `Faults`, `units`, `hash`,
`FUEL`), `check.rs` (`check`, `operator`) and `deep_sandbox_wasmtime`'s `Runner`, `Call` and `Outcome`.

## Criterion and file

| Criterion | File › test |
| --- | --- |
| `#5365.5c0bb7ec` (AC2): "Every program without a vector instruction rewrites to the same bytes and is charged the same fuel as on the merge base" | `vector_free.rs` › `criterion_5c0bb7ec_every_seeded_program_without_a_vector_instruction_rewrites_to_the_bytes_and_is_charged_the_fuel_recorded_at_adr_0107s_units` |

The test draws 300 seeded programs (seeds 0 to 299) from 30 kinds of statement over `i32`, `i64`, `f64` and `f32`
locals: integer arithmetic, multiply, divide, remainder, `popcnt`, `ctz`, `clz`; every scalar float class (add, sub,
mul, div, sqrt, abs, neg, min, max, copysign, floor, ceil, trunc, nearest, demote, promote); conversions and
`reinterpret`; float compares, loads and stores; `memory.fill` and `memory.copy`; `if`, `br_table`, a direct and an
indirect call. Every program's loop also runs `f64.mul` and `f64.add`. Each is checked, through the proposal
`check::operator` gives, to hold no `simd` instruction and to hold `f64.add` and `f64.mul`, and through the subset
check to be admitted. Each is then rewritten and run as a provider (`gen`, `Mode::Plain`) and as a logic item (`step`,
`Mode::Logic`) with no trap. Its program hash, both rewritten hashes and both fuels are compared with `base.json`,
which the test printed (`RECORDING` line, under `DEEP_5364B_RECORD=1`) at `a6a5dbf51c` and is saved with that
`commit`, one program a line. Without `base.json` the test reads `BLOCKED`, never a pass. A main that changes how these
programs are rewritten makes it stale, and a blind redraft records it again.

## The planted twin

`twins.json` names `scalar-float-one-unit`: one line after `rewrite_as`'s signature sets
`Faults::scalar_float_one_unit`, which charges every scalar float arithmetic instruction one unit, as a vector
recalibration that let the scalar classes slip would. Every program's loop holds `f64.mul` and `f64.add`, charged 7
each at the base, so each rewrites to other bytes and is charged other fuel, and the test fails at its comparison with
`base.json`, naming the seeds.

## Run it

`[[test]] acceptance_5365_redraft_5364b_vector_free` in `crates/deep-logic/Cargo.toml`.

```sh
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 scripts/lease cargo test --locked -p deep-logic --test acceptance_5365_redraft_5364b_vector_free --no-run
node scripts/throttle.mjs test --wait 60 -- cargo test --locked -p deep-logic --test acceptance_5365_redraft_5364b_vector_free
```

`RUNS.txt` holds the recording run, the run at the base and the run on the twin, with the load.
