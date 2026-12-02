# 0047: `world.cells@1`, a cell map the logic module keeps active from a logic array

Status: accepted (#3969). The design states `world.cells@1` under Logic: world pages (`docs/canvas-primitives.md`), and the suite's surface is in `tests/acceptance/3969/README.md`. The decisions below are the ones written nowhere else.

## The item

- **A cells item has no program and rides the logic item whose array it follows.** `crates/deep-logic/src/pages/cells.rs`, `attach`; `crates/deep-logic/src/piece/checks.rs`, `declarations`, `check_in`. The piece check skips it among the stepped items, checks it once they are checked, and keeps it on its anchor's item (`Item.cells`). It has no row in a bake's `checkpoints`, and a step never traps for it.
- **The set that stands is state of the anchor's item.** `crates/deep-logic/src/world.rs`, `Live.standing`, `Stored.standing`. It is in every checkpoint and keyframe of that item and goes with a restore, a seek, a rewind and a fork. It is not in the item's own full-state hash, so a piece's logic hashes are the same with and without a cells item.
- **A save doesn't hold it yet, so a piece that keeps saves is refused a cells item.** `cells.rs`, `attach`. The same goes unsaid for a match's rollback ring, which no piece with a cells item reaches today.
- **The set is taken at the top of the anchor's step.** `crates/deep-logic/src/world/world_impl.rs`, `step`; `cells.rs`, `before_step`, `Grid::stands`. It reads the anchor from the arrays as they were published before the step's group, which are zeros before step 0. A cell's number is the floor of an f64 division, and the distance is taken in f64, so an anchor that is not a number keeps no cell and a far one overflows nothing.
- **A map holds at most 65,535 cells.** `cells.rs`, `CELLS_MOST`. Each step walks the map once.

## The disk

- **A read starts at the step its cell enters, and that step waits for it.** `cells.rs`, `Streamed::enter`, `start`, `finish`. The reads of one step start together, each on a thread of its own that sleeps its delay, and the step takes them in map order. A read still out when its step takes it adds one to `cells.late`. With no jitter a read is taken where it starts and is never late.
- **A read's delay is 1 + h64(seed, the read's number) mod `jitter_ms` milliseconds.** `cells.rs`, `start`. The reads of an item are numbered from 0 in the order they start.
- **A document is held while its cell stands and dropped when it leaves.** `cells.rs`, `Loads.resident`. An entry's `doc` is the SHA-256 of the bytes read. A file that can't be read leaves the cell active with `doc` and `bytes` null.
- **With no `cell_disk` on the call a document comes from the piece's `assets`, by its hash**, and is null when the piece carries none. `cells.rs`, `attach`.
- **The cells row's full-state hash is the first 16 hex digits of the SHA-256 of its `active` list as JSON.** `cells.rs`, `before_step`. [0051](0051-cell-lifecycle.md) extends it over the resident lists.
- **`World::meters` moved beside the cells meter.** `cells.rs`. `world_impl.rs` stands at the 1,500-line limit.

## The check

- **`world.cells_camera_anchor`** is an `anchor` whose item is of a `camera@` kind, or, when no item has that ID, whose first word is `camera`, `view` or `viewer`. Any other `anchor` that is no `vec3` of count 1 a `logic@1` item writes is `out_of_range`, as a field of the wrong shape is. `cells.rs`, `Grid::anchor_fault`, `Grid::read`.
- **`world.cells_cap`** is a `max_resident_cells` under the smaller of (2 × `unload_radius` + 1)² and the map's cells. `cells.rs`, `Grid::most_resident`.
- **In a piece the same faults are the refusals of `logic_refused`**, each under its code as `rule`, a shape's under `field`. `cells.rs`, `attach`.

## What a document's cells do

- **A document's cells item is checked and not yet stepped.** The logic module registers the kind, its rule, its three codes and a planted kit fixture for each (`cells.rs`, `register`). The pieces made from a document (`crates/deep-logic/src/module.rs`, `piece_of` and `baked_with`; `crates/deep-logic/src/play.rs`, `piece_of`) still take its `logic@1` items alone, so the set is computed where a piece is given to the logic module itself, as `deep-logic` gives one. Handing a document's cells to those pieces belongs with what first reads a cell's document there.
