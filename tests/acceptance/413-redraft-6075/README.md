# #413 redraft after #6075: ui.menu@1 with actions numbered by name

A blind redraft of `tests/acceptance/413/ac01-menu.test.ts`, which numbered the menu's actions in the order the
document writes them. Since #6075 (owner, 2026-12-19) an `actions` control numbers each action by its index in
`actions` by name, in code-point order as canonical JSON sorts keys, never as written (docs/canvas-primitives.md,
"Control: actions, key repeat and gamepads", the Values line). The original file is not edited; this folder replaces
its criterion.

## What was read

- Issue #413 (`gh issue view 413`): its scope, fields and criterion 1.
- docs/canvas-primitives.md, "Control: actions, key repeat and gamepads" (Values and the read-region layout) and the
  logic read region's per-control layout (Logic `logic@1`). `node scripts/design-section.mjs --issue 413` printed
  `BLOCKED` (the issue is closed), so sections were read by grepping docs/.
- The base's code, for surfaces only: `crates/deep-show/src/picks.rs` (the `logic` call's fields `steps`, `check`,
  `seeks`, `track` and its reply's `steps`, `track`, `checkpoints`, `seeks`, `check`), `crates/deep-show/src/main.rs`
  (the scenario's `planted`), `crates/deep-canvas/src/document/packs/programs.rs` (the planted name
  `logic_step_binds_no_reads`).
- tests/acceptance/413's `helpers.ts`, `programs.ts`, `widgets.ts`, `lane.json`, `tsconfig.json` and `twins.json`,
  copied and cut down here. A grep of that folder's README for surfaces also printed its criterion table row for
  criterion 1; nothing here depends on it beyond what the issue states.
- The original `*.test.ts` files were not read.

## Criteria to tests

| Criterion | Tests (`ac01-menu.test.ts`) |
| --- | --- |
| AC1 `#413.e9c7c65c` | (1) Down at 20.5 and 30.5 steps and Enter at 40.5 each append one `menu1.moves` entry whose `action` is the action's index by name (`choose` 0, `down` 1, `up` 2, though the document writes `up, down, choose`), the track holds those three, `menu1.brain.chosen` reads 2 (and `highlight` 2) at step 41, the first after the Enter, and -1 at step 40; `logic.determinism` reads PASS; a seek to step 41 gives play's arrays and `menu1.brain` hash there and play's full-state hash at the next checkpoint. (2) The played track replayed in a fresh `deep-show run` gives every step's arrays and hash and every full-state hash of `menu1.brain` as played. Twin: with `planted: "logic_step_binds_no_reads"` the run fails naming `menu1.brain.chosen` (inline test, and `twins.json`). |

## Fixtures

- `menu.ts`: the pack `acme/ui@1.0.0` carrying `ui.menu@1` (five text marks, the actions control `moves` with
  `up`, `down`, `choose` on ArrowUp, ArrowDown, Enter, written out of key order in one context, and the logic step
  `brain` running `ui.menu_brain@1`), the program `menu_brain@1` assembled by #544's assembler, and its fixture: a
  track of down, down, choose by their indexes by name, expecting `highlight` and `chosen` 2 at step 3.
- The program reads each action entry's index at read-region offset 8 + 12 + 24 j (count and padding, then per
  entry a `u32` player, 4 zero bytes and the 16-byte action value) and compares it with the indexes computed by
  sorting the action names, so it follows the by-name rule wherever the document writes an action.

## Surfaces

`deep-show run` with one scenario line (`evidence`, `sessions`, `processes`, `panels`, `docs`, `clock`, `display`,
`packs`, optional `planted`, `calls`) and one `{ok, replies}` line out; calls `deep_show` (present), `input`
(key down and up on panel `p1`) and `logic` (`steps`, `check: "logic.determinism"`, `seeks: [{to}]`, `track`).

## How to run

```
node scripts/throttle.mjs test --wait 60 -- npx vitest run --root tests/acceptance/413-redraft-6075 --testTimeout=1800000 --no-file-parallelism
```

It builds `deep-show` and #544's assembler with cargo (lane.json runs the folder alone).

## The base run

Not run: see `BASE-FAILURE.txt`.
