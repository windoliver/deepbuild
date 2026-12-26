# Second blind redraft of #5367's criterion 2 at #5364's units

ADR 0107 (#5364) re-derived every fuel unit on the Mac18,1 record: scalar float arithmetic 7, 8, 14 and 18, `popcnt`
17, `ctz` 3, the one-unit vector class 2 and the other vector classes one more. A recording of programs without an
integer multiply, divide, remainder or integer-float conversion made before it no longer matches what they are
charged. This job redrafts #5367's criterion fresh and blind at base `a6a5dbf51c`, which holds those units, and records
its fixture there. The implementing agent doesn't edit these files (AGENTS.md, Proof).

## What was read

Issues #5367 and #5364, `node scripts/design-section.mjs --issue 5367` and `--issue 5364` (Logic: sandbox, Logic: work
across steps), ADR 0107, AGENTS.md and GLOSSARY.md. Code only for what a call takes: `rewrite.rs` (`rewrite_as`,
`Faults`, `units`, `hash`, `FUEL`), `check.rs` (`check`, `operator`) and `deep_sandbox_wasmtime`'s `Runner`, `Call`
and `Outcome`.

## Criterion and file

| Criterion | File › test |
| --- | --- |
| `#5367.3f970547` (AC2): "Every program without one of these instructions rewrites to the same bytes and is charged the same fuel as on the merge base" ("these instructions": integer multiply, divide and remainder and conversions between integers and floats, the class `reinterpret` joins under ADR 0096 and 0107) | `unchanged.rs` › `criterion_3f970547_every_seeded_program_without_an_integer_multiply_divide_remainder_or_conversion_rewrites_to_the_bytes_and_is_charged_the_fuel_recorded_at_adr_0107s_units` |

The test draws 300 seeded programs (seeds 0 to 299) from 28 kinds of statement over `i32`, `i64`, `f64` and `f32`
locals: integer add, sub, shifts, rotates, `popcnt`, `ctz`, `clz`, `eqz`, `wrap` and sign and zero extensions; scalar
float add, mul, div, sqrt, abs, neg, floor, promote and compares; vector `f32x4.mul`, `i32x4.mul`,
`f32x4.convert_i32x4_s`, `splat` and `extract_lane`; loads and stores, `memory.fill` and `memory.copy`; `if`,
`br_table`, `select`, a direct and an indirect call. Every program's loop also runs `i32.popcnt`. Each is checked,
through wasmparser's `Operator`, to hold none of the 38 scalar instructions `i32.mul` to `f64.reinterpret_i64`, and to
hold `i32.popcnt`, and through the subset check to be admitted. Each is then rewritten and run as a provider (`gen`,
`Mode::Plain`) and as a logic item (`step`, `Mode::Logic`) with no trap. Its program hash, both rewritten hashes and
both fuels are compared with `base.json`, which the test printed (`RECORDING` line, under `DEEP_5364B_RECORD=1`) at
`a6a5dbf51c` and is saved with that `commit`, one program a line. Without `base.json` the test reads `BLOCKED`, never a
pass. A main that changes how these programs are rewritten makes it stale, and a blind redraft records it again.

## The planted twin

`twins.json` names `popcnt-ctz-one-unit`: one line after `rewrite_as`'s signature sets `Faults::popcnt_ctz_one_unit`,
which charges `i32.popcnt`, `i64.popcnt`, `i32.ctz` and `i64.ctz` one unit, a change to instructions outside this
criterion's class. Every program's loop holds `i32.popcnt`, charged 17 at the base, so each rewrites to other bytes and
is charged other fuel, and the test fails at its comparison with `base.json`, naming the seeds.

## Run it

`[[test]] acceptance_5367_redraft_5364b_unchanged` in `crates/deep-logic/Cargo.toml`.

```sh
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 scripts/lease cargo test --locked -p deep-logic --test acceptance_5367_redraft_5364b_unchanged --no-run
node scripts/throttle.mjs test --wait 60 -- cargo test --locked -p deep-logic --test acceptance_5367_redraft_5364b_unchanged
```

`RUNS.txt` holds the recording run, the run at the base and the run on the twin, with the load.
