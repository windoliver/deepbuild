# Blind redraft of #1461's AC4, AC13 and AC24: when rows move

Written blind at base `950beac1`, in a fresh run under the design's Dogfooding rule. The implementation does not edit
these files.

## What was read

- Issue #1461, its body (Scope, the one rule for when rows move, acceptance criteria) and its comments.
- The design: `node scripts/design-section.mjs --issue 1461` printed `BLOCKED` (the issue is closed, so it is not among
  the open issues the script reads), so the three sections the issue links were read by anchor: `docs/technical-design.md`
  First-party extensions that ship on by default, States people see, Panels and devices (trusted ring).
- For surfaces only: `tests/acceptance/1461/README.md` and `tests/acceptance/1461/helpers.ts`.
- Code at the base: `crates/deep-app/src/list.rs` (`Kept`, the plants `list-closes-gap`), `views.rs` (what counts as
  being in the list: pointer over it or focus in it; Escape and F6), `card.rs` (option ids `card-option:<id>` and their
  `armed` value; the receipt before the next ask opens), `copy/en.json` (`list.answered`), `crates/deep-replica/src/drive`
  (`act` locators and keys, the virtual clock), `packages/asks/src/index.ts` (an ask's handle is `ask:<id>`),
  `tests/acceptance/26/helpers.ts` (`askData`'s options) and `tests/acceptance/1832/README.md` (line twins).

## The criteria, verbatim

- **AC4** `#1461.c3edd46c`: Answering the first ask selects the second without moving any other row. A planted reorder under the pointer fails, naming the row
- **AC13** `#1461.88d0792f`: A row whose ask is answered elsewhere waits 2 s before it moves, and a new ask's row moves at once
- **AC24** `#1461.fc59e373`: With focus in the list, an ask answered from `deep` keeps its row in place, drawn answered, until focus and pointer have been out of the list for 2 s. A planted list that closes the gap under a resting pointer fails, naming the row

## How to run

On macOS with cargo and a built workspace (`npm ci --ignore-scripts && npm run build --workspaces`):

```sh
npx vitest run --root tests/acceptance/1461-redraft-1843b --no-file-parallelism
npx tsc -p tests/acceptance/1461-redraft-1843b
```

The suite runs alone (`lane.json`): it builds `deep-drive` plain and with `env-plants` through `../1461/helpers.ts` into
the binaries folder that suite shares, and starts real hubs.

## The tests

Every world is six sessions in `shop`, `docs` and `search`, two of them with an open choice ask each, the older
"Keep the cart on SQLite or plain files?" and then "Store the guide index on SQLite or plain files?". The replica runs on
its virtual clock. An answer from elsewhere or from `deep` is fed as the hub writes it (`feedAnswered`, `via: "cli"`); a
new ask as `feedAsk`.

| Test | What it reads | Plant or twin it must fail on |
|---|---|---|
| `AC4 #1461.c3edd46c: answering the first ask selects the second and moves no other row` | opens on the first ask; presses its armed option; a second later every other heading and row has its bounds; the page then becomes the second ask's (up to 12 s, the receipt's 10 s included), with the rows in the same order | `list-closes-gap`, in the next test |
| `AC4 #1461.c3edd46c: a planted list that closes the gap under the pointer fails, naming the row` | the same run with `DEEP_HUB_PLANT=list-closes-gap`: fails, naming a row that moved | it is the plant's test |
| `AC13 #1461.88d0792f: a row whose ask is answered elsewhere waits 2 s before it moves, and a new ask's row moves at once` | pointer on the box's field (`box-draft`), off the list; the second ask answered elsewhere: every row in place at 1.5 s, the row gone at 2.5 s; then a new ask's row in Needs you 50 ms after it arrives, the rows below it already moved | `list-closes-gap` (next test); twin `new-row-held-back` |
| `AC13 #1461.88d0792f: a planted list that closes the gap at once fails, naming the answered row` | the same run with `list-closes-gap`: names the answered row leaving at 1.5 s | it is the plant's test |
| `AC24 #1461.fc59e373: with focus in the list, an ask answered from deep keeps its row in place, drawn answered, until focus and pointer have been out of the list for 2 s` | pointer on the box's field (`box-draft`), off the list, Escape gives the list focus; the second ask answered from `deep`: at 4 s every row in place and the row drawn answered; F6 takes focus out; in place at 1.5 s, gone at 2.5 s | `list-closes-gap` (next test) |
| `AC24 #1461.fc59e373: under a resting pointer an answered row keeps its slot, and a planted list that closes the gap fails, naming the row` | the pointer resting on the list's last row; the second ask answered from `deep`: at 3 s every row in place, the row drawn answered; the same with `list-closes-gap` names a row that moved | `list-closes-gap` |

### Plants and twins

- `list-closes-gap` (an environment plant at the base, `crates/deep-app/src/list.rs` `Kept::settle`): a row that left its
  state leaves at once and the rows after it move up. AC4's, AC13's and AC24's planted tests run it.
- `twins/new-row-held-back/lines.json` (AC13, in `twins.json`): `Kept::settle` always keeps the drawn order and
  `Kept::frozen` adds no new row while a list is drawn, so a new ask's row never arrives. The AC13 test fails on it at
  "50 ms after a new ask arrived, the list has no row".

## Assumptions a redraft may revisit

1. **AC4's "selects the second"** is read as the page showing the second ask's address within 12 s of the press: the
   receipt keeps the answered ask's page 10 s (#1807) before the next opens. "Without moving any other row" is read a
   second after the press, inside the 2 s a row that left keeps its slot, and as the same order when the second is
   selected, since by then the answered row has gone and the rows after it have moved up by the one rule.
2. **AC24's focus in the list** is given by Escape, which puts the list's keyboard on the open page's row, the first ask's;
   the ask answered from `deep` is the second, since the row the list's keyboard is on leaves at once (#1462).
3. **"Drawn answered"** is the row's value, name or drawn words saying "answered".
4. **"Moves at once"** is read 50 ms (three frames) after the new ask's row is fed.
5. **The pointer off the list** rests on the box's field, `box-draft`, which every page draws: an ask's page draws no
   `page-title` in a window wide enough for both regions (`crates/deep-app/src/card/ask_page.rs`), so a first run at the
   base stopped there with `locate.none`.
