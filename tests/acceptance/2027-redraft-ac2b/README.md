# Third blind draft of #2027's first-screen criterion

Written blind at base `d9bef6de0` from issue #2027 (its Scope and its "Reads under #1453, Nov 9" lines), the design's
Needs-you view, the `view` row of First-party extensions that ship on by default, and the reference window row of
Decided. For surfaces only: `tests/acceptance/1461/helpers.ts`, `1461-redraft-1843b/`, `338-redraft-4375/`,
`crates/deep-replica/src/drive/mod.rs` (launch), `crates/deep-app/src/views.rs` (`place`, `placed`),
`crates/deep-app/src/pages/{ask,project}.rs`. The implementation does not edit these files.

## Criterion → test → twin

| ID | Test | Twin it must fail on |
|---|---|---|
| `#2027.7a7f1329` | `first-screen.test.ts`: `#2027.7a7f1329: at the reference window, with ten open asks and ten gadgets installed, every ask's row and the presented card are on the first screen, above every gadget` | `twins/gadgets-above-the-card/lines.json` |

The world is ten sessions in `shop` and `docs`, each with one open choice ask, seeded by #1461's `makeWorld` into a real
hub. The replica (`deep-drive`, launched `record_copy` at 1512 × 982 points, scale 2) opens on Needs you. On its first
screen (`[0, 0, 3024, 1964]` device pixels) the test reads: a list row `ask:<id>` for every one of the ten asks, each
inside the screen; the node `question-card` inside the screen, holding the question of the topmost ask row; and no
gadget's drawn words above the bottom of the lowest of those rows and the card. Then a second replica of the same world,
4000 points tall so all ten fit, opens `project/shop` and reads each of the ten gadgets' words there, so the gadgets are
proven installed and the "above every gadget" reading isn't vacuous.

The twin lays the `home` area's gadgets inside the ask page's lane, above the presented card: a wrong program that puts
gadgets on the first screen above Needs you's card. Each `find` line matches once at the base (`views.rs` line 233,
`pages/ask.rs`'s `hub_down_line` line).

## Surface pinned that the base lacks

- **`launch.panels`**: a list of `{panel, view: {name}, area: "home"}`, one per installed gadget, each a panel package's
  absolute folder, placed as `launch.panel` with `launch.area` places one. The base's launch takes one `panel` and
  ignores `panels`, so no gadget is installed and the test fails at its last check: `gadget-N isn't installed:
  project/shop's home area draws no "Gadget N"`, for all ten.

## How to run

On macOS with cargo and a built workspace (`npm ci --ignore-scripts && npm run build --workspaces`):

```sh
npx vitest run --root tests/acceptance/2027-redraft-ac2b --no-file-parallelism
npx tsc -p tests/acceptance/2027-redraft-ac2b
```

`lane.json` runs the folder alone: it builds `deep-drive` through `../1461/helpers.ts` into the binaries folder that
suite shares and starts a real hub. `first-screen.test.ts` is slow; nothing is timed.

## Expected at the base

FAIL, for the missing `launch.panels` above. Not run here (the job may not build or run anything).

## Assumptions a redraft may revisit

1. "Above every gadget" is read by the Reads under #1453: `home` panels are never on the screen with the asks, so on the
   first screen a gadget, if drawn at all, sits below every ask row and the card.
2. "The presented card" with nothing picked is the next ask's, the topmost row's.
3. A project page 4000 points tall draws all ten gadgets' words, each box `sizes().placed` high.
