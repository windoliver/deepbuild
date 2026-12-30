# Blind redraft of #2027's first-screen criterion

Written blind at base `d9bef6de0` from issue #2027 (Scope, and its "Reads under #1453" lines), the design's Needs-you
view, the `view` row of First-party extensions that ship on by default, and the reference window row of Decided. For
surfaces only: `../1461/helpers.ts`, `../1461-redraft-1843b/`, `../338-redraft-4375/`, `crates/deep-replica/src/drive/`
and `crates/deep-app/src/views.rs`. The implementation does not edit these files (AGENTS.md, Proof).

| ID | Criterion | Test | Twin |
|---|---|---|---|
| `#2027.7a7f1329` | At the reference window, with ten open asks and ten gadgets installed, Needs you shows every ask's row and the presented card on the first screen, above every gadget | `first-screen.test.ts` | `twins/gadgets-above-the-rows` |

## The test

A real hub over a record of ten sessions in `shop`, `docs` and `search`, each with one open choice or taste ask
(`makeWorld` from `../1461/helpers.ts`). The replica, `deep-drive`, launches from that record at 1512 × 982 points, 2×,
light, with ten copies of the shipped `338-home` panel installed in `home`. On its first screen, after 2 s of virtual
time, it requires: the reference window; a row `ask:<id>` in the list for each of the ten asks, wholly inside the
window; the `question-card` node wholly inside the window; the page an open ask's (`ask/<id>`); and no gadget (a node
named `Written by an agent`) on the screen whose top is above the bottom of any of those rows or of the card. Under
#1453's reading a gadget is never on the screen with the asks, which this allows. Then, so the gadgets cannot be
missing for the check to pass, it opens `project/shop` and requires ten gadgets drawn there.

## The twin

`gadgets-above-the-rows` (line form, `../1832/README.md`): the list draws the panels placed in `home` at its top, above
Needs you's rows (`crates/deep-app/src/views.rs`, before `.children(drawn)` in the list). Its gadgets sit above every
row, so the test fails naming a gadget and the row it is above. Its `find` line matches once at the base.

## Surfaces pinned that the base lacks

- **`launch.panels`**: a list of `{panel, area}`, each an absolute panel folder installed in its area, as the one
  `launch.panel` with `launch.area` installs one today. The base reads only `panel`, so it ignores the key and installs
  no gadget.

## How to run

On macOS, with a built workspace (`npm ci --ignore-scripts && npm run build --workspaces`) and cargo:

```sh
npx vitest run --root tests/acceptance/2027-redraft-ac2 --no-file-parallelism
npx tsc -p tests/acceptance/2027-redraft-ac2
```

It runs alone (`lane.json`): it builds `deep-drive` through `../1461/helpers.ts` into the folder that suite shares, and
starts a real hub. Elsewhere than macOS it stops `BLOCKED`.

## Expected at the base

Not run here (this job builds and runs nothing). Expected: the first screen holds (the base draws the asks' rows and the
card on the first open ask's page, and `home` panels only on a project's page), and the test fails at its assertion with
"the project page draws 0 gadgets in home, not the 10 installed", since the base ignores `launch.panels`. If the ten
rows don't fit the reference window at the base, it names each row off the screen as well.
