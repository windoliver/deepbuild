# Blind redraft for #1461: AC4, AC13 and AC24, when rows move

A blind redraft under the design's Dogfooding rule, written at base `950beac1b`. It reads no other test file under
`tests/acceptance/1461*` but `../1461/README.md` and `../1461/helpers.ts`, which it imports for the surfaces.

## What was read

- Issue #1461: its body (Scope, the one rule for when rows move, the criteria) and its comments.
- `docs/technical-design.md`: the issue's three linked sections, States people see, First-party extensions that ship on
  by default, and Panels and devices (trusted ring). `node scripts/design-section.mjs --issue 1461` answers BLOCKED for a
  closed issue, so each section was printed by its anchor.
- At the base: `crates/deep-app/src/list.rs` (`Kept`, `HOLD`, `STILL`, the plants), `views.rs` (`list_in_view`,
  `focus_list`, `next_area`, the focused id), `card.rs`, `address.rs`, `actions.json` (F6), `plain.rs` (`planted`),
  `copy/en.json` (`list.answered`); `crates/deep-replica/src/drive/{mod,locate}.rs`, `snapshot.rs`;
  `tests/acceptance/26/helpers.ts` (the asks' options) and `tests/acceptance/1463/helpers.ts` (`Row`), which
  `../1461/helpers.ts` imports.

## The criteria, verbatim

- **AC4** `#1461.c3edd46c`: Answering the first ask selects the second without moving any other row. A planted reorder under the pointer fails, naming the row
- **AC13** `#1461.88d0792f`: A row whose ask is answered elsewhere waits 2 s before it moves, and a new ask's row moves at once
- **AC24** `#1461.fc59e373`: With focus in the list, an ask answered from `deep` keeps its row in place, drawn answered, until focus and pointer have been out of the list for 2 s. A planted list that closes the gap under a resting pointer fails, naming the row

## How to run

On macOS with cargo, Node 24 and the workspaces built (`npm run build --workspaces`), as `../1461/README.md` says:

```sh
npx vitest run --root tests/acceptance/1461-redraft-1843a --no-file-parallelism --testTimeout=600000
```

`lane.json` runs it alone: it shares `../1461/helpers.ts`'s binaries folder.

## The tests

One world, `../1461/helpers.ts`'s `TEN` (ten sessions, two open asks), read by a fresh `deep-drive` replica per test
on its virtual clock. An answer from `deep` is fed as `feedAnswered` feeds it (`ask.answered` via the CLI, then the
row leaving the list); a new ask as `feedAsk` feeds it.

- `moves.test.ts`
  - `AC4 #1461.c3edd46c: answering the first ask selects the second and moves no other row`: the app opens on the
    first ask; once its card is armed, a press on its first option makes the page the second ask within 1 s, every
    other list row at its bounds, and the app sends `ask.answer` for the first ask.
  - `AC4 #1461.c3edd46c: a planted list that reorders rows when the first ask is answered fails, naming the row`.
  - `AC13 #1461.88d0792f: a row whose ask is answered elsewhere keeps its slot 1.5 s and has left by 2.5 s`: with
    pointer and focus out of the list.
  - `AC13 #1461.88d0792f: a new ask's row is in the list a frame after it arrives, under the other asks, with the
    pointer resting in the list`.
  - `AC24 #1461.fc59e373: with focus in the list, an ask answered from deep keeps its row in place, drawn answered,
    until focus and pointer have been out of the list for 2 s`: pointer resting on the first session row, F6 puts
    focus in the list, the ask without focus is answered from `deep`; 3 s later and 1.8 s after pointer and focus
    leave, every row is at its bounds and the answered row's state word reads answered; 2.5 s after, it's gone.
  - `AC24 #1461.fc59e373: a planted list that closes the gap under a resting pointer fails, naming the row`.

## Plants

| Plant | Kind | Test it must fail |
|---|---|---|
| `list-closes-gap` (`DEEP_HUB_PLANT`, `crates/deep-app/src/list.rs` `Kept::settle`) | the base's env plant | AC4's planted test: the second ask's row moves up, named; AC24's planted test: the answered row leaves at once, named |

AC13 names no wrong program, so none is run for it; `list-closes-gap` would fail its first test, which it isn't run on.

## Choices where the issue names none


1. The ask with focus on its row isn't the one answered in AC24: at the base the row the list's keyboard is on leaves at
   once by #1462's rule, so the criterion is read for any other row.
2. "Moves at once" is read as listed one frame (17 ms) after the feed; "waits 2 s" as in its slot at 1.5 s and gone by
   2.5 s.
3. AC4's "selects" is the replica's `address`, read within 1 s of the press, before any 2 s hold could end.
4. The pointer leaves the list by a hover at a point 40 device pixels right of the list's node, halfway down it: the
   page has no node `page-title` to hover at the base.
