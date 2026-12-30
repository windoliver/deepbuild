# Third blind redraft of #5876's second criterion (`#5876.3c548282`)

Written blind from issue #5876's body, the design sections it links (`node scripts/design-section.mjs --issue 5876`),
Logic: work across steps in `docs/canvas-primitives.md` (the step ceiling), and the base worktree with #5876's work and
tests taken out. No implementation, pull request, comment or earlier draft of #5876's tests was read.

The criterion: "On a fixture game whose step is over its ceiling because one logic item sorts 10,000 rows every step,
the first CPU row is that item with its fuel, and the rows' CPU times sum to the frame's CPU time within 5%".

## Run it

On the reference Mac, under the GPU lease, from the repository root after `npm ci`:

```sh
node scripts/throttle.mjs test --wait 120 -- sh scripts/lease \
  npx vitest run --root tests/acceptance/5876-redraft3-3c548282 --testTimeout=3600000
```

The file builds a release `deep-show` (`cargo build --locked --release -p deep-show --bin deep-show`) and #544's
WebAssembly assembler, both through `tests/acceptance/213/helpers.ts`. Off the reference Mac the read is INCONCLUSIVE
and the test fails with a message starting `INCONCLUSIVE`; it never passes there. `lane.json` runs it alone.

## The fixture

`sort-game.ts`: a scene (`tests/acceptance/213/helpers.ts`'s `sceneDoc`) with a camera, one box and two logic items at a
step rate of 120 Hz, under `budget: {class: data_view}`.

- `sorter` (fuel budget 10,000,000, the cap): every step it makes the same 10,000 rows of 16 bytes from a fixed xorshift
  seed (a 31-bit key and the row's number, then a payload) and sorts them with a bottom-up merge sort, then writes the
  lowest key, the highest key and how many neighbouring rows are out of order.
- `a_tally`: writes the step number. It comes first in the document and by ID, so a read that ranks rows by document
  order or ID, not by measured time, puts it first.

## What the test does

One scenario through `deep-show run`: `deep_show` of the game, `deep_kinds {op: step_ceilings}`, `deep_query {what:
logic}` for steps 0, 1, 2, 59 and 119, and `deep_query {what: frame_cost, of: "0s"}` with every other field left at
its default (a window of 120 frames, `at: step`).

1. The ceiling is the one the product publishes at run time, `step_ceilings["120"].data_view.app`, never a number in
   the test. The sorter's fuel a step, from the bake, is the same at every step read and at least 1.5 × that ceiling,
   and the arrays show all 10,000 rows sorted at each step (the lowest and highest key match this file's own recompute
   of the rows, and 0 rows are out of order).
2. Of the read's rows that carry a CPU time (`kind` other than `item`, whose times are the cost model's), the one with
   the most `cpu_ms` is `{kind: logic, id: sorter}` and its `fuel` equals the bake's fuel a step.
3. Those rows' `cpu_ms` sum to within 5% of `frame.cpu_ms.mean` (the owner chose the mean on 2026-12-27, since each
   row's time is a mean over the same window).

## Readings where the design leaves a choice

- **Which class and rate.** At 60 Hz every 4 ms class's ceiling is the fuel cap, so a step over it traps. The lowest
  ceilings are the 2 ms classes at 120 Hz (about 3.8 million fuel on the record's one reading); `data_view` is used.
- **"The first CPU row".** Read as the row with the largest CPU time, not the first row of a list that may also rank by
  GPU time.
- **Which rows are summed.** Every row but `kind: item`, the items the cost model charges under a pass.
- **The row's fuel.** Read as fuel a step, the unit a step ceiling is in; every step of this fixture spends the same.
- **Paging.** The test needs every row on the first page and fails if the read gives a `next` cursor.
- **The planted twin.** The criterion names none; `a_tally` is the planted part of the fixture. The trace lane's
  mutants of the change's lines are the other wrong programs.
