# Blind redraft A of #6005.04a28704 (life.reach)

Written blind at base commit `9d5de173bf` for one criterion of issue #6005 (life@1), by a job that saw no
implementation; none exists at that commit. The implementing agent doesn't edit these files (AGENTS.md, Proof).

## What was read

- The issue, whole.
- `node scripts/design-section.mjs --issue 6005`: Logic: library interfaces (with its As built notes, #1255 and #1805
  among them), Logic: library interfaces: bt@1 and perceive.lib@1, Logic: data layouts, Check input: playtest, Cut, or
  deferred.
- AGENTS.md's Proof rules.
- At the base, for surfaces only: `../6005/README.md`, `../6005/helpers.ts`, `../6005/levels.ts`,
  `../6005/programs.ts`, `../6005/lane.json` and `tsconfig.json`; `../1805/helpers.ts` (`piece`, `offsets`), one
  `../1805` test for its shape, `../190/helpers.ts` (`onHost`, `logicBin`, `prebuild`, `TIMEOUT`). Not read:
  `../6005/ac5-reach.test.ts`, any other branch, commit or worktree.

## The surface

The first draft's (`../6005/README.md`, The surface): the ledge level `ledgeLevel(ramp)` (a 6 × 6 floor, three units
homed at (0, 0), (2, 3) and (5, 5), food on the floor, the only water offer, index 1 serving need 1, on cell (8, 2);
the ramp adds (6, 2) and (7, 2)), an item's `life: {table, graph, units}` declaration, and `judge` with
`rules: {"life.reach": {}}` answering `{verdict, fails: [{unit, need, offer}]}`.

## Criterion

| ID | Criterion | File |
|---|---|---|
| `#6005.04a28704` | A planted level whose only water offer sits on a ledge no walk link reaches fails `life.reach` at check for each unit, naming the unit, the need and the offer, and passes once a ramp joins it. The check never links the library | `reach.test.ts` |

## Tests

| Test | Asserts |
|---|---|
| a piece linking life.ref on the ledge level fails life.reach naming units 0, 1 and 2 with thirst and the water offer, and passes with the ramp | on the ledge level, verdict `FAIL` with exactly three fails, `{unit, need: 1, offer: 1}` for units 0, 1 and 2; on the ramp level, `PASS` with no fails |
| an item that imports and links no library gets the same life.reach verdicts on the ledge and ramp levels | an item whose program imports nothing and whose `links` is empty, declaring the same table, graph and units: the same `FAIL` with the same three fails on the ledge, and `PASS` with none on the ramp |

The ledge level is the planted twin: the ramp level differs from it by two floor cells, and only it may fail.

## Run them

```sh
node scripts/throttle.mjs test --wait 120 -- sh scripts/lease node node_modules/vitest/vitest.mjs run --root tests/acceptance/6005-redraft-a --no-file-parallelism
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/6005-redraft-a/tsconfig.json
```

The file builds `deep-logic` (#190's helpers) and assembles programs with #416's assembler; `lane.json` keeps the
folder alone.
