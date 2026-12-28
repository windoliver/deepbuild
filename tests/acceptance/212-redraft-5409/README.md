# Blind redraft of #212's criteria 5, 9 and 10 for #5409

#5367 (ADR 0096) charges an integer multiply 2 fuel units, a divide 7, a remainder 12 and a conversion between an
integer and a float 7. The burn turn of `tests/acceptance/212/programs.ts` holds an `i32.mul`, and four tests of
`tests/acceptance/212-redraft-3975/` count it at one unit an instruction (`FUEL.aTurn` 14), so they are retired in
`known-failures/acceptance-212.json`. This job redrafts their criteria blind at base `24996ee784` (main, holding ADR
0094, 0095 and 0096's units). The implementing agent doesn't edit these files (AGENTS.md, Proof).

## What was read

Issue #5409 and its table, issue #212 (its ten criteria), `node scripts/design-section.mjs --issue 5409 --all` and
`--issue 212 --all`, ADRs 0094, 0095 and 0096, AGENTS.md, GLOSSARY.md, `tests/acceptance/212/`,
`tests/acceptance/212-redraft-3975/` and `known-failures/acceptance-212.json`. Code only for what a call takes:
`rewrite.rs` (`Faults`), `world/step_blocks/run.rs` (where the planted shared fuel counter is read),
`benchmarks/canvas-world.mjs` and `scripts/lanes.mjs` (what the budget task's check reads).

## The fuel at ADR 0096's units

`programs.ts` counts the burn programs as #212's `FUEL` does, plus one unit for each integer multiply ADR 0096 charges
2: a turn holds one `i32.mul` (14 → 15), a block's slice address one (23 → 24), a step or a join none (17). The
issue's sizes are kept by giving the programs fewer turns:

| Program | Turns | Fuel at ADR 0096's units | Issue |
| --- | --- | --- | --- |
| `burn_400_at_adr_0096`, a block | 26,665 | 399,999 | 400,000 |
| `burn_heavy_at_adr_0096`: step, join, each block | 53,332, 6,666, 53,332 | 799,997, 100,007, 800,004 | 0.8M, 0.1M, 0.8M |
| its whole step, its critical path on 4 threads | | 7,300,036, 2,500,012 | 7.3M, 2.5M |
| #212's `burn_400` step, an item without parallel | 10 | 167 | |

`programs.json` holds their bytes, assembled by `assemble.mjs` with #544's assembler.

## Criteria and files

| Criterion | File › test | Replaces (known-failures id, the file's tests) |
| --- | --- | --- |
| `#212.1a73f422` (AC10) | `ac10-block-fuel.test.ts`: "2 blocks of parallel.fuel 500,000 that each burn 400,000 fuel a step at ADR 0096's units run 600 steps with no trap in both forms" and "… in the web player" | `tests/acceptance/212-redraft-3975/ac10-block-fuel.test.ts › … › AC10 #212.1a73f422 2 blocks of parallel.fuel 500,000 that each burn 400,000 fuel a step run 600 steps with no trap in both forms`, and `… in the web player` |
| `#212.2d7c9aa4` (AC5) | `ac5-budget-threads.test.ts`: "a step of 0.8M fuel, 8 blocks of 0.8M each and a join of 0.1M at ADR 0096's units passes logic.budget …" | `tests/acceptance/212-redraft-3975/ac5-budget-threads.test.ts › … › AC5 #212.2d7c9aa4 a step of 0.8M fuel, 8 blocks of 0.8M each and a join of 0.1M passes logic.budget …` |
| `#212.bc3751ef` (AC9, `ac9-merge` only) | `ac9-merge.test.ts` (timed) | `tests/acceptance/212-redraft-3975/ac9-merge.test.ts › … › AC9 #212.bc3751ef under either verdict merging slices costs under 0.1 ms …` |

`ac9-worker-buffers` is #5376's. Every file imports `../212-redraft-3975/helpers.ts` and `../212/programs.ts` as
they stand. Each test keeps the retired one's assertions with the fuel counted as above.

## The planted twins

| Twin | Criteria | It fails |
| --- | --- | --- |
| `divide-multiply-convert-one-unit`: a rewrite that charges `i32.mul` and the instructions `Faults::divide_multiply_convert_one_unit` lists at one unit, as before #5367 | AC10, AC5, AC9 | each block's fuel (both forms and the web player, which runs the rewritten bytes), each step's whole fuel, and the item without parallel's fuel a step |
| `blocks-share-fuel-counter`: the one-instance stepper counts every block on one counter (#212's planted name, laid as code) | AC10 | the first test: block 1 of `burner` traps fuel at step 0 |

## What the implementer adds outside this folder

The task `logic-step-blocks` names its test file: point its `command` in `benchmarks/budgets.json` and the entry in
`benchmarks/canvas-world.mjs`'s `TESTS` at `tests/acceptance/212-redraft-5409/ac9-merge.test.ts`. `lane.json` lists the
file in `timed`, which `scripts/lanes.mjs` reads. Until then `ac9-merge` fails at its budget task check, after its fuel
check has passed.

## Run them

Node 24, `npm ci`, a debug `deep-logic` (`DEEP_BIN_DIR`, or the helpers build it), headless Chrome (`CHROME_BIN`) for
the web player, and a release build on a reference Mac at rest for `ac9-merge`'s timing.

```sh
CARGO_TARGET_DIR=target/acceptance-544-wat cargo build --locked --manifest-path tests/acceptance/544/wat/Cargo.toml   # only to assemble again
node tests/acceptance/212-redraft-5409/assemble.mjs                                                                  # only to assemble again
node node_modules/typescript/bin/tsc -p tests/acceptance/212-redraft-5409/tsconfig.json
NO_COLOR=1 node node_modules/vitest/vitest.mjs run --root tests/acceptance/212-redraft-5409 --no-file-parallelism --testTimeout=1200000 --hookTimeout=1200000
rm -rf tests/acceptance/212-redraft-5409/node_modules
```

`RUNS.txt` holds the runs at the base and on each twin, with the load.
