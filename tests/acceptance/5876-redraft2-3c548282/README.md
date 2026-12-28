# #5876, criterion `#5876.3c548282`: second blind redraft

Written blind from issue #5876's body, the design sections it links (The cost model, Meter and degrade ladder, Frame
budget, Check input: playtest, Check input: logic kinds), Logic: work across steps (the step ceiling), and the base
worktree (main 785be3a0f5 less #5876's work). No implementation, comment, pull request or earlier draft of #5876's
tests was read.

The criterion: "On a fixture game whose step is over its ceiling because one logic item sorts 10,000 rows every step,
the first CPU row is that item with its fuel, and the rows' CPU times sum to the frame's CPU time within 5%".

## What the test does

`frame-cost-cpu.test.ts`, one test, through `deep-show run` (a release build) and #213's suite helpers
(`tests/acceptance/213/helpers.ts`: `scenario`, `runShow`, `sceneDoc`, `assemble` with #544's assembler):

1. **The ceiling, read at run time.** `deep_kinds` op `step_ceilings`; of the classes published at 120 Hz, the one with
   the lowest `app` ceiling. The fixture is played in that class at 120 Hz, so the ceiling sits under the fuel cap and a
   step can be over it without trapping (at 60 Hz the 4 ms classes' ceiling is the cap itself). The test fails if that
   ceiling × 1.25 isn't under the 10,000,000 cap.
2. **The fixture game.** A scene with two logic items at 120 Hz, in document order `clock` (writes k) and `sorter`
   (`budget.fuel` 10,000,000). Every step the sorter fills 10,000 rows of 8 bytes (an xorshift32 key from one fixed
   seed above the row's index) and sorts them with a bottom-up merge sort, writing the first and last row's index. The
   light item comes first by name and in the document, so a read listed in either order fails.
3. **The bake.** `deep_query` `what: logic` for the sorter over the window's 240 steps: no trap, every step's rows end
   sorted (first and last as this file's own sort gives), every step the same fuel, and that fuel at least 1.25 × the
   published ceiling.
4. **The read.** `deep_query` `what: frame_cost`, `of: "0s"`, `window: 120`. The first row carrying a `cpu_ms` is
   `{kind: logic, id: sorter, fuel: <the bake's step fuel>}`, and the sum of every row's `cpu_ms` is within 5% of
   `frame.cpu_ms.mean`. A read whose `verdict` is `INCONCLUSIVE` (off the reference Mac, or the GPU shared) skips with a
   message starting `INCONCLUSIVE`, never a pass; steps 1 to 3 are still asserted on any machine.

## Running it

On the reference Mac, under the GPU lease, Node 24 after `npm ci`:

```
sh scripts/lease npx vitest run --root tests/acceptance/5876-redraft2-3c548282 --testTimeout=3600000
```

It builds `deep-show` in release and #544's assembler itself. `lane.json` runs it alone.

## Readings where the design left a choice

- **Which ceiling.** The issue names no class or rate; the lowest app ceiling the table publishes at 120 Hz is used, so
  the margin follows the metering record when it is taken again. "A clear margin" is read as 25% or more.
- **"With its fuel".** Read as the item's fuel for one step, the bake's; the sorter's steps all spend the same fuel, so
  the row's `fuel` is compared for equality.
- **CPU rows.** Rows whose `cpu_ms` is a number; the first of them in the read's order must be the sorter, and all of
  them are summed.
- **`of`.** The issue's Fields write `{t: "0s"}`; the hub tool's schema at the base describes `of` as a string, a
  track's hash or a time, so `"0s"` is sent.
- **Frame CPU time.** `frame.cpu_ms.mean`, the window's mean, as each row's time is a mean over the same window (the
  owner's call, 2026-12-27).
- **INCONCLUSIVE.** Read from the reply's `verdict`, the field deep-show uses for it elsewhere.

## Planted twin

None as a source mutant: the implementation was not seen. The fixture's light item, first by name and in the document,
is what a read ranked by order, by name, or with a missing or double-counted row fails on.
