# Blind redraft of #541's acceptance tests for criteria 1, 6, 7 and 12 (#6075)

The owner approved on 2026-12-19 (#6075) numbering an `actions` control's actions by name, in code-point order as
canonical JSON sorts keys, never in the order a document writes them; docs/canvas-primitives.md, "Control: actions, key
repeat and gamepads", says so in its Values line. This folder is a fresh run of the blind acceptance-test job for the
criteria whose original tests expected actions numbered as written. It replaces, never edits:

| Original (not read) | Redraft | Criterion |
| --- | --- | --- |
| `tests/acceptance/541/ac01-contexts.test.ts` | `ac01-contexts.test.ts` | AC1 `#541.0eda580d` |
| `tests/acceptance/541/ac06-rebinding.test.ts` | `ac06-rebinding.test.ts` | AC6 `#541.5bd0228a` |
| `tests/acceptance/541/ac07-prompts.test.ts` | `ac07-prompts.test.ts` | AC7 `#541.c3425b24` |
| `tests/acceptance/541/ac12-two-rows.test.ts` | `ac12-two-rows.test.ts` | AC12 `#541.484fc6e0` |

Each test's title starts `AC<n> #541.<id>`; `criterion()` hashes the criterion text the file quotes and throws when it
isn't the issue's ID (`scripts/proof-change.mjs`'s `criterionId`).

## What was read

The issue (`gh issue view 541`); the design section "Control: actions, key repeat and gamepads"
(`node scripts/design-section.mjs --issue 541` answers BLOCKED, since the issue is closed, so the section was read from
docs/canvas-primitives.md); at base `c94d26fb8`, for surfaces only: `tests/acceptance/541/`'s `helpers.ts`,
`fixtures.ts`, `programs.ts`, `web.ts`, `twins.json`, `twins/`, `lane.json`, `tsconfig.json` and `BASE-FAILURE.txt`
(not its test files; of its README, the first 60 lines, its base run, its notes on criteria 3 and 8 and its reading list, none about these four criteria); `crates/deep-input/src/main.rs`
(the line format), `crates/deep-canvas-input/src/session.rs` and `session/actions.rs` (the `pad` op's `row`, `elements`,
`buttons`, `axes`), `pads.rs` (the app row's element names), `actions.rs` (issue codes and entry values),
`crates/deep-show/src/picks.rs` (the `logic` call's `track`, `check`, `prompts`, `checkpoints`), `input/actions.rs` (the
`pad` event, `layout`, `saves_dir`, the profile entry), `frames.rs` (`eval`'s `texts` and raised issues) and
`crates/deep-logic/src/profile.rs` (the record file). No branch, PR, other worktree, stash or session was read, and no
history diff.

## Fixtures and the numbering

`helpers.ts`'s `indexByName` sorts the declared names by code point; every expected index comes from it, and every
fixture writes its actions out of that order:

- AC1: `north, inventory, up, close` → close 0, inventory 1, north 2, up 3. A W press under mode 0 writes 2, under mode 1
  writes 3; the mode program echoes the first read entry, so the logic item reads `[0, 2, 0, 0]` and `[0, 3, 0, 0]`.
- AC6, AC7: `jump, fire` → fire 0, jump 1. `rules.bindings` holds 4 slots an action, so jump's are 4 to 7; the binder
  program writes `bind_jump` into slot 4 and `bind_fire` into slot 0, and the profile record puts K's code in slot 4.
- AC12: `press_south … press_r1` → press_east 0, press_l1 1, press_north 2, press_r1 3, press_south 4, press_west 5.

Key codes come from the design's code table (USB HID: KeyA 4 … KeyZ 29): F 9, J 13, K 14, L 15, W 26. The south glyph of
the `letters` family is A, as the design says.

## Surfaces

`deep-show run` (one scenario a line: `deep_show`, `input` with key, pad and control events, `eval` with `texts`,
`deep_query` for the region map, `logic` with `track` for a replay, with `check: prompt.agree` and `prompts`; scenario
`layout` and `saves_dir`), and `deep-input input` (one session a line; `pad` ops with `row: app` and `elements`, or
`row: web` and `buttons`/`axes` indexes). Programs are assembled with #544's assembler, built from a copy outside the
checkout as the original suite does.

## Planted twins

`twins.json` names the base's twins, copied with their `lines.json` from `tests/acceptance/541/twins/` (each `find`
line is present at the base): `resolves-in-context-0` (AC1), `resolves-key-on-replay` (AC6), `app-row-negates-stick-y`
(AC12). AC7's planted case is in its fixture: a prompt whose copy hard-codes W.

## How to run

From the checkout, with deep-show and deep-input buildable and a GPU for deep-show (the lane is alone, `lane.json`):

    CARGO_INCREMENTAL=0 CARGO_PROFILE_DEV_DEBUG=0 NO_COLOR=1 node scripts/throttle.mjs test --wait 60 -- \
      node node_modules/vitest/vitest.mjs run --root tests/acceptance/541-redraft-6075 --no-file-parallelism

## The base run

NOT RUN: INCONCLUSIVE (`BASE-FAILURE.txt`). Only `tsc -p tests/acceptance/541-redraft-6075/tsconfig.json` ran, exit 0.
