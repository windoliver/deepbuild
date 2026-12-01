# #2390: saved proof

The issue's Proof line asks for the replies' `drawn` lists, the box pixels beside each cell's color, the two-page run, the refusals, each planted mode's failure and the timing beside the merge base's. They are what `tests/acceptance/2390/` judges, run unchanged on both trees. Merge base: main at `eebfcf019`. The change's suite, unit and hub runs are on its merge with main at `5522cf282`; the budget and clippy runs on the earlier merge at `940c84dc8`.

- [blind-brief.md](blind-brief.md): what the job that wrote the suite was given, both messages. It saw the issue, the design and the base checkout, and no work.
- [acceptance.sha256](acceptance.sha256): the suite's fourteen files as that job delivered them. `shasum -a 256 -c ../../../reports/2390/acceptance.sha256` from `tests/acceptance/2390/` shows they are unchanged. `TASTE.json` beside them is the taste call, not the job's.
- `tests/acceptance/2390/BASE-FAILURE.txt`: the suite on the base. All fourteen tests fail at their own assertions.
- [suite-on-the-merge.txt](suite-on-the-merge.txt): the suite on the change. Twelve pass; two read `INCONCLUSIVE:` as the suite writes them.
- [unit.txt](unit.txt): the five tests of `crates/deep-show/src/modes/atlas_cells.rs`, passing, and the same five failing against one wrong program.
- [budget.txt](budget.txt): the budget task's own run on a release build, and the lane's judgement of it.
- [hub-test.txt](hub-test.txt): `packages/hub/test/show-call.test.ts`.
- [clippy.txt](clippy.txt): clippy on `deep-show` alone, clean, and the lane's form of the command, which stops in `deep-app`.
- `docs/evidence/2390/`: the two screenshots the check run took.

## What each criterion reads

| Criterion | On the base | On the change |
|---|---|---|
| 1 `#2390.027bad87` eight cells, and the mode that counts down the columns | 2 fail: no mode | 2 pass |
| 2 `#2390.a2332498` margin 2 and separation 1, and the mode that ignores them | 2 fail: no mode | 2 pass |
| 3 `#2390.baae46b9` a row with `tile: k` and box k, and the mode one row off | 3 fail: no mode | 3 pass |
| 4 `#2390.75e08f1b` 300 cells in two pages, `from: 300` refused, and the mode whose `next` is none | 2 fail: no mode | 2 pass |
| 5 `#2390.0614d72e` names, and a plain mark set refused | 2 fail: no mode | the refusal passes; the names read none for all eight cells, then `INCONCLUSIVE:` by design until #2387 lands |
| 6 `#2390.c523bc27` budgets | 2 fail: no task, no mode | the task passes the lane's validator; the timing is `INCONCLUSIVE:` |
| 7 `#2390.71949e88` the two screenshots and the taste call | 1 fails: no mode | 1 passes: the recorded call is on exactly this run's pictures |

## The budget

`node benchmarks/canvas.mjs atlas-cells`, a release build, five runs after a warm-up, at a load of 40 to 42 on 18 cores, thermal state fair:

| Run | A reply of 256 cells adds | A render-back with no mode takes | Cells it lists |
|---|---|---|---|
| 1 | 10.7 ms | 11.8 ms | 0 |
| 2 | 14.0 ms | 9.7 ms | 0 |
| 3 | 16.4 ms | 9.6 ms | 0 |
| 4 | 12.0 ms | 9.4 ms | 0 |
| 5 | 13.3 ms | 10.0 ms | 0 |

All five are under the 20 ms target. The lane reads the time `INCONCLUSIVE` all the same, since the machine was not at rest, and passes the count. The suite's own reading is on a debug build and says nothing about the target: 236 ms added at a load of 50 to 53. The merge base's release build was not made, so "a render-back with no mode gains no work" rests on the count and on the change touching no code a call with no mode runs.

## The taste call

`tests/acceptance/2390/TASTE.json` says the numbers read clearly, on `eight-cells.png` and `page-of-256.png` as the final run took them. It is an agent's call on the owner's delegation (AGENTS.md, Delivery); the owner overrules by reopening.

The first pictures showed every box right and no number under any of them. The index labels were a board's items with no layer, which the 2D module doesn't draw; they are now a figure's layer, as the caption layer is. No criterion or test caught it before the pictures did. `a_clear_cell_shows_a_two_shade_checker_and_its_index_in_ink_under_it_and_no_status_color` now does, and fails on a mode that draws no labels.

## Scope lines no criterion reads

The suite's README lists what the issue's Scope says that no criterion asserts. Each is held by a test in `atlas_cells.rs`, which runs a whole scenario through `deep-show run`. `unit.txt` shows each failing, at the line named here, against one wrong program with five faults.

| Scope | Test | The fault it fails on |
|---|---|---|
| A two-role checker under clear texels; the index in the look's ink role in a strip under the cell; no status color | `a_clear_cell_shows_a_two_shade_checker_and_its_index_in_ink_under_it_and_no_status_color` | no index labels: "the index is set in ink in the strip under the box" |
| The smallest whole multiple that makes the shorter side at least 48 px, for cells of 8 × 20, 20 × 8, 30 × 30 and 64 × 64 px; `from` inside an atlas; `atlas_rect` of another cell | `a_cell_is_drawn_at_the_smallest_whole_multiple_whose_shorter_side_reaches_48_px` | the multiple rounded down: a 30 px cell drawn at 30 px |
| An item the document doesn't hold and an item that is no mark set are refused by name; the mode mints no revision; its reply and snapshot are display only | `an_item_that_is_no_tile_set_is_refused_by_name_and_the_mode_mints_no_revision` | a refusal that names no item |
| deep_kinds' guide lists the mode where a search for "tile" finds it | `a_search_for_tile_finds_the_guide_that_lists_the_mode` | no `tiles` guide in the index |

## What the issue doesn't say

- **A smaller room.** A client that keeps less than 64 KB of a reply gets as many cells as fit it, and `next` is the first one left out. Every tool cuts its reply to the call's room (#412, #2896); here the cut is in cells, so `drawn` still lists every cell shown. No test holds this.
- **Cells too large for a snapshot.** A snapshot is at most 8,192 px a side. Rows that don't fit are left for the next page. Cells too wide for one row of 16 are refused `out_of_range`, naming `atlas/cell`. `cells_too_large_for_one_snapshot_come_a_row_at_a_time_or_are_refused` holds both, and fails on a mode with no row limit.
- **`size`.** The mode's snapshot is as large as its cells take. A `size` on the call is not read.
- **The atlas's bytes.** The mode asks the image service for the whole atlas at level 0, as a drawn image does, so the store gains that level the first time.
- **`main.rs`.** A mode's request fields are now read in `modes.rs`. `main.rs` was 13 lines over its size ceiling on main, and the new field would have added one; its ceiling is now its size, under main's.

## Still open

- **Criterion 5's names.** `INCONCLUSIVE` by design until #2387 adds `atlas.index`; that leg then needs a blind redraft.
- **Criterion 6's judged timing.** The budget window's, on a reference Mac at rest.
