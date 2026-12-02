# 0037: The terminal emulator keeps its own grid

Status: accepted (#991). The design states the rules these serve under Stream and raw input and Cell grid; the suite's surface is in `tests/acceptance/991/README.md`. The decisions below are the ones written nowhere else.

## Extended, not replaced

- **The emulator gains the missing sequences, and no terminal library takes its place.** `crates/deep-canvas-cells/src/emulator.rs`. #991 allows either. The emulator already refuses clipboard reads, keeps program status as a reading, answers queries in order and resets modes for the host, and each of those would be a patch carried on a library. What was missing is cell widths, scroll regions, six edits, one mode and caps, which fit in the one file.
- **Widths come from `unicode-width` 0.2.2, already in the lock.** `width_of`, `joined`. It is the one table: the emulator reads it, and the painter, selection and search read the cell's `w` the emulator set. An East Asian ambiguous character is one cell. A cell widens to two when a selector joins it and the cluster's width is two, unless it stands in the last column.

## Wide cells

- **A wide character's second cell has `w: 0` and no grapheme.** `Cell::continues`. A write, an erase or an edit that leaves half of a pair blanks the other half (`mend_row`, `put`).
- **A wide character with one column left wraps, and the last column keeps what it held.**
- **The painter places pieces, not rows.** `glyphs`, `pieces`; `crates/deep-app/src/cells.rs`, `cells`. A run of ASCII cells is one shaped label at its first column, where the mono face's advance is the cell's width; every other grapheme is a label of its own at its column. A cell grid that plays a recording (#1967) still draws a row as one line: its frames carry `w` on a cell that isn't one column wide, and its painter is unchanged.

## Regions and the scrollback

- **Rows enter the scrollback only from a region that starts at the screen's top, by a line feed or a scroll up.** `scroll_rows`. Delete line and a region lower down keep nothing, as xterm and tmux do. A scroll is clamped to its region, so one scroll up moves at most the screen's rows.
- **Insert and delete line leave the cursor's column alone**, as tmux does.
- **A kept row is one allocation: its text, then runs of one pen.** `KeptRow`. A run is its cell count, attributes and two colors in 1, 2 or 4 bytes each. A kept row drops its links: nothing reads a link in the scrollback, and the map holds only the links a screen cell or the pen names.
- **The scrollback's budget is 4 MiB, counting 32 bytes a row for the allocator and the queue.** `SCROLLBACK_BYTES`. The caller's row count still applies, and whichever is reached first drops the oldest row.

## Synchronized output

- **The emulator holds the screen as it was when the update opened, and `row` and `cursor` answer from it.** `held`, `shown`. It has no clock, so its host closes an update held over 1 s: the hub on its virtual clock (`crates/deep-show/src/terminal.rs`, `close_update_held_past`) and the panel host when the next frame or query arrives (`host.rs`).
- **No patch leaves while an update is open.** `take_changes`. What changed is sent whole when it closes.

## Caps and patches

- **A sequence past a cap runs with what was kept.** `Buffer::admits`. The excess is counted per buffer and never stored.
- **The hyperlink map is swept at the end of each feed, and inside one when it doubles.** `sweep_links`.
- **A scroll moves the dirty marks with the rows.** `scroll_rows`, `scrolled`. A patch is its scrolls, then its rows. Scrolls of one region merge; one that covers its region, or a ninth in one patch, becomes rows.

## Planted programs

- **`cells_one_cell_wide` is a switch on the emulator; `cells_draws_mid_update` and `scrollback_in_rows` are the hosts'.** `Terminal::one_cell_wide`; `terminal.rs`, `advance_terms`; `host.rs`, `rows_kept_whole`. The first can only be wrong inside the emulator. The other two close each update at once and keep 10,000 rows of whole cells beside the emulator.
