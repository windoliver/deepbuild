# #275's criterion 3, blind redraft 5364b

A blind redraft (#5364, job 5364b) of **#275.9aed4c9c**, written from the issue, the design (Logic: work across steps)
and the code at efc5a2416d, which carries ADR 0107's fuel units and the metering record
`crates/deep-logic/metering.json`. The stamp is the guide's own: `crates/deep-show/gallery/paint-stamp.wasm`, the program
deep_kinds serves under "paint stamp", with the controls and item of the guide's `paint_stamp_rings` fixture
(`crates/deep-show/gallery/logic.md`). The one-step stamp is the same bytes with the global `$share` raised from 900 to
4,000, at least its 3,457 cells, as the guide says ("set the share to 3,457 or more and the same program is the
one-step stamp"); its radius is the guide's, `$radius2` 1,100. `stamp.ts` replaces the one `(i32.const 900)` global
value in the bytes, and the program's hash follows.

## Why the case differs from the criterion's figures

At 60 Hz the base's table gives the showpiece class 10,000,000 on the web, the fuel budget's cap, so no stamp can use
1.2 times it and stay under its fuel budget. The test steps at **120 Hz**, where the showpiece class's ceilings are
7,614,213 in the app and 7,537,688 on the web (⌊4 ms × 0.75 ÷ 2 ÷ ns per fuel⌋). Read off the base on the Spark (run
s5364a), the stamp at the grid's centre costs 9,990,853 fuel done in one step (1.33 times the web ceiling, under the
10,000,000 budget) and, split into 900-cell rings, 1,434,301, 2,460,646, 2,994,604 and 3,101,362 over four steps. The
test reads these from the bake each run; they are not fixtures.

With `on: [app, web]` logic.budget never reads PASS before the web player's timed run (#546), so "passes" on both hosts
is read as no failure and a verdict of BLOCKED with the web's one ask, and PASS on `[app]` alone.

## Tests

`ac3-stamp-budget.test.ts`:

- **The stamp done in one step, sized between 1.2 and 3 times the showpiece class's web step ceiling and under its fuel
  budget, fails logic.budget naming the step, the host web and the ceiling.** Twin **ceiling-ignores-step-rate**
  (`crates/deep-logic/src/budget.rs`: every rate's ceiling is the 60 Hz one) lifts the 120 Hz ceilings to the cap and
  fails at the sizing assertion (the stamp under 1.2 times the published web ceiling).
- **Split into rings of the guide's share, the stamp claims the same cells, its grid equal after its last ring, with
  every step under the app and web ceilings, and passes logic.budget.** Compares the split bake's last `grid` with the
  one-step bake's, element for element (claim numbers, so the order too). Twin
  **budget-holds-steps-to-a-quarter-ceiling** (`budget.rs`: a step fails past a quarter of its ceiling) fails at the
  `[app]` PASS assertion.
