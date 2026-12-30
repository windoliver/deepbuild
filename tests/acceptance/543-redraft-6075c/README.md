# Blind redraft of #543's AC4: what releases the pointer lock

This folder replaces `tests/acceptance/543/ac04-release.test.ts` (AC4 only). The owner approved on 2026-12-19 (#6075)
numbering an `actions` control's actions by name, in code-point order as canonical JSON sorts keys, never as a document
writes them (docs/canvas-primitives.md, "Control: actions, key repeat and gamepads", the Values line). This redraft was
written blind at base `f77cb85aa53ee1ecd815a9db3b14252005fe8c0e`, which carries that design change.

## What was read

- Issue #543, its criteria and expected values (`gh issue view 543`).
- docs/canvas-primitives.md: "Control: actions, key repeat and gamepads" and the pointer-lock paragraph of "Input
  router, focus and gesture serial". `node scripts/design-section.mjs --issue 543` answered BLOCKED (#543 is closed, so
  it is not among the open issues the script reads); the sections were read by grepping docs/.
- tests/acceptance/543/helpers.ts, fixtures.ts, twins.json, lane.json, tsconfig.json, the twin
  `twins/router-keeps-lock-under-card/lines.json`, and the README's Run and "The surface under test" sections, for
  surfaces only. Not its *.test.ts files and not its expected values.
- The base's deep-show sources for surfaces only: the `pointer_lock` and `card` calls, the `source: "synthetic"`
  field, the card's `states`, where the router releases a lock (crates/deep-show/src/input/look.rs, ring.rs,
  capture.rs, placement.rs, input.rs, points.rs, main.rs).
- No other tests/acceptance/543-* folder, branch, PR, diff or history.

## Criteria to tests

| Criterion | ID | Test (ac04-release.test.ts) |
|---|---|---|
| AC4 | `#543.b5de2937` | "Esc and a press in another panel each release the lock at once, Esc writes no entry though play binds it, and motion writes no look until the next press" |
| AC4 | `#543.b5de2937` | "a question card presenting releases the lock before its first frame and arms as usual, and a synthetic press without a serial never locks" |

Planted twin (twins.json): `router-keeps-lock-under-card`, the base's own twin copied as its `lines.json`. It keeps
the lock while the card shows, so the second test fails at the `pointer_lock` reply under the card, with a message that
names the card `ask:01JB543A0000000000000001` and the step it presented at.

## Fixtures

- `lookDoc`: a scene of class work_product with a 60 Hz logic item reading `moves`, an actions control with
  `look: {buttons: [primary]}` whose actions are written `north` (KeyW) then `close` (Escape), with one context `play`
  holding both. By name, in code-point order, `close` is 0 and `north` is 1; `actionIndex` computes that from the
  names, so a W press is expected to write `{action: 1, repeat: 0}`, never 0 as the order written would give.
- `plainDoc`: a figure with a toggle, shown in panel p2 so a press there moves keyboard focus away from p1.
- Each lock's first motion is a throwaway spike (37, −23) px, since the router drops a lock's first motion (#543 AC8);
  the motion after it on the same step is the one counted: (1, 0) px gives the look (16, 0), (0.5, 0) px gives (8, 0).

## Surfaces

`deep-show run` with one JSON scenario, as the base's 543 helpers drive it: `input` events (`down`/`up`, `motion`
`{delta}`, `key` `{code, key, phase: "down"}`, a press with `source: "synthetic"`), `pointer_lock` (`held`,
`transcript` of `{t, event, panel, control, cause, serial}`), `card` (`card.states`, `card.answer`), `track`
(`track`, `hash`) and `deep_show` (`outcome`, `issues`); the scenario's `card: {ask, question, options, size, at}`.

## How to run

```sh
CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- \
  node node_modules/vitest/vitest.mjs run --root tests/acceptance/543-redraft-6075c --no-file-parallelism \
  --testTimeout=600000 --hookTimeout=600000
timeout 300 node node_modules/typescript/bin/tsc -p tests/acceptance/543-redraft-6075c/tsconfig.json
```

## The base run

NOT RUN: INCONCLUSIVE. See BASE-FAILURE.txt. The typecheck ran once and passed.
