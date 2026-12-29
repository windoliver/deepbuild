# #541 blind redraft (6075c): prompts

This folder replaces `tests/acceptance/541/ac07-prompts.test.ts`. The owner approved a change on 2026-12-19 (#6075): an `actions` control numbers its actions by name, in code-point order, the way canonical JSON sorts keys. It no longer numbers them in the order the document writes them. The original was written under the old rule, so it fails now. It is not edited. This folder replaces it.

## What was read

- Issue #541's criteria (`gh issue view 541`).
- `docs/canvas-primitives.md`, "Control: actions, key repeat and gamepads", including the Values line that #6075 changed. `node scripts/design-section.mjs --issue 541` answered BLOCKED because #541 is closed, so the section was read from the file.
- The base's code, for surfaces only:
  - `crates/deep-canvas-input/src/actions.rs`: `numbered`, `Spec::table`, `rebind`, `prompt` and `agree`.
  - `crates/deep-canvas-input/src/keys.rs`: `FAMILIES`, `pad_glyph` and `code_table`.
  - `crates/deep-show/src/input/actions.rs`: `raw`, `given`, `prompted` and `prompts_agree`.
  - `crates/deep-show/src/input.rs`: the `pad` event.
  - `crates/deep-show/src/picks.rs`: the `logic` call's `check` and `prompts`.
  - `crates/deep-show/src/frames.rs` and `film_audit.rs`: the eval's `texts`, keyed by item.
  - `crates/deep-show/src/logic.rs` and `crates/deep-logic/src/piece.rs`: `region_map`.
- `tests/acceptance/541/`'s `helpers.ts`, `fixtures.ts`, `programs.ts`, `lane.json`, `twins.json` and `tsconfig.json`. Parts of them were copied here and cut down. Nothing is imported across folders.
- Not read: the original `*.test.ts` files, the original README and its BASE-FAILURE.txt, and any other draft.

## Criteria to tests

| Criterion | Test |
|---|---|
| `#541.c3425b24` (AC7) | `AC7 #541.c3425b24 under us a prompt for jump draws "W", the south glyph of the pad's family after its entry at step 200, "L" after bindings moves jump at step 500, and prompt.agree passes over 600 steps` |
| `#541.c3425b24` (AC7) | `AC7 #541.c3425b24 under azerty a prompt for jump draws "Z", …` (the same test under AZERTY) |
| `#541.c3425b24` (AC7) | `AC7 #541.c3425b24 a prompt whose copy hard-codes "W" fails prompt.agree under AZERTY, naming the mark` |

The original `twins.json` has no twin for this criterion, so this folder has no `twins.json`. The wrong program here is the hard-coded copy in the third test, which the criterion itself names.

## Fixtures

- A piece with the `actions` control `moves`. It writes `jump` (`keys: [KeyW]`, `pad: [south]`) before `fire` (`keys: [KeyF]`) in one context, with `bindings: rules.bindings`.
- A text item `hint` whose copy is `{prompt: jump}`. The third test gives it the plain copy `"W"` instead.
- A logic item `rules` that reads `moves` and writes `bindings` (i32, 8 entries: 4 slots for each action).
  - Its program writes the code table's `KeyL` into jump's slot 0 from step 500 on.
  - Jump's slot is at action index 1, by name: `fire` sorts before `jump`, even though the document writes jump first.
  - The write offset comes from a first run with a stub program that reads the region map through `deep_query`.
- The test pad sends `{type: pad, button: south, value: 1, family: shapes}` at step 200 and `value: 0` half a step later. The expected glyph is `families.shapes.south` from `deep-input codes`.

## Surfaces

- `deep-show run`, with these calls: `deep_show`, `input`, `logic` (with `check: prompt.agree` and `prompts: {hint: jump}`), `eval` (with `texts: true`) and `deep_query` (with `what: logic`). The scenario sets `layout` to `us` or `azerty`.
- `deep-input codes`.
- #544's assembler, built from a copy of `tests/acceptance/544/wat`.

None of these was run here, so none was confirmed by its output. They were taken from the base's code.

## How to run

```
node scripts/throttle.mjs test --wait 60 -- node_modules/.bin/vitest run tests/acceptance/541-redraft-6075c/
```

This builds `deep-show` and `deep-input` with cargo, and #544's assembler.

## The base run

NOT RUN: INCONCLUSIVE. See BASE-FAILURE.txt.
