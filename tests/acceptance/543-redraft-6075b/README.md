# #543 AC4 blind redraft (#6075)

A blind redraft of AC4 of #543, the pointer lock's releases, after the owner approved (2026-12-19, #6075) numbering an `actions` control's actions by name, in code-point order as canonical JSON sorts keys, never in the order a document writes them. It replaces `tests/acceptance/543/ac04-release.test.ts`, which this job did not read.

## What was read

- The issue: `gh issue view 543`, its criterion 4 and expected values.
- The design: docs/canvas-primitives.md, "Input router, focus and gesture serial", "Control: actions, key repeat and gamepads" (its Values line, #6075) and "Control: actions: held actions and fine sticks".
- At the base, for surfaces only: `crates/deep-show/src/input/look.rs`, `crates/deep-show/src/points.rs`, `crates/deep-show/src/ring.rs` (`route`), `crates/deep-show/src/input.rs` (`input_taken`), `crates/deep-show/src/placement.rs` (the card's states), `crates/deep-show/src/main.rs` (the scenario's `card`).
- `tests/acceptance/543/helpers.ts`, `fixtures.ts`, `twins.json`, `twins/router-keeps-lock-under-card/lines.json`, `lane.json` and `tsconfig.json`, copied and cut down here. No `*.test.ts` of that folder, its README or any other 543 folder.

## Criteria to tests

| Criterion | Test | Planted twin |
| --- | --- | --- |
| AC4 `#543.b5de2937` | `ac04-release.test.ts`: Esc, focus moving to another panel and a synthetic press | |
| AC4 `#543.b5de2937` | `ac04-release.test.ts`: a question card presenting | `router-keeps-lock-under-card` (twins.json): the router never releases the lock for the card; the card test fails, naming the card |

## Fixtures

- `lookDoc`: a scene3d piece with an echo logic item (#544's assembler) and an actions control `moves` that writes its actions `north` (KeyW) then `close` (Escape), its context `play` holding both, and `look`. By name, `close` is index 0 and `north` index 1, so a W press writes `{action: 1, repeat: 0}`, wherever the document writes north.
- `plainDoc`: a document in panel p2, which focus moves to.

## Surfaces

`deep-show run` with a scenario on stdin: `deep_show`, `input` (`down`, `up`, `key`, `motion`; a synthetic press carries `source: synthetic` and a pid), `pointer_lock` ({held, transcript}), `card` ({card: {state, states}}) and `track` ({track, hash}).

## How to run

```
node scripts/throttle.mjs test --wait 60 -- npx vitest run tests/acceptance/543-redraft-6075b --testTimeout=3600000 --hookTimeout=3600000 --no-file-parallelism
```

The twin applies `twins/router-keeps-lock-under-card/lines.json` through `scripts/proof-runs.mjs`'s twin overlay.

## The base run

NOT RUN: INCONCLUSIVE (BASE-FAILURE.txt). Typechecked with `node node_modules/typescript/bin/tsc -p tests/acceptance/543-redraft-6075b/tsconfig.json`: exit 0.
