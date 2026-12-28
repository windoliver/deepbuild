# Tiles: an atlas tile set's cells by number

A tile set draws by number: `tile` counts the cells of its atlas row by row, across its `margin` and `separation`. Never count a sheet's cells by eye: a number one off is still in range, and draws its neighbor.

1. Show the document that holds the set, then call deep_show with `mode: atlas_cells` and `item`, the set's ID, and no document. In place of the frame it draws the cells of the set's atlas in the atlas's own order, 16 to a row and at most 256 to a snapshot, each enlarged with no smoothing over a checker, so clear texels show, with its index under it.
2. Read `drawn`: one row for each cell shown, `{index, name, box, atlas_rect, empty}`. `box` is the cell's place in the snapshot's pixels, `atlas_rect` its rectangle in the atlas's own, and `empty` is true when every texel of the cell is clear. `cells` is how many the atlas holds, and `next` the first index not shown: give it as `from` for the next page.
3. Write the index of the cell you picked in the set's `tile` column.

A number holds only across packs made with `keep`. Without it, `atlas.pack` numbers its tiles in name order, so one new sprite moves every number after it. Pack again with `keep`, the last index's ID: each name keeps its number, a new name takes the next one, and a name that's gone is retired and its number never given again. Name that index in the set's `atlas.index`. The check then refuses a set whose index was packed with another atlas (`atlas.index_mismatch`) and a row on a retired number (`atlas.retired_tile`), and `tile` may hold names, each read through the index.

The mode cuts each cell with the function a drawn row's cell comes from, so the cell it shows at an index is the cell a row with that `tile` draws. Like every diagnostic mode it is display only: it mints no revision, changes nothing and feeds no check.
