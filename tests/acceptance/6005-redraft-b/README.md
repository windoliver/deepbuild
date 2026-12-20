# Blind redraft B of #6005.04a28704 (life.reach)

Written blind at base commit `9d5de173bf` for one criterion of issue #6005 (life@1), by a job that saw no
implementation (none exists at the base) and did not open the first draft's `../6005/ac5-reach.test.ts`.

## What was read

- The issue #6005, whole.
- `node scripts/design-section.mjs --issue 6005`: Logic: library interfaces, Logic: data layouts, Check input:
  playtest, Cut, or deferred.
- AGENTS.md (Proof).
- At the base: `../6005/README.md`, `helpers.ts`, `levels.ts`, `programs.ts` (the surface the first draft describes:
  the item's `life: {table, graph, units}` declaration, `judge`'s `rules["life.reach"]` reply, the ledge level),
  `../1805/helpers.ts` (`piece`, `offsets`, `Item`), `../190/helpers.ts` (`onHost`, `show`), `../6005/lane.json` and
  `tsconfig.json`.

## Criterion

| ID | Criterion |
|---|---|
| `#6005.04a28704` | A planted level whose only water offer sits on a ledge no walk link reaches fails `life.reach` at check for each unit, naming the unit, the need and the offer, and passes once a ramp joins it. The check never links the library |

The planted level is `../6005/levels.ts` `ledgeLevel(false)`: a 6 × 6 floor with three units at (0, 0), (2, 3) and
(5, 5), food (offer 0, need 0) on the floor and the only water (offer 1, need 1) on cell (8, 2), joined to nothing.
`ledgeLevel(true)` adds the ramp cells (6, 2) and (7, 2).

## Tests (`ac5-reach.test.ts`)

| Title (after the ID) | Asserts |
|---|---|
| the ledge level with life.ref linked fails life.reach for units 0, 1 and 2 naming need 1 and offer 1, and the ramp level passes | `judge` with `rules: {"life.reach": {}}` on an item linking `life.ref`: the ledge reads `FAIL` with exactly the fails (unit 0, 1, 2; need 1; offer 1); the ramp reads `PASS` with no fails |
| an item that imports and links no library gets the same life.reach answers on the ledge and the ramp levels | an item whose program imports nothing and whose `links` is empty, carrying only the level's assets and the `life` declaration, with no first-party pack in the piece: the same `FAIL` and fails on the ledge and `PASS` on the ramp, so the check reads the level, never the library |

## Run

```sh
npm ci
node scripts/throttle.mjs test --wait 120 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/6005-redraft-b --testTimeout=600000
node node_modules/typescript/bin/tsc --noEmit -p tests/acceptance/6005-redraft-b/tsconfig.json
```

It builds `deep-logic` and #416's assembler through the imported helpers; `lane.json` keeps the folder alone.
