# #541 criterion 7, blind redraft after #6075

A blind redraft of the #541 acceptance test for criterion 7 (prompts), written at base `c94d26fb81f7b816a6cb4db9274194b4473aa6cf`. The owner approved (2026-12-19, #6075) numbering an `actions` control's actions by name, in code-point order as canonical JSON sorts keys, never as written. This folder replaces `tests/acceptance/541/ac07-prompts.test.ts`, which was written when actions were numbered as written. That file is not edited.

## What was read

- Issue #541 (`gh issue view 541`): criterion 7 and its expected values.
- docs/canvas-primitives.md, "Control: actions, key repeat and gamepads" (the Values line, the code table, `bindings`, `{prompt: action}`, `prompt.agree`).
- tests/acceptance/541's `helpers.ts`, `fixtures.ts`, `programs.ts`, `lane.json`, `tsconfig.json` and `twins.json`, only for surfaces. Not its test files, README or BASE-FAILURE.
- The base's code, only for surfaces: deep-show's `logic` call (`check: "prompt.agree"`, `prompts`), the `eval` call's `texts`, the `pad` input event (`button`, `value`, `family`), and deep-input's `codes` table.

## Criterion to tests

| Criterion | ID | Test |
|---|---|---|
| AC7 | `#541.c3425b24` | `ac07-prompts.test.ts`: "a prompt for jump draws its key's layout label, then the pad family's south glyph, then L after the rebind, and prompt.agree passes over 600 steps" (US and AZERTY) |
| AC7, the planted copy | `#541.c3425b24` | `ac07-prompts.test.ts`: "a prompt whose copy hard-codes W fails prompt.agree under AZERTY, naming the mark" |

The original suite's twins.json lists no planted twin for criterion 7. The criterion's own wrong program is a document whose copy hard-codes "W", so that fixture is the planted case and no DEEP_DRIVE_PLANT name is used.

## Fixtures

- `fixtures.ts`: one `actions` control `moves` whose document writes `jump` (KeyW and the pad's `south`) before `fire` (KeyF). By name in code-point order `fire` is 0 and `jump` is 1, so the test expects jump's index 1 in the south press's entry and the binder writes jump's binding into slots 4 to 7 of the `bindings` array (4 slots an action). A program that numbered actions as written would read jump as 0.
- A slider `bind_jump` stands in for the settings screen: setting it to L's code at step 500 makes the binder write that code into jump's first slot.
- The binder is a WAT program assembled by #544's assembler (tests/acceptance/544/wat, built from a copy into `target/acceptance-541b-wat`), its offsets taken from a stub run's region map.
- The pad entry uses the `shapes` family; the expected glyph is read from `deep-input codes`.

## Surfaces

`deep-show run` (calls `deep_show`, `input` with `pad` and `control` events, `logic` with `check: "prompt.agree"`, `eval` with `texts: true`, `deep_query` with `what: "logic"`) and `deep-input codes`.

## How to run

```
node scripts/throttle.mjs test --wait 60 -- node node_modules/vitest/vitest.mjs run --root tests/acceptance/541-redraft-6075b
```

It builds deep-show and deep-input with cargo. It runs alone (lane.json).

## Base run

NOT RUN: INCONCLUSIVE. See BASE-FAILURE.txt. Typecheck: `timeout 300 node node_modules/typescript/bin/tsc -p tests/acceptance/541-redraft-6075b/tsconfig.json` exited 0.
