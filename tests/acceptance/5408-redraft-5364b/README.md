# Second blind redraft of #5408's criterion 2 at #5364's units

ADR 0107 (#5364) re-derived every fuel unit on the Mac18,1 record: scalar float arithmetic 7, 8, 14 and 18, integer
multiply 3, divide 8, remainder 14, the one-unit vector class 2 and the other vector classes one more. A recording of
programs without `popcnt` or `ctz` made before it no longer matches what they are charged. This job redrafts #5408's
criterion fresh and blind at base `a6a5dbf51c`, which holds those units, and records its fixture there. The
implementing agent doesn't edit these files (AGENTS.md, Proof).

## What was read

Issues #5408 and #5364, `node scripts/design-section.mjs --issue 5408` and `--issue 5364` (Logic: sandbox, Logic: work
across steps), ADR 0107, AGENTS.md and GLOSSARY.md. Code only for what a call takes: `rewrite.rs` (`rewrite_as`,
`Faults`, `units`, `vector_units`, `hash`, `FUEL`), `check.rs` (`check`, `operator`) and `deep_sandbox_wasmtime`'s
`Runner`, `Call` and `Outcome`.

## Criterion and file

| Criterion | File › test |
| --- | --- |
| `#5408.6998cf51` (AC2): "Every program without one of the instructions this task charges rewrites to the same bytes and is charged the same fuel as on the merge base" ("the instructions this task charges": `i32.popcnt`, `i64.popcnt`, `i32.ctz`, `i64.ctz`) | `unchanged.rs` › `criterion_6998cf51_every_seeded_program_without_popcnt_or_ctz_rewrites_to_the_bytes_and_is_charged_the_fuel_recorded_at_adr_0107s_units` |

The test draws 300 seeded programs (seeds 0 to 299) from 32 kinds of statement over `i32`, `i64`, `f64` and `f32`
locals: the unary integer instructions charged one unit (`clz`, `eqz`, `extend8_s`, `extend16_s`, `extend32_s`,
`extend_i32_s`, `extend_i32_u`, `wrap_i64`); integer multiply, divide and remainder; `f64.convert_i32_u` and
`i64.trunc_sat_f64_s`; scalar float sub, div, sqrt, abs, neg, trunc and demote; vector `i8x16.popcnt`, `f64x2.add`,
`v128.bitselect`, `v128.const`, `i8x16.bitmask`, `i16x8.sub_sat_u`, `splat` and `extract_lane_s`; loads and stores,
`memory.fill` and `memory.copy`; `if`, `br_table`, `select`, a direct and an indirect call. Every program's loop also
adds with `i32x4.add`. Each is checked, through wasmparser's `Operator`, to hold none of `i32.popcnt`, `i64.popcnt`,
`i32.ctz` and `i64.ctz` and to hold `i32x4.add`, and through the subset check to be admitted. Each is then rewritten
and run as a provider (`gen`, `Mode::Plain`) and as a logic item (`step`, `Mode::Logic`) with no trap. Its program
hash, both rewritten hashes and both fuels are compared with `base.json`, which the test printed (`RECORDING` line,
under `DEEP_5364B_RECORD=1`) at `a6a5dbf51c` and is saved with that `commit`, one program a line. Without `base.json`
the test reads `BLOCKED`, never a pass. A main that changes how these programs are rewritten makes it stale, and a
blind redraft records it again.

## The planted twin

`twins.json` names `vector-one-unit-class-at-one`: `vector_units`' last arm in `rewrite.rs` charges 1 for 2, the
one-unit vector class back at ADR 0094's one unit, as a recalibration that missed ADR 0107's vector classes would.
Every program's loop holds `i32x4.add`, charged 2 at the base, so each rewrites to other bytes and is charged other
fuel, and the test fails at its comparison with `base.json`, naming the seeds.

## Run it

`[[test]] acceptance_5408_redraft_5364b_unchanged` in `crates/deep-logic/Cargo.toml`.

```sh
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 scripts/lease cargo test --locked -p deep-logic --test acceptance_5408_redraft_5364b_unchanged --no-run
node scripts/throttle.mjs test --wait 60 -- cargo test --locked -p deep-logic --test acceptance_5408_redraft_5364b_unchanged
```

`RUNS.txt` holds the recording run, the run at the base and the run on the twin, with the load.
