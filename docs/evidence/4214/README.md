# #4214 evidence: the same pictures, with no kept call played again

The change is meant to leave every reply as #3262's reference gives it, and to stop playing every kept call again after a change in the hub's world. These files compare the merge base `f3425feb3` with the branch. Both are debug `deep-show` builds, each from its own tree, run as `deep-show canvas` cores on a Mac with 18 cores.

## The pictures

`render-back-sheet.png` was drawn by `deep-show canvas` itself, as a board document. Each picture on it is the core's own `render_back` PNG, placed by its hash. The labels sit outside the pictures, and every number on the sheet is bound to a reading, as the canvas requires.

Each row of the sheet is one side:

- **Merge base:** drops the hub and plays every kept call again.
- **This change:** keeps the hub and re-checks only the bound document.
- **Reference:** a fresh hub per world that plays the same 12 kept calls, as #3262's reference does.

The script:

1. Shows three documents 12 times. Document 2 binds `reading:…0001` to its caption.
2. Sends the world with the reading's value at 12, 13 and 14.
3. After each value, asks for document 2's `render_back`.

| Reading value | Picture | Merge base | This change | Reference |
|---|---|---|---|---|
| 12 | `render-back-value-12.png` | `0dbe754ca093…`, 25.5 ms | `0dbe754ca093…`, 27.7 ms, 1 call played | `0dbe754ca093…` |
| 13 | `render-back-value-13.png` | `09a1b82497c0…`, 108.4 ms | `09a1b82497c0…`, 31.2 ms, 2 calls played | `09a1b82497c0…` |
| 14 | `render-back-value-14.png` | `f66ac5b5187a…`, 160.1 ms | `f66ac5b5187a…`, 38.1 ms, 2 calls played | `f66ac5b5187a…` |

The three sides drew the same bytes at each value. The times are the world line plus the `render_back`, at a one-minute load of about 4. The base doesn't report the calls it played. The two calls played on the change are the re-checked document and the `render_back` itself.

## The issue's two tables

Same scripts on both builds, one core each. The times are readings, each with its load.

The next read (`revisions` of document 1) after each change, with 16 kept calls:

| Change in the hub's world | Merge base (load 7.3) | This change (load 30.3) | Calls the change played |
|---|---|---|---|
| The same world sent again | 0.2 ms | 1.0 ms | 1 |
| A session that never called the canvas starts | 0.2 ms | 0.4 ms | 1 |
| A session that never called the canvas ends | 87.8 ms | 0.5 ms | 1 |
| A session that drew ends | 106.1 ms | 0.4 ms | 1 |
| A session that drew starts again | 85.7 ms | 0.5 ms | 1 |
| A reading no document names changes | 0.2 ms | 0.6 ms | 1 |
| A reading one document binds takes a new value | 85.3 ms | 9.8 ms | 2 |
| ... and at its next value | 85.9 ms | 15.1 ms | 2 |
| An ask one document names in its description is answered | 87.2 ms | 5.7 ms | 2 |
| A plug-in registers a check kind | 105.6 ms | 1.3 ms | 1 |

An earlier run of the same script, at a load of 3.9 on both sides, gave about 65 ms against 0.1 ms for a dropped hub, and 2.6 to 2.8 ms on the change after a bound reading's new value or an answered ask.

How the read after an idle session's end grows, with four six-item documents:

| Kept calls | Merge base | Its CPU | This change | Its CPU | Calls the change played |
|---|---|---|---|---|---|
| 50 | 273.4 ms | 0.26 s | 1.8 ms | 0.00 s | 1 |
| 200 | 1.27 s | 1.03 s | 0.9 ms | 0.00 s | 1 |
| 400 | 1.95 s | 1.90 s | 1.8 ms | 0.00 s | 1 |
| 800 | 6.02 s | 5.03 s | 4.9 ms | 0.00 s | 1 |
| 1,600 | 14.92 s | 11.71 s | 7.9 ms | 0.00 s | 1 |
| 3,200 | 29.44 s | 22.52 s | 17.9 ms | 0.01 s | 1 |

The base ran at a load of 7.8 rising to 33.2; the change at 29.7 to 38.8. The change's read follows its warm read, which grows with the revisions the reply lists: 15.5 ms at 3,200. The resident memory each run read isn't compared here. Other work pushed the change's run past a load of 30, where macOS compresses pages. #4214's AC3 reads the memory instead, as its two blind redrafts read the core's physical footprint: -2.3 MiB with the peak unmoved, and a peak growth of 0 B, both at memory pressure level 2 (`tests/acceptance/4214-redraft-ac3/DISPUTE.md`).
