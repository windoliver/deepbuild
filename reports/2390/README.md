# #2390: saved proof

The issue's Proof line asks for the replies' `drawn` lists, the box pixels beside each cell's color, the two-page run, the refusals, each planted mode's failure and the timing beside the merge base's. They are what `tests/acceptance/2390/` judges, run unchanged on both trees. Merge base: main at `eebfcf019`.

- [blind-brief.md](blind-brief.md): what the job that wrote the suite was given, both messages. It saw the issue, the design and the base checkout, and no work.
- [acceptance.sha256](acceptance.sha256): the suite's fourteen files as that job delivered them. `shasum -a 256 -c ../../../reports/2390/acceptance.sha256` from `tests/acceptance/2390/` shows they are unchanged.
- `tests/acceptance/2390/BASE-FAILURE.txt`: the suite on the base. All fourteen tests fail at their own assertions.
- [suite-before-label-fix.txt](suite-before-label-fix.txt): the suite on the change, the second of two runs that read the same. Eleven pass; three read `INCONCLUSIVE:` as the suite writes them.
- [unit.txt](unit.txt): the five tests of `crates/deep-show/src/modes/atlas_cells.rs`, on the final code.
- [hub-test.txt](hub-test.txt): `packages/hub/test/show-call.test.ts`, on the final code.

## What each criterion reads

| Criterion | On the base | On the change |
|---|---|---|
| 1 `#2390.027bad87` eight cells, and the mode that counts down the columns | 2 fail: no mode | 2 pass |
| 2 `#2390.a2332498` margin 2 and separation 1, and the mode that ignores them | 2 fail: no mode | 2 pass |
| 3 `#2390.baae46b9` a row with `tile: k` and box k, and the mode one row off | 3 fail: no mode | 3 pass |
| 4 `#2390.75e08f1b` 300 cells in two pages, `from: 300` refused, and the mode whose `next` is none | 2 fail: no mode | 2 pass |
| 5 `#2390.0614d72e` names, and a plain mark set refused | 2 fail: no mode | the refusal passes; the names read none for all eight cells, then `INCONCLUSIVE:` by design until #2387 lands |
| 6 `#2390.c523bc27` budgets | 2 fail: no task, no mode | the task passes the lane's validator; the timing is `INCONCLUSIVE:`, one reading |
| 7 `#2390.71949e88` the two screenshots and the taste call | 1 fails: no mode | `INCONCLUSIVE:` no call is recorded, see below |

The one timing reading, from the suite: debug build, load 44.8 to 45.5 on 18 cores, thermal state fair. A reply of 256 cells added 340 ms to a render-back snapshot of 904 × 1160 px, which took 74 ms. The target is 20 ms on release builds on a reference Mac at rest. No release build was made here, so this says nothing yet about the target.

## Not run, and why

The two suite runs on the change were made before the last correction, and the suite has not run since.

- **The correction.** The first pictures showed every box right and no number under any of them. The index labels were a board's items with no layer, which the 2D module doesn't draw. They are now a figure's layer, as the caption layer is. The boxes, the reply and the refusals are the same code as before.
- **What covers it.** `unit.txt`, on the final code, through `deep-show run`: the index is set in ink in the strip under its box, the box of a clear cell is a checker of two shades between the look's ground and ink, and no pixel is a status color.
- **What doesn't.** The suite's fourteen tests on the final binary, its two screenshots, and so the taste call. A test grant for that run was asked for at 05:04 UTC and had not come when the hour AGENTS.md gives to testing was up. The suite's command is in its README; it takes about 80 s once `deep-show` is built.
- **The merge with main.** Nothing was run on it but the lints.

## Scope lines no criterion reads

The suite's README lists what the issue's Scope says that no criterion asserts. Each is held by a test in `atlas_cells.rs`, which runs a whole scenario through `deep-show run`:

| Scope | Test |
|---|---|
| A two-role checker under clear texels; the index in the look's ink role in a strip under the cell; no status color | `a_clear_cell_shows_a_two_shade_checker_and_its_index_in_ink_under_it_and_no_status_color` |
| The smallest whole multiple that makes the shorter side at least 48 px, for cells of 8 × 20, 20 × 8, 30 × 30 and 64 × 64 px; `from` inside an atlas; `atlas_rect` of another cell | `a_cell_is_drawn_at_the_smallest_whole_multiple_whose_shorter_side_reaches_48_px` |
| An item the document doesn't hold and an item that is no mark set are refused by name; the mode mints no revision; its reply and snapshot are display only | `an_item_that_is_no_tile_set_is_refused_by_name_and_the_mode_mints_no_revision` |
| deep_kinds' guide lists the mode where a search for "tile" finds it | `a_search_for_tile_finds_the_guide_that_lists_the_mode` |

None of these five tests was run against a wrong program. The first failed nowhere it could be seen: it was written after the pictures showed the missing numbers, and first ran on the corrected code.

## What the issue doesn't say

- **A smaller room.** A client that keeps less than 64 KB of a reply gets as many cells as fit it, and `next` is the first one left out. Every tool cuts its reply to the call's room (#412, #2896); here the cut is in cells, so `drawn` still lists every cell shown.
- **Cells too large for a snapshot.** A snapshot is at most 8,192 px a side. Rows that don't fit are left for the next page. Cells too wide for one row of 16 are refused `out_of_range`, naming `atlas/cell`. `cells_too_large_for_one_snapshot_come_a_row_at_a_time_or_are_refused` holds both.
- **`size`.** The mode's snapshot is as large as its cells take. A `size` on the call is not read.
- **The atlas's bytes.** The mode asks the image service for the whole atlas at level 0, as a drawn image does, so the store gains that level the first time.
- **`main.rs`.** A mode's request fields are now read in `modes.rs`. `main.rs` was 13 lines over its size ceiling on main, and the new field would have added one; it is now at 2,871, and its ceiling with it.
