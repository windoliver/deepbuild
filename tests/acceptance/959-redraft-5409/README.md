# Blind redraft of #959's criterion 1 planted-library test for #5409

#5367 (ADR 0096) charges an integer multiply 2 fuel units, a divide 7, a remainder 12 and a conversion between an
integer and a float 7. `tests/acceptance/959/ac1-ridge.test.ts`'s planted library `sense_ignores_heights@1` marches
every ray to its cell, and each sample of the march holds three conversions and an `i32.mul`; at these units its step
passes the 10,000,000 fuel cap, so it traps at step 2 and its first miss is the trap, not a cell. That test is retired
in `known-failures/acceptance-959.json`. This job redrafts it blind at base `24996ee784` (main, holding ADR 0094, 0095
and 0096's units). The real library's test in `../959/` still runs. The implementing agent doesn't edit these files
(AGENTS.md, Proof).

## What was read

Issue #5409 and its table, issue #959 (its five criteria), `node scripts/design-section.mjs --issue 5409 --all` and
`--issue 959 --all`, ADRs 0094, 0095 and 0096, AGENTS.md, GLOSSARY.md, `tests/acceptance/959/` and
`known-failures/acceptance-959.json`. Code only for what a call takes: `rewrite.rs` (`units`), `budget.rs`
(`FUEL_CAP`), `first_party.rs` and `packs/sense-1.0.0/pack.json` (how the reference library is served).

## Criterion and file

| Criterion | File › test | Replaces (known-failures id) |
| --- | --- | --- |
| `#959.cff22b0c` (AC1): "… a planted library that ignores the heights sees behind the ridge and fails, naming the cell" | `ac1-ridge.test.ts` › "AC1 #959.cff22b0c a planted library that ignores the heights sees behind the ridge and fails, naming the cell, with no fuel trap at ADR 0096's units" | `tests/acceptance/959/ac1-ridge.test.ts › AC1 #959.cff22b0c sight that a ridge blocks, cell for cell against a brute-force ray march › AC1 #959.cff22b0c a planted library that ignores the heights sees behind the ridge and fails, naming the cell` |

The planted library is #959's own library text (`libraryText({flat: true})`, whose heights all read 0) with its
eye's march started at the cell (`$i` set to `$n`, not 1), so no ray reads a height and none is blocked: a library
that ignores the heights, and whose step needs no fuel for a march. It sits in an installed pack `sensetwins` with
the trivial own fixture #959's twins carry, linked by its own name, and drives #959's ridge fixture through #959's
driver, judge and reference (`../959/`). The test needs its bake to run without a trap and its first miss to be a fog
cell of side 0 that the ray march leaves unseen and it marks seen, behind the ridge by the closed form, named in the
message; then the shipped reference library to link through `sense.lib@1` with every interface fixture passed and to
pass the same judgement.

## The planted twin

`twins.json` names `branch-charged-4096-units`: a rewrite that charges every `br` and `br_if` 4,096 fuel units, far
above ADR 0094, 0095 and 0096's units. The planted item then traps fuel before its rebuild ends, its first miss is
that trap, not a cell behind the ridge, and the test fails as the retired one did on #5367.

## Run it

```sh
NO_COLOR=1 node node_modules/vitest/vitest.mjs run --root tests/acceptance/959-redraft-5409 --no-file-parallelism --testTimeout=1200000 ac1-ridge.test.ts
node node_modules/typescript/bin/tsc -p tests/acceptance/959-redraft-5409/tsconfig.json
rm -rf tests/acceptance/959-redraft-5409/node_modules
```

It builds `deep-logic` (#190's `cargo build --locked --bin deep-logic`) and #416's assembler into
`target/acceptance-416-wat`, as `../959/README.md` says. `RUNS.txt` holds the run at the base and on the twin, with the
load.
